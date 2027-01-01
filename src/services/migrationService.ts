import type { AppData } from '../types';
import { requireSupabase } from '../lib/supabase';
import {
  type DbAttendanceRow,
  type DbHolidayRow,
  type DbProfileRow,
  type DbSubjectRow,
  type DbTimetableRow,
  type DbUserSettingsRow,
  generateUuid,
  getAuthenticatedUserId,
  mapCloudError,
} from './cloudDataService';
import {
  LOCAL_STORAGE_KEY,
  type MigrationCounts,
  type MigrationRecordIssue,
  type MigrationStage,
  buildHolidayNaturalKey,
  buildTimetableNaturalKey,
  computeLocalCounts,
  computeRawChecksum,
  decideAttendanceMergeAction,
  isValidUuid,
  sanitizeSettingsForCloud,
  sanitizeText,
  sumCounts,
  validateAttendanceEntry,
  validateExtraClassRecord,
  validateHolidayRecord,
  validateSubjectRecord,
  validateTimetableSlotRecord,
} from './migrationValidation';

export type MigrationStatus =
  | 'idle'
  | 'running'
  | 'paused'
  | 'completed'
  | 'completed_with_issues';

export interface MigrationVerificationReport {
  verifiedAt: string;
  sourceCounts: MigrationCounts;
  destinationCounts: MigrationCounts;
  orphanedAttendanceSubjects: number;
  orphanedAttendanceSlots: number;
  localDataUnchanged: boolean;
  checksumBefore: string;
  checksumAfter: string;
  allMatched: boolean;
}

export interface MigrationCheckpoint {
  userId: string;
  status: MigrationStatus;
  currentStage: MigrationStage;
  startedAt: string;
  updatedAt: string;
  completedAt: string | null;
  checksumBefore: string;
  sourceCounts: MigrationCounts;
  totalCount: number;
  processedCount: number;
  migratedCount: number;
  skippedCount: number;
  failedCount: number;
  subjectIdMap: Record<string, string>;
  timetableIdMap: Record<string, string>;
  completedKeys: string[];
  skippedItems: MigrationRecordIssue[];
  failedItems: MigrationRecordIssue[];
  lastError: string | null;
  verification: MigrationVerificationReport | null;
}

export interface MigrationPreview {
  userId: string;
  localFound: boolean;
  parseError: string | null;
  localCounts: MigrationCounts;
  localTotal: number;
  cloudCounts: MigrationCounts;
  cloudTotal: number;
  estimatedNew: number;
  estimatedExisting: number;
  invalidLocalCount: number;
  hasLocalAttachment: boolean;
  localAttachmentName: string | null;
  checksum: string;
  checkpoint: MigrationCheckpoint | null;
}

export interface LocalReadResult {
  found: boolean;
  raw: string | null;
  checksum: string;
  parseError: string | null;
  data: Partial<AppData> | null;
}

const CHECKPOINT_PREFIX = 'bunkiq_migration_state_v1__';
const ATTACHMENT_IDB_NAME = 'bunkiq_attachments_db';
const ATTACHMENT_STORE = 'files';
const ATTACHMENT_KEY = 'timetable_reference';

export function getCheckpointKey(userId: string): string {
  return `${CHECKPOINT_PREFIX}${userId}`;
}

export function loadMigrationCheckpoint(userId: string): MigrationCheckpoint | null {
  try {
    const raw = localStorage.getItem(getCheckpointKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as MigrationCheckpoint;
    if (!parsed || parsed.userId !== userId) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveMigrationCheckpoint(checkpoint: MigrationCheckpoint): void {
  try {
    localStorage.setItem(getCheckpointKey(checkpoint.userId), JSON.stringify(checkpoint));
  } catch {
    // Quota error must not mutate bunkiq_data_v1
  }
}

export function clearMigrationCheckpoint(userId: string): void {
  try {
    localStorage.removeItem(getCheckpointKey(userId));
  } catch {
    // Ignore storage removal errors
  }
}

/**
 * STRICTLY READ-ONLY read of localStorage['bunkiq_data_v1'].
 * Never alters, normalizes, or deletes the stored value.
 */
export function readLocalSourceReadOnly(): LocalReadResult {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (raw === null) {
      return { found: false, raw: null, checksum: 'empty', parseError: null, data: null };
    }
    const checksum = computeRawChecksum(raw);
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {
        found: true,
        raw,
        checksum,
        parseError: 'Stored bunkiq_data_v1 value is not a valid JSON object.',
        data: null,
      };
    }
    return {
      found: true,
      raw,
      checksum,
      parseError: null,
      data: parsed as Partial<AppData>,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to parse localStorage data.';
    return {
      found: true,
      raw: null,
      checksum: 'parse_error',
      parseError: message,
      data: null,
    };
  }
}

/**
 * READ-ONLY check for existing timetable attachment metadata in bunkiq_attachments_db.
 * Does NOT read the binary buffer for upload and does NOT modify IndexedDB.
 */
async function checkLocalAttachmentReadOnly(): Promise<{ exists: boolean; name: string | null }> {
  if (typeof indexedDB === 'undefined') return { exists: false, name: null };
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(ATTACHMENT_IDB_NAME, 1);
      req.onsuccess = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(ATTACHMENT_STORE)) {
          db.close();
          resolve({ exists: false, name: null });
          return;
        }
        try {
          const tx = db.transaction(ATTACHMENT_STORE, 'readonly');
          const getReq = tx.objectStore(ATTACHMENT_STORE).get(ATTACHMENT_KEY);
          getReq.onsuccess = () => {
            const val = getReq.result as { name?: string } | undefined;
            db.close();
            resolve({ exists: Boolean(val), name: val?.name ?? null });
          };
          getReq.onerror = () => {
            db.close();
            resolve({ exists: false, name: null });
          };
        } catch {
          db.close();
          resolve({ exists: false, name: null });
        }
      };
      req.onerror = () => resolve({ exists: false, name: null });
    } catch {
      resolve({ exists: false, name: null });
    }
  });
}

