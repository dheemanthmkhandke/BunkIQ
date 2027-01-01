import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AppData,
  AttendanceRecord,
  AttendanceStatus,
  ExtraClass,
  Holiday,
  ScheduledSession,
  Subject,
  TimetableSlot,
  UserProfile,
} from '../types';
import { createEmptyData } from '../utils/storage';
import {
  type SyncConflict,
  loadOfflineSnapshot,
  saveOfflineSnapshot,
} from '../lib/offlineDB';
import { generateUuid, isUuid, resetAllUserCloudData } from '../services/cloudDataService';
import { type SyncUIStatus, useSync } from './useSync';

export type CloudSyncStatus = SyncUIStatus;

export interface UseCloudDataReturn {
  cloudData: AppData;
  hasLoaded: boolean;
  status: SyncUIStatus;
  error: string | null;
  lastSyncedAt: string | null;
  pendingCount: number;
  failedCount: number;
  conflictCount: number;
  conflicts: SyncConflict[];
  clearError: () => void;
  refresh: () => Promise<void>;
  retryFailed: () => Promise<void>;
  resolveConflict: (conflict: SyncConflict, choice: 'local' | 'server') => Promise<void>;
  addSubject: (subject: Subject) => Promise<void>;
  updateSubjectItem: (subject: Subject) => Promise<void>;
  deleteSubject: (subjectId: string) => Promise<void>;
  addSlots: (slots: TimetableSlot[]) => Promise<void>;
  updateSlot: (slot: TimetableSlot) => Promise<void>;
  deleteSlot: (slotId: string) => Promise<void>;
  addExtraClass: (extra: ExtraClass) => Promise<void>;
  deleteExtraClass: (extraId: string) => Promise<void>;
  importTimetable: (subjects: Subject[], slots: TimetableSlot[], mode: 'merge' | 'replace') => Promise<void>;
  markSession: (session: ScheduledSession, status: AttendanceStatus, reason?: string) => Promise<void>;
  markAllPresent: (sessions: ScheduledSession[]) => Promise<void>;
  clearMark: (sessionKey: string) => Promise<void>;
  updateRecordReason: (recordKey: string, reason: string) => Promise<void>;
  addHoliday: (holiday: Holiday) => Promise<void>;
  deleteHoliday: (holidayId: string) => Promise<void>;
  updateProfile: (patch: Partial<UserProfile>) => Promise<void>;
  resetAllData: () => Promise<{ ok: boolean; error: string | null; warning?: string }>;
}