async function fetchExistingCloudRows(userId: string) {
  const client = requireSupabase();
  const [profileRes, settingsRes, subjectsRes, timetableRes, attendanceRes, holidaysRes] =
    await Promise.all([
      client.from('profiles').select('*').eq('id', userId).maybeSingle(),
      client.from('user_settings').select('*').eq('user_id', userId).maybeSingle(),
      client.from('subjects').select('*').eq('user_id', userId),
      client.from('timetable').select('*').eq('user_id', userId),
      client.from('attendance').select('*').eq('user_id', userId),
      client.from('holidays').select('*').eq('user_id', userId),
    ]);

  const err =
    profileRes.error ||
    settingsRes.error ||
    subjectsRes.error ||
    timetableRes.error ||
    attendanceRes.error ||
    holidaysRes.error;

  if (err) throw err;

  const allSubjects = (subjectsRes.data as DbSubjectRow[] | null) ?? [];
  const allTimetable = (timetableRes.data as DbTimetableRow[] | null) ?? [];
  const allAttendance = (attendanceRes.data as DbAttendanceRow[] | null) ?? [];
  const allHolidays = (holidaysRes.data as DbHolidayRow[] | null) ?? [];

  return {
    profile: (profileRes.data as DbProfileRow | null) ?? null,
    settings: (settingsRes.data as DbUserSettingsRow | null) ?? null,
    allSubjects,
    activeSubjects: allSubjects.filter((s) => s.deleted_at === null),
    allTimetable,
    activeSlots: allTimetable.filter((t) => !t.is_extra && t.deleted_at === null),
    activeExtras: allTimetable.filter((t) => t.is_extra && t.deleted_at === null),
    allAttendance,
    activeAttendance: allAttendance.filter((a) => a.deleted_at === null),
    allHolidays,
    activeHolidays: allHolidays.filter((h) => h.deleted_at === null),
  };
}

function buildCloudCounts(cloud: Awaited<ReturnType<typeof fetchExistingCloudRows>>): MigrationCounts {
  const hasProfile = Boolean(
    cloud.profile &&
      (cloud.profile.student_name.trim() ||
        cloud.profile.institution.trim() ||
        cloud.profile.roll_number.trim())
  );
  return {
    profile: hasProfile ? 1 : 0,
    settings: cloud.settings ? 1 : 0,
    subjects: cloud.activeSubjects.length,
    timetable: cloud.activeSlots.length,
    extraClasses: cloud.activeExtras.length,
    attendance: cloud.activeAttendance.length,
    holidays: cloud.activeHolidays.length,
  };
}

function countInvalidPreviewItems(data: Partial<AppData>): number {
  let invalid = 0;
  const subjects = Array.isArray(data.subjects) ? data.subjects : [];
  const tempSubjectMap: Record<string, string> = {};
  for (const s of subjects) {
    const res = validateSubjectRecord(s);
    if (!res.ok) invalid++;
    else tempSubjectMap[res.value.id] = res.value.id;
  }
  const slots = Array.isArray(data.timetable) ? data.timetable : [];
  const tempSlotMap: Record<string, string> = {};
  for (const t of slots) {
    const res = validateTimetableSlotRecord(t, tempSubjectMap);
    if (!res.ok) invalid++;
    else tempSlotMap[res.value.id] = res.value.id;
  }
  const extras = Array.isArray(data.extraClasses) ? data.extraClasses : [];
  for (const e of extras) {
    const res = validateExtraClassRecord(e, tempSubjectMap);
    if (!res.ok) invalid++;
    else tempSlotMap[res.value.id] = res.value.id;
  }
  if (data.records && typeof data.records === 'object') {
    for (const [k, r] of Object.entries(data.records)) {
      const res = validateAttendanceEntry(k, r, tempSubjectMap, tempSlotMap);
      if (!res.ok) invalid++;
    }
  }
  const holidays = Array.isArray(data.holidays) ? data.holidays : [];
  for (const h of holidays) {
    const res = validateHolidayRecord(h);
    if (!res.ok) invalid++;
  }
  return invalid;
}

/**
 * Generates a read-only preview comparing localStorage['bunkiq_data_v1']
 * against the authenticated user's existing Supabase rows.
 */
export async function buildMigrationPreview(expectedUserId: string): Promise<{
  preview?: MigrationPreview;
  error: string | null;
}> {
  try {
    const activeUserId = await getAuthenticatedUserId();
    if (activeUserId !== expectedUserId) {
      return { error: 'Authenticated account changed. Please refresh and try again.' };
    }

    const local = readLocalSourceReadOnly();
    const [cloud, attachment] = await Promise.all([
      fetchExistingCloudRows(activeUserId),
      checkLocalAttachmentReadOnly(),
    ]);

    const localCounts = computeLocalCounts(local.data);
    const cloudCounts = buildCloudCounts(cloud);
    const localTotal = sumCounts(localCounts);
    const cloudTotal = sumCounts(cloudCounts);

    // Estimate duplicates/existing matches read-only
    let estimatedExisting = 0;
    const tempSubjectMap: Record<string, string> = {};
    if (local.data) {
      if (localCounts.profile && cloudCounts.profile) estimatedExisting++;
      if (localCounts.settings && cloudCounts.settings) estimatedExisting++;

      const subjectById = new Map(cloud.allSubjects.map((s) => [s.id, s]));
      const subjectByLegacy = new Map(
        cloud.allSubjects.filter((s) => s.legacy_id).map((s) => [s.legacy_id!, s])
      );
      const subjectByName = new Map(
        cloud.activeSubjects.map((s) => [s.name.trim().toLowerCase(), s])
      );

      for (const raw of Array.isArray(local.data.subjects) ? local.data.subjects : []) {
        const v = validateSubjectRecord(raw);
        if (!v.ok) continue;
        const match =
          subjectById.get(v.value.id) ??
          subjectByLegacy.get(v.value.id) ??
          subjectByName.get(v.value.name.trim().toLowerCase());
        if (match) {
          estimatedExisting++;
          tempSubjectMap[v.value.id] = match.id;
        }
      }

      const ttById = new Map(cloud.allTimetable.map((t) => [t.id, t]));
      const ttByLegacy = new Map(
        cloud.allTimetable.filter((t) => t.legacy_id).map((t) => [t.legacy_id!, t])
      );
      const ttByNatural = new Map(
        cloud.activeSlots.map((t) => [
          buildTimetableNaturalKey(
            t.subject_id,
            false,
            t.day_of_week ?? -1,
            t.start_time,
            t.end_time,
            t.class_type
          ),
          t,
        ])
      );
      const extraByNatural = new Map(
        cloud.activeExtras.map((t) => [
          buildTimetableNaturalKey(
            t.subject_id,
            true,
            t.specific_date ?? '',
            t.start_time,
            t.end_time,
            t.class_type
          ),
          t,
        ])
      );

      for (const raw of Array.isArray(local.data.timetable) ? local.data.timetable : []) {
        const v = validateTimetableSlotRecord(raw, tempSubjectMap);
        if (!v.ok) continue;
        const match =
          ttById.get(v.value.id) ??
          ttByLegacy.get(v.value.id) ??
          ttByNatural.get(
            buildTimetableNaturalKey(
              v.cloudSubjectId,
              false,
              v.value.dayOfWeek,
              v.value.startTime,
              v.value.endTime,
              v.value.type
            )
          );
        if (match) estimatedExisting++;
      }

      for (const raw of Array.isArray(local.data.extraClasses) ? local.data.extraClasses : []) {
        const v = validateExtraClassRecord(raw, tempSubjectMap);
        if (!v.ok) continue;
        const match =
          ttById.get(v.value.id) ??
          ttByLegacy.get(v.value.id) ??
          extraByNatural.get(
            buildTimetableNaturalKey(
              v.cloudSubjectId,
              true,
              v.value.date,
              v.value.startTime,
              v.value.endTime,
              v.value.type
            )
          );
        if (match) estimatedExisting++;
      }

      const attByLegacyKey = new Map(
        cloud.allAttendance.filter((a) => a.legacy_key).map((a) => [a.legacy_key!, a])
      );
      if (local.data.records && typeof local.data.records === 'object') {
        for (const [key, raw] of Object.entries(local.data.records)) {
          const r = raw as unknown as Record<string, unknown> | null;
          const legacyKey = (r && typeof r.id === 'string' && r.id.trim()) || key;
          if (attByLegacyKey.has(legacyKey)) estimatedExisting++;
        }
      }

      const holById = new Map(cloud.allHolidays.map((h) => [h.id, h]));
      const holByLegacy = new Map(
        cloud.allHolidays.filter((h) => h.legacy_id).map((h) => [h.legacy_id!, h])
      );
      const holByNatural = new Map(
        cloud.activeHolidays.map((h) => [
          buildHolidayNaturalKey(h.name, h.start_date, h.end_date, h.kind),
          h,
        ])
      );
      for (const raw of Array.isArray(local.data.holidays) ? local.data.holidays : []) {
        const v = validateHolidayRecord(raw);
        if (!v.ok) continue;
        if (
          holById.get(v.value.id) ||
          holByLegacy.get(v.value.id) ||
          holByNatural.get(
            buildHolidayNaturalKey(v.value.name, v.value.startDate, v.value.endDate, v.value.kind)
          )
        ) {
          estimatedExisting++;
        }
      }
    }

    const invalidLocalCount = local.data ? countInvalidPreviewItems(local.data) : 0;
    const estimatedNew = Math.max(0, localTotal - estimatedExisting - invalidLocalCount);

    return {
      error: null,
      preview: {
        userId: activeUserId,
        localFound: local.found,
        parseError: local.parseError,
        localCounts,
        localTotal,
        cloudCounts,
        cloudTotal,
        estimatedNew,
        estimatedExisting,
        invalidLocalCount,
        hasLocalAttachment: attachment.exists,
        localAttachmentName: attachment.name,
        checksum: local.checksum,
        checkpoint: loadMigrationCheckpoint(activeUserId),
      },
    };
  } catch (err) {
    const mapped = mapCloudError(err);
    return { error: mapped.message };
  }
}

export interface RunMigrationOptions {
  expectedUserId: string;
  mode: 'fresh' | 'resume' | 'retry_failed';
  signal?: AbortSignal;
  onProgress?: (checkpoint: MigrationCheckpoint) => void;
}

/**
 * Executes the explicit, user-confirmed historical migration from
 * localStorage['bunkiq_data_v1'] into the authenticated user's Supabase account.
 *
 * Guarantees:
 * - Strict dependency order: profile -> settings -> subjects -> timetable -> extra_classes -> attendance -> holidays -> verifying.
 * - Never writes to or clears localStorage['bunkiq_data_v1'] or bunkiq_attachments_db.
 * - Revalidates auth.getUser().id before starting and before every stage.
 * - Resumable & idempotent via per-user MigrationCheckpoint.
 */