export function useCloudData(userId: string | null, enabled: boolean): UseCloudDataReturn {
  const [cloudData, setCloudData] = useState<AppData>(() => createEmptyData());
  const [hasLoaded, setHasLoaded] = useState(false);

  const dataRef = useRef<AppData>(cloudData);
  dataRef.current = cloudData;

  const profileTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingProfilePatchRef = useRef<Partial<UserProfile>>({});
  const reasonTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const hasPulledFreshRef = useRef(false);

  const handlePulledData = useCallback((pulled: AppData) => {
    hasPulledFreshRef.current = true;
    setCloudData(pulled);
    setHasLoaded(true);
  }, []);

  const sync = useSync({
    userId,
    enabled,
    onPulledData: handlePulledData,
  });

  // Immediately hydrate cached offline snapshot on sign-in so BunkIQ works offline right away.
  // Clears ONLY in-memory state on sign-out (preserves IndexedDB queue/snapshot for this user
  // and NEVER touches localStorage['bunkiq_data_v1'] or bunkiq_attachments_db).
  useEffect(() => {
    hasPulledFreshRef.current = false;
    if (!enabled || !userId) {
      setCloudData(createEmptyData());
      setHasLoaded(false);
      return;
    }

    let cancelled = false;
    loadOfflineSnapshot(userId).then((snapshot) => {
      if (cancelled || hasPulledFreshRef.current) return;
      if (snapshot?.data) {
        setCloudData(snapshot.data);
        if (snapshot.lastSyncedAt) sync.setLastSyncedAt(snapshot.lastSyncedAt);
      }
      setHasLoaded(true);
    });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, userId]);

  useEffect(() => {
    const timers = reasonTimersRef.current;
    return () => {
      if (profileTimerRef.current) clearTimeout(profileTimerRef.current);
      timers.forEach((t) => clearTimeout(t));
      timers.clear();
    };
  }, []);

  // Atomically update React state AND persist per-user IndexedDB snapshot (offline-first).
  const commitLocalSnapshot = useCallback(
    (updater: (prev: AppData) => AppData): AppData => {
      const next = updater(dataRef.current);
      dataRef.current = next;
      setCloudData(next);
      if (enabled && userId) {
        void saveOfflineSnapshot(userId, next, sync.lastSyncedAt);
      }
      return next;
    },
    [enabled, userId, sync.lastSyncedAt]
  );

  const refresh = useCallback(async () => {
    await sync.syncNow({ forceIgnoreBackoff: true });
  }, [sync]);

  const retryFailed = useCallback(async () => {
    await sync.retryFailed();
  }, [sync]);

  const resolveConflict = useCallback(
    async (conflict: SyncConflict, choice: 'local' | 'server') => {
      await sync.resolveConflictChoice(conflict, choice);
    },
    [sync]
  );

  const addSubject = useCallback(
    async (subject: Subject) => {
      const normalized: Subject = {
        ...subject,
        id: isUuid(subject.id) ? subject.id : generateUuid(),
      };
      commitLocalSnapshot((prev) => ({
        ...prev,
        subjects: [...prev.subjects, normalized],
      }));
      await sync.enqueue({
        entity: 'subject',
        op: 'create',
        recordId: normalized.id,
        payload: normalized,
        label: `Subject · ${normalized.name}`,
      });
    },
    [commitLocalSnapshot, sync]
  );

  const updateSubjectItem = useCallback(
    async (subject: Subject) => {
      commitLocalSnapshot((prev) => ({
        ...prev,
        subjects: prev.subjects.map((s) => (s.id === subject.id ? subject : s)),
      }));
      await sync.enqueue({
        entity: 'subject',
        op: 'update',
        recordId: subject.id,
        payload: subject,
        label: `Subject · ${subject.name}`,
        baseUpdatedAt: sync.lastSyncedAt,
      });
    },
    [commitLocalSnapshot, sync]
  );

  const deleteSubject = useCallback(
    async (subjectId: string) => {
      const prevSlots = dataRef.current.timetable.filter((t) => t.subjectId === subjectId);
      const prevExtras = dataRef.current.extraClasses.filter((e) => e.subjectId === subjectId);
      commitLocalSnapshot((prev) => ({
        ...prev,
        subjects: prev.subjects.filter((s) => s.id !== subjectId),
        timetable: prev.timetable.filter((t) => t.subjectId !== subjectId),
        extraClasses: prev.extraClasses.filter((e) => e.subjectId !== subjectId),
      }));
      for (const s of prevSlots) {
        await sync.enqueue({ entity: 'timetable', op: 'delete', recordId: s.id, payload: null }, false);
      }
      for (const e of prevExtras) {
        await sync.enqueue({ entity: 'extra_class', op: 'delete', recordId: e.id, payload: null }, false);
      }
      await sync.enqueue({ entity: 'subject', op: 'delete', recordId: subjectId, payload: null });
    },
    [commitLocalSnapshot, sync]
  );

  const addSlots = useCallback(
    async (slots: TimetableSlot[]) => {
      if (slots.length === 0) return;
      const normalized = slots.map((s) => ({
        ...s,
        id: isUuid(s.id) ? s.id : generateUuid(),
      }));
      commitLocalSnapshot((prev) => ({
        ...prev,
        timetable: [...prev.timetable, ...normalized],
      }));
      for (let i = 0; i < normalized.length; i++) {
        await sync.enqueue(
          {
            entity: 'timetable',
            op: 'create',
            recordId: normalized[i].id,
            payload: normalized[i],
            label: `Timetable · ${normalized[i].startTime}–${normalized[i].endTime}`,
          },
          i === normalized.length - 1
        );
      }
    },
    [commitLocalSnapshot, sync]
  );

  const updateSlot = useCallback(
    async (slot: TimetableSlot) => {
      commitLocalSnapshot((prev) => ({
        ...prev,
        timetable: prev.timetable.map((t) => (t.id === slot.id ? slot : t)),
      }));
      await sync.enqueue({
        entity: 'timetable',
        op: 'update',
        recordId: slot.id,
        payload: slot,
        label: `Timetable · ${slot.startTime}–${slot.endTime}`,
        baseUpdatedAt: sync.lastSyncedAt,
      });
    },
    [commitLocalSnapshot, sync]
  );

  const deleteSlot = useCallback(
    async (slotId: string) => {
      commitLocalSnapshot((prev) => ({
        ...prev,
        timetable: prev.timetable.filter((t) => t.id !== slotId),
      }));
      await sync.enqueue({ entity: 'timetable', op: 'delete', recordId: slotId, payload: null });
    },
    [commitLocalSnapshot, sync]
  );

  const addExtraClass = useCallback(
    async (extra: ExtraClass) => {
      const normalized: ExtraClass = {
        ...extra,
        id: isUuid(extra.id) ? extra.id : generateUuid(),
      };
      commitLocalSnapshot((prev) => ({
        ...prev,
        extraClasses: [...prev.extraClasses, normalized],
      }));
      await sync.enqueue({
        entity: 'extra_class',
        op: 'create',
        recordId: normalized.id,
        payload: normalized,
        label: `Extra class · ${normalized.date}`,
      });
    },
    [commitLocalSnapshot, sync]
  );

  const deleteExtraClass = useCallback(
    async (extraId: string) => {
      commitLocalSnapshot((prev) => ({
        ...prev,
        extraClasses: prev.extraClasses.filter((e) => e.id !== extraId),
      }));
      await sync.enqueue({ entity: 'extra_class', op: 'delete', recordId: extraId, payload: null });
    },
    [commitLocalSnapshot, sync]
  );

  const importTimetable = useCallback(
    async (subjects: Subject[], slots: TimetableSlot[], mode: 'merge' | 'replace') => {
      const idMap: Record<string, string> = {};
      const existingSubjects = dataRef.current.subjects;
      const newSubjects: Subject[] = [];

      for (const s of subjects) {
        const match = existingSubjects.find(
          (es) => es.id === s.id || es.name.toLowerCase() === s.name.toLowerCase()
        );
        if (match) {
          idMap[s.id] = match.id;
        } else {
          const uuid = isUuid(s.id) ? s.id : generateUuid();
          idMap[s.id] = uuid;
          newSubjects.push({ ...s, id: uuid });
        }
      }

      const oldSlots = mode === 'replace' ? [...dataRef.current.timetable] : [];
      const newSlots: TimetableSlot[] = slots.map((sl) => ({
        ...sl,
        id: isUuid(sl.id) ? sl.id : generateUuid(),
        subjectId: idMap[sl.subjectId] ?? sl.subjectId,
      }));

      commitLocalSnapshot((prev) => ({
        ...prev,
        subjects: [...prev.subjects, ...newSubjects],
        timetable: mode === 'replace' ? newSlots : [...prev.timetable, ...newSlots],
      }));

      // Enqueue subjects BEFORE timetable slots so FK constraints always succeed FIFO.
      for (const ns of newSubjects) {
        await sync.enqueue(
          { entity: 'subject', op: 'create', recordId: ns.id, payload: ns, label: `Subject · ${ns.name}` },
          false
        );
      }
      for (const os of oldSlots) {
        await sync.enqueue({ entity: 'timetable', op: 'delete', recordId: os.id, payload: null }, false);
      }
      for (let i = 0; i < newSlots.length; i++) {
        await sync.enqueue(
          {
            entity: 'timetable',
            op: 'create',
            recordId: newSlots[i].id,
            payload: newSlots[i],
            label: `Timetable · ${newSlots[i].startTime}–${newSlots[i].endTime}`,
          },
          i === newSlots.length - 1
        );
      }
      if (newSlots.length === 0 && (newSubjects.length > 0 || oldSlots.length > 0)) {
        void sync.syncNow();
      }
    },
    [commitLocalSnapshot, sync]
  );

  const markSession = useCallback(
    async (session: ScheduledSession, attendanceStatus: AttendanceStatus, reason?: string) => {
      const existing = dataRef.current.records[session.key];
      const nextRecord: AttendanceRecord = {
        id: session.key,
        date: session.date,
        slotId: session.slotId,
        subjectId: session.subjectId,
        startTime: session.startTime,
        endTime: session.endTime,
        type: session.type,
        room: session.room,
        status: attendanceStatus,
        reason: reason !== undefined ? reason : existing?.reason,
        updatedAt: new Date().toISOString(),
        isExtra: session.isExtra,
      };
      const label = `${session.subject?.name || 'Class'} · ${session.date}`;

      // Immediately reflect offline in UI + snapshot!
      commitLocalSnapshot((prev) => ({
        ...prev,
        records: { ...prev.records, [nextRecord.id]: nextRecord },
      }));

      const isReasonOnlyEdit = Boolean(
        existing && existing.status === attendanceStatus && reason !== undefined
      );

      if (isReasonOnlyEdit) {
        const prevTimer = reasonTimersRef.current.get(session.key);
        if (prevTimer) clearTimeout(prevTimer);
        const timer = setTimeout(() => {
          reasonTimersRef.current.delete(session.key);
          void sync.enqueue({
            entity: 'attendance',
            op: 'update',
            recordId: nextRecord.id,
            payload: nextRecord,
            label,
            baseUpdatedAt: existing?.updatedAt ?? sync.lastSyncedAt,
          });
        }, 450);
        reasonTimersRef.current.set(session.key, timer);
        return;
      }

      const prevTimer = reasonTimersRef.current.get(session.key);
      if (prevTimer) {
        clearTimeout(prevTimer);
        reasonTimersRef.current.delete(session.key);
      }

      await sync.enqueue({
        entity: 'attendance',
        op: existing ? 'update' : 'create',
        recordId: nextRecord.id,
        payload: nextRecord,
        label,
        baseUpdatedAt: existing?.updatedAt ?? null,
      });
    },
    [commitLocalSnapshot, sync]
  );

  const markAllPresent = useCallback(
    async (sessions: ScheduledSession[]) => {
      const toMark: Array<{ rec: AttendanceRecord; prevUpdatedAt: string | null }> = [];
      for (const s of sessions) {
        const existing = dataRef.current.records[s.key];
        if (existing?.status === 'cancelled') continue;
        toMark.push({
          rec: {
            id: s.key,
            date: s.date,
            slotId: s.slotId,
            subjectId: s.subjectId,
            startTime: s.startTime,
            endTime: s.endTime,
            type: s.type,
            room: s.room,
            status: 'present',
            updatedAt: new Date().toISOString(),
            isExtra: s.isExtra,
          },
          prevUpdatedAt: existing?.updatedAt ?? null,
        });
      }
      if (toMark.length === 0) return;

      commitLocalSnapshot((prev) => {
        const nextRecords = { ...prev.records };
        for (const item of toMark) nextRecords[item.rec.id] = item.rec;
        return { ...prev, records: nextRecords };
      });

      for (let i = 0; i < toMark.length; i++) {
        const item = toMark[i];
        await sync.enqueue(
          {
            entity: 'attendance',
            op: item.prevUpdatedAt ? 'update' : 'create',
            recordId: item.rec.id,
            payload: item.rec,
            label: `Attendance · ${item.rec.date}`,
            baseUpdatedAt: item.prevUpdatedAt,
          },
          i === toMark.length - 1
        );
      }
    },
    [commitLocalSnapshot, sync]
  );

  const clearMark = useCallback(
    async (sessionKey: string) => {
      const existing = dataRef.current.records[sessionKey];
      commitLocalSnapshot((prev) => {
        const next = { ...prev.records };
        delete next[sessionKey];
        return { ...prev, records: next };
      });
      await sync.enqueue({
        entity: 'attendance',
        op: 'delete',
        recordId: sessionKey,
        payload: null,
        baseUpdatedAt: existing?.updatedAt ?? null,
      });
    },
    [commitLocalSnapshot, sync]
  );

  const updateRecordReason = useCallback(
    async (recordKey: string, reason: string) => {
      const existing = dataRef.current.records[recordKey];
      if (!existing) return;
      const updated: AttendanceRecord = {
        ...existing,
        reason,
        updatedAt: new Date().toISOString(),
      };
      commitLocalSnapshot((prev) => ({
        ...prev,
        records: { ...prev.records, [recordKey]: updated },
      }));
      await sync.enqueue({
        entity: 'attendance',
        op: 'update',
        recordId: recordKey,
        payload: updated,
        label: `Attendance · ${existing.date}`,
        baseUpdatedAt: existing.updatedAt,
      });
    },
    [commitLocalSnapshot, sync]
  );

  const addHoliday = useCallback(
    async (holiday: Holiday) => {
      const normalized: Holiday = {
        ...holiday,
        id: isUuid(holiday.id) ? holiday.id : generateUuid(),
      };
      commitLocalSnapshot((prev) => ({
        ...prev,
        holidays: [...prev.holidays, normalized],
      }));
      await sync.enqueue({
        entity: 'holiday',
        op: 'create',
        recordId: normalized.id,
        payload: normalized,
        label: `Holiday · ${normalized.name}`,
      });
    },
    [commitLocalSnapshot, sync]
  );

  const deleteHoliday = useCallback(
    async (holidayId: string) => {
      commitLocalSnapshot((prev) => ({
        ...prev,
        holidays: prev.holidays.filter((h) => h.id !== holidayId),
      }));
      await sync.enqueue({ entity: 'holiday', op: 'delete', recordId: holidayId, payload: null });
    },
    [commitLocalSnapshot, sync]
  );

  const updateProfile = useCallback(
    async (patch: Partial<UserProfile>) => {
      commitLocalSnapshot((prev) => ({
        ...prev,
        profile: { ...prev.profile, ...patch },
      }));
      pendingProfilePatchRef.current = { ...pendingProfilePatchRef.current, ...patch };
      if (profileTimerRef.current) clearTimeout(profileTimerRef.current);

      profileTimerRef.current = setTimeout(() => {
        const merged = { ...pendingProfilePatchRef.current };
        pendingProfilePatchRef.current = {};
        void sync.enqueue({
          entity: 'settings',
          op: 'update',
          recordId: 'profile_settings',
          payload: merged,
          label: 'Profile & Settings',
        });
      }, 400);
    },
    [commitLocalSnapshot, sync]
  );

  const resetAllData = useCallback(async (): Promise<{
    ok: boolean;
    error: string | null;
    warning?: string;
  }> => {
    if (!enabled || !userId) {
      return { ok: false, error: 'Not signed in to cloud mode.' };
    }

    const res = await resetAllUserCloudData();
    if (res.error) {
      sync.setLastError(res.error);
      return { ok: false, error: res.error };
    }

    // Cancel pending debounced mutations AFTER cloud reset is confirmed.
    if (profileTimerRef.current) {
      clearTimeout(profileTimerRef.current);
      profileTimerRef.current = null;
    }
    pendingProfilePatchRef.current = {};
    reasonTimersRef.current.forEach((t) => clearTimeout(t));
    reasonTimersRef.current.clear();

    await sync.clearUserQueueState();

    // Clear per-user migration/attachment/reminder metadata so fresh state is completely clean.
    try {
      localStorage.removeItem(`bunkiq_migration_state_v1__${userId}`);
      localStorage.removeItem(`bunkiq_pending_attachment_v1__${userId}`);
      localStorage.removeItem(`bunkiq_last_reminder_date__${userId}`);
    } catch {
      // ignore storage removal errors
    }

    const nowIso = new Date().toISOString();
    const cleared: AppData = {
      ...createEmptyData(),
      profile: { ...dataRef.current.profile },
      attachmentMeta: null,
    };
    dataRef.current = cleared;
    hasPulledFreshRef.current = true;
    setCloudData(cleared);
    sync.setLastSyncedAt(nowIso);
    await saveOfflineSnapshot(userId, cleared, nowIso);

    return { ok: true, error: null, warning: res.data?.warning };
  }, [enabled, userId, sync]);

  const status: SyncUIStatus = !enabled || !userId ? 'idle' : !hasLoaded ? 'loading' : sync.status;

  return {
    cloudData,
    hasLoaded,
    status,
    error: sync.lastError,
    lastSyncedAt: sync.lastSyncedAt,
    pendingCount: sync.pendingCount,
    failedCount: sync.failedCount,
    conflictCount: sync.conflictCount,
    conflicts: sync.conflicts,
    clearError: sync.clearError,
    refresh,
    retryFailed,
    resolveConflict,
    addSubject,
    updateSubjectItem,
    deleteSubject,
    addSlots,
    updateSlot,
    deleteSlot,
    addExtraClass,
    deleteExtraClass,
    importTimetable,
    markSession,
    markAllPresent,
    clearMark,
    updateRecordReason,
    addHoliday,
    deleteHoliday,
    updateProfile,
    resetAllData,
  };
}