export async function runLocalToCloudMigration({
  expectedUserId,
  mode,
  signal,
  onProgress,
}: RunMigrationOptions): Promise<MigrationCheckpoint> {
  const ensureUser = async () => {
    const activeUserId = await getAuthenticatedUserId();
    if (activeUserId !== expectedUserId) {
      throw new Error('Active Supabase account changed — migration stopped to protect account isolation.');
    }
    return activeUserId;
  };

  const local = readLocalSourceReadOnly();
  const nowIso = new Date().toISOString();
  const localCounts = computeLocalCounts(local.data);
  const totalCount = sumCounts(localCounts);

  const prev = mode === 'fresh' ? null : loadMigrationCheckpoint(expectedUserId);
  const checkpoint: MigrationCheckpoint =
    prev && mode !== 'fresh'
      ? {
          ...prev,
          status: 'running',
          updatedAt: nowIso,
          completedAt: null,
          lastError: null,
          verification: null,
          sourceCounts: localCounts,
          totalCount,
          completedKeys: [...prev.completedKeys],
          skippedItems: [...prev.skippedItems],
          failedItems: mode === 'retry_failed' ? [] : [...prev.failedItems],
          subjectIdMap: { ...prev.subjectIdMap },
          timetableIdMap: { ...prev.timetableIdMap },
        }
      : {
          userId: expectedUserId,
          status: 'running',
          currentStage: 'profile',
          startedAt: nowIso,
          updatedAt: nowIso,
          completedAt: null,
          checksumBefore: local.checksum,
          sourceCounts: localCounts,
          totalCount,
          processedCount: 0,
          migratedCount: 0,
          skippedCount: 0,
          failedCount: 0,
          subjectIdMap: {},
          timetableIdMap: {},
          completedKeys: [],
          skippedItems: [],
          failedItems: [],
          lastError: null,
          verification: null,
        };

  const retryKeySet =
    mode === 'retry_failed' && prev ? new Set(prev.failedItems.map((f) => f.key)) : null;

  const completedSet = new Set(checkpoint.completedKeys);
  const skippedMap = new Map(checkpoint.skippedItems.map((i) => [i.key, i]));
  const failedMap = new Map(checkpoint.failedItems.map((i) => [i.key, i]));

  const emit = () => {
    checkpoint.updatedAt = new Date().toISOString();
    checkpoint.completedKeys = Array.from(completedSet);
    checkpoint.skippedItems = Array.from(skippedMap.values());
    checkpoint.failedItems = Array.from(failedMap.values());
    checkpoint.skippedCount = checkpoint.skippedItems.length;
    checkpoint.failedCount = checkpoint.failedItems.length;
    checkpoint.processedCount = checkpoint.migratedCount + checkpoint.skippedCount + checkpoint.failedCount;
    saveMigrationCheckpoint(checkpoint);
    onProgress?.({ ...checkpoint });
  };

  const shouldProcess = (key: string) => {
    if (retryKeySet) return retryKeySet.has(key);
    return !completedSet.has(key);
  };

  const markMigrated = (key: string) => {
    completedSet.add(key);
    failedMap.delete(key);
    skippedMap.delete(key);
    checkpoint.migratedCount++;
  };

  const markSkipped = (issue: MigrationRecordIssue) => {
    completedSet.add(issue.key);
    failedMap.delete(issue.key);
    skippedMap.set(issue.key, issue);
  };

  const markFailed = (issue: MigrationRecordIssue) => {
    failedMap.set(issue.key, issue);
  };

  const checkPaused = (): boolean => {
    if (signal?.aborted) {
      checkpoint.status = 'paused';
      checkpoint.lastError = 'Migration paused by user. Progress has been saved — you can resume anytime.';
      emit();
      return true;
    }
    return false;
  };

  if (!local.found || local.parseError || !local.data) {
    checkpoint.status = local.parseError ? 'completed_with_issues' : 'completed';
    checkpoint.completedAt = new Date().toISOString();
    checkpoint.lastError = local.parseError ?? null;
    emit();
    return checkpoint;
  }

  try {
    const userId = await ensureUser();
    const client = requireSupabase();
    emit();

    const cloud = await fetchExistingCloudRows(userId);

    // Seed lookup maps from existing cloud rows (ensures idempotency across retries & runs)
    const subjectById = new Map<string, DbSubjectRow>(cloud.allSubjects.map((s) => [s.id, s]));
    const subjectByLegacy = new Map<string, DbSubjectRow>(
      cloud.allSubjects.filter((s) => s.legacy_id).map((s) => [s.legacy_id!, s])
    );
    const subjectByName = new Map<string, DbSubjectRow>(
      cloud.activeSubjects.map((s) => [s.name.trim().toLowerCase(), s])
    );

    const ttById = new Map<string, DbTimetableRow>(cloud.allTimetable.map((t) => [t.id, t]));
    const ttByLegacy = new Map<string, DbTimetableRow>(
      cloud.allTimetable.filter((t) => t.legacy_id).map((t) => [t.legacy_id!, t])
    );
    const slotByNatural = new Map<string, DbTimetableRow>(
      cloud.activeSlots.map((t) => [
        buildTimetableNaturalKey(
          t.subject_id,
          false,
          t.day_of_week ?? -1,
          t.start_time,
          t.end_time,
          t.class_type
        ),
        t,
      ])
    );
    const extraByNatural = new Map<string, DbTimetableRow>(
      cloud.activeExtras.map((t) => [
        buildTimetableNaturalKey(
          t.subject_id,
          true,
          t.specific_date ?? '',
          t.start_time,
          t.end_time,
          t.class_type
        ),
        t,
      ])
    );

    const attByLegacyKey = new Map<string, DbAttendanceRow>(
      cloud.allAttendance.filter((a) => a.legacy_key).map((a) => [a.legacy_key!, a])
    );
    const attByDateSlot = new Map<string, DbAttendanceRow>(
      cloud.activeAttendance
        .filter((a) => a.timetable_id)
        .map((a) => [`${a.record_date}__${a.timetable_id}`, a])
    );

    const holById = new Map<string, DbHolidayRow>(cloud.allHolidays.map((h) => [h.id, h]));
    const holByLegacy = new Map<string, DbHolidayRow>(
      cloud.allHolidays.filter((h) => h.legacy_id).map((h) => [h.legacy_id!, h])
    );
    const holByNatural = new Map<string, DbHolidayRow>(
      cloud.activeHolidays.map((h) => [
        buildHolidayNaturalKey(h.name, h.start_date, h.end_date, h.kind),
        h,
      ])
    );

    const handleNetworkOrAuthAbort = (err: unknown): boolean => {
      const mapped = mapCloudError(err);
      if (mapped.isNetworkError || mapped.isAuthError) {
        checkpoint.status = 'paused';
        checkpoint.lastError = mapped.message;
        emit();
        return true;
      }
      return false;
    };

    // ------------------------------------------------------------------------
    // Stage 1: Profile
    // ------------------------------------------------------------------------
    checkpoint.currentStage = 'profile';
    emit();
    if (checkPaused()) return checkpoint;
    await ensureUser();

    const profileKey = 'profile:self';
    if (localCounts.profile > 0 && shouldProcess(profileKey)) {
      try {
        const p = local.data.profile!;
        const cloudP = cloud.profile;
        // Fill missing/empty cloud profile fields only; never blindly overwrite user-entered cloud profile info.
        const patch: Record<string, string> = {};
        if (sanitizeText(p.studentName) && !cloudP?.student_name?.trim()) {
          patch.student_name = sanitizeText(p.studentName);
        }
        if (sanitizeText(p.institution) && !cloudP?.institution?.trim()) {
          patch.institution = sanitizeText(p.institution);
        }
        if (sanitizeText(p.rollNumber) && !cloudP?.roll_number?.trim()) {
          patch.roll_number = sanitizeText(p.rollNumber);
        }
        if (sanitizeText(p.semester) && (!cloudP?.semester?.trim() || cloudP.semester === 'Semester 1')) {
          if (sanitizeText(p.semester) !== (cloudP?.semester?.trim() || '')) {
            patch.semester = sanitizeText(p.semester);
          }
        }

        if (Object.keys(patch).length === 0) {
          markSkipped({
            key: profileKey,
            stage: 'profile',
            label: 'Profile',
            reason: 'Existing cloud profile fields preserved (already populated).',
          });
        } else {
          const { error } = await client
            .from('profiles')
            .upsert({ id: userId, ...patch }, { onConflict: 'id' });
          if (error) {
            if (handleNetworkOrAuthAbort(error)) return checkpoint;
            markFailed({
              key: profileKey,
              stage: 'profile',
              label: 'Profile',
              reason: mapCloudError(error).message,
              retryable: true,
            });
          } else {
            markMigrated(profileKey);
          }
        }
      } catch (err) {
        if (handleNetworkOrAuthAbort(err)) return checkpoint;
        markFailed({
          key: profileKey,
          stage: 'profile',
          label: 'Profile',
          reason: mapCloudError(err).message,
          retryable: true,
        });
      }
      emit();
    }

    // ------------------------------------------------------------------------
    // Stage 2: User Settings
    // ------------------------------------------------------------------------
    checkpoint.currentStage = 'settings';
    emit();
    if (checkPaused()) return checkpoint;
    await ensureUser();

    const settingsKey = 'settings:self';
    if (localCounts.settings > 0 && shouldProcess(settingsKey)) {
      try {
        const { payload, warnings } = sanitizeSettingsForCloud(local.data.profile!);
        if (cloud.settings) {
          // Preserve existing cloud user_settings if user already configured cloud rules.
          markSkipped({
            key: settingsKey,
            stage: 'settings',
            label: 'User Settings',
            reason:
              warnings.length > 0
                ? `Existing cloud settings preserved. Note: ${warnings.join(' ')}`
                : 'Existing cloud settings preserved to avoid overwriting newer preferences.',
          });
        } else {
          const { error } = await client
            .from('user_settings')
            .upsert({ user_id: userId, ...payload }, { onConflict: 'user_id' });
          if (error) {
            if (handleNetworkOrAuthAbort(error)) return checkpoint;
            markFailed({
              key: settingsKey,
              stage: 'settings',
              label: 'User Settings',
              reason: mapCloudError(error).message,
              retryable: true,
            });
          } else {
            markMigrated(settingsKey);
          }
        }
      } catch (err) {
        if (handleNetworkOrAuthAbort(err)) return checkpoint;
        markFailed({
          key: settingsKey,
          stage: 'settings',
          label: 'User Settings',
          reason: mapCloudError(err).message,
          retryable: true,
        });
      }
      emit();
    }

    // ------------------------------------------------------------------------
    // Stage 3: Subjects
    // ------------------------------------------------------------------------
    checkpoint.currentStage = 'subjects';
    emit();
    if (checkPaused()) return checkpoint;
    await ensureUser();

    const localSubjects = Array.isArray(local.data.subjects) ? local.data.subjects : [];
    for (let idx = 0; idx < localSubjects.length; idx++) {
      if (checkPaused()) return checkpoint;
      const raw = localSubjects[idx];
      const v = validateSubjectRecord(raw);
      const itemKey = `subject:${v.ok ? v.value.id : `idx_${idx}`}`;

      if (!v.ok) {
        if (shouldProcess(itemKey)) {
          markFailed({
            key: itemKey,
            stage: 'subjects',
            label: v.label,
            reason: v.reason,
            retryable: false,
          });
        }
        continue;
      }

      // Always keep mapping warm even if skipped on resume
      const existing =
        subjectById.get(v.value.id) ??
        subjectByLegacy.get(v.value.id) ??
        subjectByName.get(v.value.name.trim().toLowerCase());
      if (existing) {
        checkpoint.subjectIdMap[v.value.id] = existing.id;
        if (shouldProcess(itemKey)) {
          markSkipped({
            key: itemKey,
            stage: 'subjects',
            label: v.value.name,
            reason:
              existing.deleted_at !== null
                ? 'Matched existing soft-deleted cloud subject (preserved).'
                : `Matched existing cloud subject "${existing.name}".`,
          });
        }
        continue;
      }

      if (!shouldProcess(itemKey)) continue;

      try {
        const id = isValidUuid(v.value.id) ? v.value.id : generateUuid();
        const legacyId = isValidUuid(v.value.id) ? null : v.value.id;
        const { data, error } = await client
          .from('subjects')
          .insert({
            id,
            user_id: userId,
            legacy_id: legacyId,
            name: v.value.name,
            code: v.value.code,
            color: v.value.color,
            target_percent: v.value.targetPercent ?? null,
            faculty: v.value.faculty ?? null,
            room: v.value.room ?? null,
            credits: v.value.credits ?? null,
          })
          .select('*')
          .single();

        if (error) {
          if (handleNetworkOrAuthAbort(error)) return checkpoint;
          markFailed({
            key: itemKey,
            stage: 'subjects',
            label: v.value.name,
            reason: mapCloudError(error).message,
            retryable: true,
          });
        } else {
          const inserted = data as DbSubjectRow;
          subjectById.set(inserted.id, inserted);
          if (inserted.legacy_id) subjectByLegacy.set(inserted.legacy_id, inserted);
          subjectByName.set(inserted.name.trim().toLowerCase(), inserted);
          checkpoint.subjectIdMap[v.value.id] = inserted.id;
          markMigrated(itemKey);
        }
      } catch (err) {
        if (handleNetworkOrAuthAbort(err)) return checkpoint;
        markFailed({
          key: itemKey,
          stage: 'subjects',
          label: v.value.name,
          reason: mapCloudError(err).message,
          retryable: true,
        });
      }

      if ((idx + 1) % 10 === 0 || idx === localSubjects.length - 1) emit();
    }
    emit();

    // ------------------------------------------------------------------------
    // Stage 4: Timetable Slots (recurring, is_extra = false)
    // ------------------------------------------------------------------------
    checkpoint.currentStage = 'timetable';
    emit();
    if (checkPaused()) return checkpoint;
    await ensureUser();

    const localSlots = Array.isArray(local.data.timetable) ? local.data.timetable : [];
    for (let idx = 0; idx < localSlots.length; idx++) {
      if (checkPaused()) return checkpoint;
      const raw = localSlots[idx];
      const v = validateTimetableSlotRecord(raw, checkpoint.subjectIdMap);
      const itemKey = `timetable:${v.ok ? v.value.id : `idx_${idx}`}`;

      if (!v.ok) {
        if (shouldProcess(itemKey)) {
          markFailed({
            key: itemKey,
            stage: 'timetable',
            label: v.label,
            reason: v.reason,
            retryable: false,
          });
        }
        continue;
      }

      const naturalKey = buildTimetableNaturalKey(
        v.cloudSubjectId,
        false,
        v.value.dayOfWeek,
        v.value.startTime,
        v.value.endTime,
        v.value.type
      );
      const existing =
        ttById.get(v.value.id) ?? ttByLegacy.get(v.value.id) ?? slotByNatural.get(naturalKey);

      if (existing) {
        checkpoint.timetableIdMap[v.value.id] = existing.id;
        if (shouldProcess(itemKey)) {
          markSkipped({
            key: itemKey,
            stage: 'timetable',
            label: `${v.value.startTime}–${v.value.endTime}`,
            reason: 'Matched existing cloud timetable slot.',
          });
        }
        continue;
      }

      if (!shouldProcess(itemKey)) continue;

      try {
        const id = isValidUuid(v.value.id) ? v.value.id : generateUuid();
        const legacyId = isValidUuid(v.value.id) ? null : v.value.id;
        const { data, error } = await client
          .from('timetable')
          .insert({
            id,
            user_id: userId,
            subject_id: v.cloudSubjectId,
            legacy_id: legacyId,
            is_extra: false,
            day_of_week: v.value.dayOfWeek,
            specific_date: null,
            start_time: v.value.startTime,
            end_time: v.value.endTime,
            room: v.value.room ?? null,
            faculty: v.value.faculty ?? null,
            class_type: v.value.type,
            note: null,
          })
          .select('*')
          .single();

        if (error) {
          if (handleNetworkOrAuthAbort(error)) return checkpoint;
          markFailed({
            key: itemKey,
            stage: 'timetable',
            label: `${v.value.startTime}–${v.value.endTime}`,
            reason: mapCloudError(error).message,
            retryable: true,
          });
        } else {
          const inserted = data as DbTimetableRow;
          ttById.set(inserted.id, inserted);
          if (inserted.legacy_id) ttByLegacy.set(inserted.legacy_id, inserted);
          slotByNatural.set(naturalKey, inserted);
          checkpoint.timetableIdMap[v.value.id] = inserted.id;
          markMigrated(itemKey);
        }
      } catch (err) {
        if (handleNetworkOrAuthAbort(err)) return checkpoint;
        markFailed({
          key: itemKey,
          stage: 'timetable',
          label: `${v.value.startTime}–${v.value.endTime}`,
          reason: mapCloudError(err).message,
          retryable: true,
        });
      }

      if ((idx + 1) % 15 === 0 || idx === localSlots.length - 1) emit();
    }
    emit();

    // ------------------------------------------------------------------------
    // Stage 5: Extra Classes (is_extra = true)
    // ------------------------------------------------------------------------
    checkpoint.currentStage = 'extra_classes';
    emit();
    if (checkPaused()) return checkpoint;
    await ensureUser();

    const localExtras = Array.isArray(local.data.extraClasses) ? local.data.extraClasses : [];
    for (let idx = 0; idx < localExtras.length; idx++) {
      if (checkPaused()) return checkpoint;
      const raw = localExtras[idx];
      const v = validateExtraClassRecord(raw, checkpoint.subjectIdMap);
      const itemKey = `extra:${v.ok ? v.value.id : `idx_${idx}`}`;

      if (!v.ok) {
        if (shouldProcess(itemKey)) {
          markFailed({
            key: itemKey,
            stage: 'extra_classes',
            label: v.label,
            reason: v.reason,
            retryable: false,
          });
        }
        continue;
      }

      const naturalKey = buildTimetableNaturalKey(
        v.cloudSubjectId,
        true,
        v.value.date,
        v.value.startTime,
        v.value.endTime,
        v.value.type
      );
      const existing =
        ttById.get(v.value.id) ?? ttByLegacy.get(v.value.id) ?? extraByNatural.get(naturalKey);

      if (existing) {
        checkpoint.timetableIdMap[v.value.id] = existing.id;
        if (shouldProcess(itemKey)) {
          markSkipped({
            key: itemKey,
            stage: 'extra_classes',
            label: `Extra ${v.value.date} ${v.value.startTime}`,
            reason: 'Matched existing cloud extra class.',
          });
        }
        continue;
      }

      if (!shouldProcess(itemKey)) continue;

      try {
        const id = isValidUuid(v.value.id) ? v.value.id : generateUuid();
        const legacyId = isValidUuid(v.value.id) ? null : v.value.id;
        const { data, error } = await client
          .from('timetable')
          .insert({
            id,
            user_id: userId,
            subject_id: v.cloudSubjectId,
            legacy_id: legacyId,
            is_extra: true,
            day_of_week: null,
            specific_date: v.value.date,
            start_time: v.value.startTime,
            end_time: v.value.endTime,
            room: v.value.room ?? null,
            faculty: v.value.faculty ?? null,
            class_type: v.value.type,
            note: v.value.note ?? null,
          })
          .select('*')
          .single();

        if (error) {
          if (handleNetworkOrAuthAbort(error)) return checkpoint;
          markFailed({
            key: itemKey,
            stage: 'extra_classes',
            label: `Extra ${v.value.date} ${v.value.startTime}`,
            reason: mapCloudError(error).message,
            retryable: true,
          });
        } else {
          const inserted = data as DbTimetableRow;
          ttById.set(inserted.id, inserted);
          if (inserted.legacy_id) ttByLegacy.set(inserted.legacy_id, inserted);
          extraByNatural.set(naturalKey, inserted);
          checkpoint.timetableIdMap[v.value.id] = inserted.id;
          markMigrated(itemKey);
        }
      } catch (err) {
        if (handleNetworkOrAuthAbort(err)) return checkpoint;
        markFailed({
          key: itemKey,
          stage: 'extra_classes',
          label: `Extra ${v.value.date} ${v.value.startTime}`,
          reason: mapCloudError(err).message,
          retryable: true,
        });
      }

      if ((idx + 1) % 15 === 0 || idx === localExtras.length - 1) emit();
    }
    emit();

    // ------------------------------------------------------------------------
    // Stage 6: Attendance Records
    // ------------------------------------------------------------------------
    checkpoint.currentStage = 'attendance';
    emit();
    if (checkPaused()) return checkpoint;
    await ensureUser();

    const recordEntries =
      local.data.records && typeof local.data.records === 'object'
        ? Object.entries(local.data.records)
        : [];

    for (let idx = 0; idx < recordEntries.length; idx++) {
      if (checkPaused()) return checkpoint;
      const [rawKey, rawVal] = recordEntries[idx];
      const v = validateAttendanceEntry(
        rawKey,
        rawVal,
        checkpoint.subjectIdMap,
        checkpoint.timetableIdMap
      );
      const itemKey = `attendance:${v.ok ? v.legacyKey : rawKey}`;

      if (!shouldProcess(itemKey)) continue;

      if (!v.ok) {
        markFailed({
          key: itemKey,
          stage: 'attendance',
          label: v.label,
          reason: v.reason,
          retryable: false,
        });
        continue;
      }

      const dateSlotKey = v.cloudTimetableId ? `${v.value.date}__${v.cloudTimetableId}` : null;
      const existing =
        attByLegacyKey.get(v.legacyKey) ??
        (dateSlotKey ? attByDateSlot.get(dateSlotKey) : undefined);

      if (existing) {
        const decision = decideAttendanceMergeAction(
          v.value,
          existing,
          v.cloudSubjectId,
          v.cloudTimetableId
        );

        if (decision === 'skip_identical') {
          markSkipped({
            key: itemKey,
            stage: 'attendance',
            label: `${v.value.date} · ${v.value.status}`,
            reason: 'Already exists in cloud with identical values.',
          });
        } else if (decision === 'skip_cloud_newer') {
          markSkipped({
            key: itemKey,
            stage: 'attendance',
            label: `${v.value.date} · ${v.value.status}`,
            reason: 'Cloud record is newer — preserved cloud version.',
          });
        } else if (decision === 'skip_uncertain_timestamp') {
          markSkipped({
            key: itemKey,
            stage: 'attendance',
            label: `${v.value.date} · ${v.value.status}`,
            reason: 'Timestamp comparison uncertain — preserved existing cloud record.',
          });
        } else {
          // Local timestamp is strictly newer than cloud -> update safely
          try {
            const { data, error } = await client
              .from('attendance')
              .update({
                subject_id: v.cloudSubjectId,
                timetable_id: v.cloudTimetableId,
                record_date: v.value.date,
                start_time: v.value.startTime,
                end_time: v.value.endTime,
                class_type: v.value.type,
                room: v.value.room ?? null,
                status: v.value.status,
                reason: v.value.reason ?? null,
                note: v.value.note ?? null,
                is_extra: Boolean(v.value.isExtra),
                deleted_at: null,
              })
              .eq('id', existing.id)
              .eq('user_id', userId)
              .select('*')
              .single();

            if (error) {
              if (handleNetworkOrAuthAbort(error)) return checkpoint;
              markFailed({
                key: itemKey,
                stage: 'attendance',
                label: `${v.value.date} · ${v.value.status}`,
                reason: mapCloudError(error).message,
                retryable: true,
              });
            } else {
              const updated = data as DbAttendanceRow;
              if (updated.legacy_key) attByLegacyKey.set(updated.legacy_key, updated);
              if (updated.timetable_id) {
                attByDateSlot.set(`${updated.record_date}__${updated.timetable_id}`, updated);
              }
              markMigrated(itemKey);
            }
          } catch (err) {
            if (handleNetworkOrAuthAbort(err)) return checkpoint;
            markFailed({
              key: itemKey,
              stage: 'attendance',
              label: `${v.value.date} · ${v.value.status}`,
              reason: mapCloudError(err).message,
              retryable: true,
            });
          }
        }
      } else {
        try {
          const insertRow: Record<string, unknown> = {
              id: generateUuid(),
              user_id: userId,
              subject_id: v.cloudSubjectId,
              timetable_id: v.cloudTimetableId,
              legacy_key: v.legacyKey,
              record_date: v.value.date,
              start_time: v.value.startTime,
              end_time: v.value.endTime,
              class_type: v.value.type,
              room: v.value.room ?? null,
              status: v.value.status,
              reason: v.value.reason ?? null,
              note: v.value.note ?? null,
              is_extra: Boolean(v.value.isExtra),
            };
          if (Date.parse(v.value.updatedAt) > 0) {
            insertRow.updated_at = v.value.updatedAt;
          }
          const { data, error } = await client
            .from('attendance')
            .insert(insertRow)
            .select('*')
            .single();

          if (error) {
            if (handleNetworkOrAuthAbort(error)) return checkpoint;
            markFailed({
              key: itemKey,
              stage: 'attendance',
              label: `${v.value.date} · ${v.value.status}`,
              reason: mapCloudError(error).message,
              retryable: true,
            });
          } else {
            const inserted = data as DbAttendanceRow;
            if (inserted.legacy_key) attByLegacyKey.set(inserted.legacy_key, inserted);
            if (inserted.timetable_id) {
              attByDateSlot.set(`${inserted.record_date}__${inserted.timetable_id}`, inserted);
            }
            markMigrated(itemKey);
          }
        } catch (err) {
          if (handleNetworkOrAuthAbort(err)) return checkpoint;
          markFailed({
            key: itemKey,
            stage: 'attendance',
            label: `${v.value.date} · ${v.value.status}`,
            reason: mapCloudError(err).message,
            retryable: true,
          });
        }
      }

      if ((idx + 1) % 25 === 0 || idx === recordEntries.length - 1) emit();
    }
    emit();

    // ------------------------------------------------------------------------
    // Stage 7: Holidays
    // ------------------------------------------------------------------------
    checkpoint.currentStage = 'holidays';
    emit();
    if (checkPaused()) return checkpoint;
    await ensureUser();

    const localHolidays = Array.isArray(local.data.holidays) ? local.data.holidays : [];
    for (let idx = 0; idx < localHolidays.length; idx++) {
      if (checkPaused()) return checkpoint;
      const raw = localHolidays[idx];
      const v = validateHolidayRecord(raw);
      const itemKey = `holiday:${v.ok ? v.value.id : `idx_${idx}`}`;

      if (!shouldProcess(itemKey)) continue;

      if (!v.ok) {
        markFailed({
          key: itemKey,
          stage: 'holidays',
          label: v.label,
          reason: v.reason,
          retryable: false,
        });
        continue;
      }

      const naturalKey = buildHolidayNaturalKey(
        v.value.name,
        v.value.startDate,
        v.value.endDate,
        v.value.kind
      );
      const existing =
        holById.get(v.value.id) ?? holByLegacy.get(v.value.id) ?? holByNatural.get(naturalKey);

      if (existing) {
        markSkipped({
          key: itemKey,
          stage: 'holidays',
          label: v.value.name,
          reason: 'Matched existing cloud holiday.',
        });
        continue;
      }

      try {
        const id = isValidUuid(v.value.id) ? v.value.id : generateUuid();
        const legacyId = isValidUuid(v.value.id) ? null : v.value.id;
        const { data, error } = await client
          .from('holidays')
          .insert({
            id,
            user_id: userId,
            legacy_id: legacyId,
            name: v.value.name,
            start_date: v.value.startDate,
            end_date: v.value.endDate,
            kind: v.value.kind,
          })
          .select('*')
          .single();

        if (error) {
          if (handleNetworkOrAuthAbort(error)) return checkpoint;
          markFailed({
            key: itemKey,
            stage: 'holidays',
            label: v.value.name,
            reason: mapCloudError(error).message,
            retryable: true,
          });
        } else {
          const inserted = data as DbHolidayRow;
          holById.set(inserted.id, inserted);
          if (inserted.legacy_id) holByLegacy.set(inserted.legacy_id, inserted);
          holByNatural.set(naturalKey, inserted);
          markMigrated(itemKey);
        }
      } catch (err) {
        if (handleNetworkOrAuthAbort(err)) return checkpoint;
        markFailed({
          key: itemKey,
          stage: 'holidays',
          label: v.value.name,
          reason: mapCloudError(err).message,
          retryable: true,
        });
      }

      if ((idx + 1) % 10 === 0 || idx === localHolidays.length - 1) emit();
    }
    emit();

    // ------------------------------------------------------------------------
    // Stage 8: Post-Migration Verification
    // ------------------------------------------------------------------------
    checkpoint.currentStage = 'verifying';
    emit();
    await ensureUser();

    const verifiedCloud = await fetchExistingCloudRows(userId);
    const destCounts = buildCloudCounts(verifiedCloud);

    const activeSubjectIds = new Set(verifiedCloud.activeSubjects.map((s) => s.id));
    const activeTimetableIds = new Set(
      verifiedCloud.allTimetable.filter((t) => t.deleted_at === null).map((t) => t.id)
    );

    let orphanedAttendanceSubjects = 0;
    let orphanedAttendanceSlots = 0;
    for (const a of verifiedCloud.activeAttendance) {
      if (a.subject_id && !activeSubjectIds.has(a.subject_id)) orphanedAttendanceSubjects++;
      if (a.timetable_id && !activeTimetableIds.has(a.timetable_id)) orphanedAttendanceSlots++;
    }

    const postLocal = readLocalSourceReadOnly();
    const localDataUnchanged = postLocal.checksum === checkpoint.checksumBefore;

    checkpoint.verification = {
      verifiedAt: new Date().toISOString(),
      sourceCounts: localCounts,
      destinationCounts: destCounts,
      orphanedAttendanceSubjects,
      orphanedAttendanceSlots,
      localDataUnchanged,
      checksumBefore: checkpoint.checksumBefore,
      checksumAfter: postLocal.checksum,
      allMatched:
        failedMap.size === 0 &&
        localDataUnchanged &&
        destCounts.subjects >= localCounts.subjects - failedMap.size &&
        destCounts.attendance >= Math.max(0, localCounts.attendance - failedMap.size),
    };

    checkpoint.status =
      failedMap.size > 0 || !localDataUnchanged ? 'completed_with_issues' : 'completed';
    checkpoint.completedAt = new Date().toISOString();
    checkpoint.lastError = !localDataUnchanged
      ? 'Warning: localStorage checksum changed during migration.'
      : null;
    emit();
    return checkpoint;
  } catch (err) {
    checkpoint.status = 'paused';
    checkpoint.lastError = mapCloudError(err).message;
    emit();
    return checkpoint;
  }
}
