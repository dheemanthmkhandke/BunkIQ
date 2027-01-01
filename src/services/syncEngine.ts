import type {
  AttendanceRecord,
  ExtraClass,
  Holiday,
  Subject,
  TimetableSlot,
  UserProfile,
} from '../types';
import { requireSupabase } from '../lib/supabase';
import {
  type SyncConflict,
  type SyncQueueItem,
  saveOfflineSnapshot,
} from '../lib/offlineDB';
import {
  type CloudResult,
  type DbAttendanceRow,
  type DbSubjectRow,
  type DbTimetableRow,
  fetchAllCloudData,
  generateUuid,
  getAuthenticatedUserId,
  mapDbAttendance,
  mapDbSubject,
  mapDbTimetableSlot,
} from './cloudDataService';
import { createSubject, softDeleteSubject, updateSubject } from './subjectCloudService';
import {
  createExtraClass,
  createTimetableSlots,
  softDeleteTimetableEntry,
  updateTimetableSlot,
} from './timetableCloudService';
import {
  createHoliday,
  softDeleteAttendanceRecord,
  softDeleteHoliday,
  upsertAttendanceRecord,
} from './attendanceCloudService';
import { updateProfileAndSettings } from './settingsCloudService';
import {
  computeBackoffDelayMs,
  getConflictsForUser,
  getQueueForUser,
  removeConflict,
  removeQueueItem,
  saveConflict,
  updateQueueItem,
} from './syncQueueService';

export interface SyncRunSummary {
  processed: number;
  succeeded: number;
  failed: number;
  conflicts: number;
  skippedOffline: boolean;
  authMismatch: boolean;
  lastError: string | null;
  lastSyncedAt: string | null;
  nextRetryAt: number | null;
  pulledData?: Awaited<ReturnType<typeof fetchAllCloudData>>['data'];
}

let inFlightUserId: string | null = null;

function isNavigatorOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

/**
 * Checks whether the server copy changed since `baseUpdatedAt` before applying an update.
 * Returns null if safe to write, or a SyncConflict descriptor if concurrent edits occurred.
 */
async function detectUpdateConflict(
  userId: string,
  item: SyncQueueItem
): Promise<SyncConflict | null> {
  if (item.op !== 'update' || !item.baseUpdatedAt) return null;
  const baseMs = Date.parse(item.baseUpdatedAt);
  if (Number.isNaN(baseMs)) return null;

  const client = requireSupabase();

  if (item.entity === 'attendance') {
    const { data } = await client
      .from('attendance')
      .select('*')
      .eq('user_id', userId)
      .eq('legacy_key', item.recordId)
      .maybeSingle();

    if (!data) return null;
    const row = data as DbAttendanceRow;
    const serverMs = Date.parse(row.updated_at);
    const localRec = item.payload as AttendanceRecord;

    const changedOnServer = !Number.isNaN(serverMs) && serverMs > baseMs + 1000;
    const meaningfulDiff =
      row.status !== localRec.status ||
      (row.reason || '') !== (localRec.reason || '') ||
      Boolean(row.deleted_at);

    if (changedOnServer && meaningfulDiff) {
      return {
        id: generateUuid(),
        queueItemId: item.id,
        userId,
        entity: item.entity,
        recordId: item.recordId,
        label: item.label || `Attendance · ${localRec.date}`,
        localPayload: localRec,
        serverPayload: mapDbAttendance(row),
        baseUpdatedAt: item.baseUpdatedAt,
        serverUpdatedAt: row.updated_at,
        localUpdatedAt: item.updatedAt,
        detectedAt: new Date().toISOString(),
      };
    }
  }

  if (item.entity === 'subject') {
    const { data } = await client
      .from('subjects')
      .select('*')
      .eq('user_id', userId)
      .eq('id', item.recordId)
      .maybeSingle();

    if (!data) return null;
    const row = data as DbSubjectRow;
    const serverMs = Date.parse(row.updated_at);
    const localSub = item.payload as Subject;
    if (!Number.isNaN(serverMs) && serverMs > baseMs + 1000) {
      return {
        id: generateUuid(),
        queueItemId: item.id,
        userId,
        entity: item.entity,
        recordId: item.recordId,
        label: item.label || `Subject · ${localSub.name}`,
        localPayload: localSub,
        serverPayload: mapDbSubject(row),
        baseUpdatedAt: item.baseUpdatedAt,
        serverUpdatedAt: row.updated_at,
        localUpdatedAt: item.updatedAt,
        detectedAt: new Date().toISOString(),
      };
    }
  }

  if (item.entity === 'timetable') {
    const { data } = await client
      .from('timetable')
      .select('*')
      .eq('user_id', userId)
      .eq('id', item.recordId)
      .maybeSingle();

    if (!data) return null;
    const row = data as DbTimetableRow;
    const serverMs = Date.parse(row.updated_at);
    if (!Number.isNaN(serverMs) && serverMs > baseMs + 1000) {
      return {
        id: generateUuid(),
        queueItemId: item.id,
        userId,
        entity: item.entity,
        recordId: item.recordId,
        label: item.label || `Timetable slot`,
        localPayload: item.payload,
        serverPayload: mapDbTimetableSlot(row),
        baseUpdatedAt: item.baseUpdatedAt,
        serverUpdatedAt: row.updated_at,
        localUpdatedAt: item.updatedAt,
        detectedAt: new Date().toISOString(),
      };
    }
  }

  return null;
}

/**
 * Execute one queued operation by delegating directly to existing Phase 3B cloud services.
 */
async function executeQueueItem(item: SyncQueueItem): Promise<CloudResult<unknown>> {
  switch (item.entity) {
    case 'subject': {
      if (item.op === 'create') return createSubject(item.payload as Subject);
      if (item.op === 'update') return updateSubject(item.payload as Subject);
      return softDeleteSubject(item.recordId);
    }
    case 'timetable': {
      if (item.op === 'create') return createTimetableSlots([item.payload as TimetableSlot]);
      if (item.op === 'update') return updateTimetableSlot(item.payload as TimetableSlot);
      return softDeleteTimetableEntry(item.recordId);
    }
    case 'extra_class': {
      if (item.op === 'create') return createExtraClass(item.payload as ExtraClass);
      return softDeleteTimetableEntry(item.recordId);
    }
    case 'attendance': {
      if (item.op === 'delete') return softDeleteAttendanceRecord(item.recordId);
      return upsertAttendanceRecord(item.payload as AttendanceRecord);
    }
    case 'holiday': {
      if (item.op === 'create') return createHoliday(item.payload as Holiday);
      return softDeleteHoliday(item.recordId);
    }
    case 'settings': {
      return updateProfileAndSettings(item.payload as Partial<UserProfile>);
    }
  }
}

/**
 * Flush all eligible queued operations for `expectedUserId`, then pull fresh cloud state.
 * Enforces single-flight execution and strict account ownership revalidation.
 */
export async function runSyncCycle(
  expectedUserId: string,
  options: { forceIgnoreBackoff?: boolean; skipPullIfFailed?: boolean } = {}
): Promise<SyncRunSummary> {
  const empty: SyncRunSummary = {
    processed: 0,
    succeeded: 0,
    failed: 0,
    conflicts: 0,
    skippedOffline: false,
    authMismatch: false,
    lastError: null,
    lastSyncedAt: null,
    nextRetryAt: null,
  };

  if (isNavigatorOffline()) {
    return { ...empty, skippedOffline: true };
  }

  if (inFlightUserId) {
    return empty;
  }

  inFlightUserId = expectedUserId;

  try {
    // Revalidate active Supabase session BEFORE touching any queued records.
    let activeUserId: string;
    try {
      activeUserId = await getAuthenticatedUserId();
    } catch {
      return { ...empty, authMismatch: true, lastError: 'Please sign in again to resume syncing.' };
    }

    if (activeUserId !== expectedUserId) {
      return {
        ...empty,
        authMismatch: true,
        lastError: 'Active account changed — paused synchronization to keep queues isolated.',
      };
    }

    const queue = await getQueueForUser(expectedUserId);
    const nowMs = Date.now();
    let processed = 0;
    let succeeded = 0;
    let failed = 0;
    let conflicts = 0;
    let lastError: string | null = null;
    let earliestRetryAt: number | null = null;

    for (const item of queue) {
      if (item.status === 'conflict') {
        conflicts++;
        continue;
      }

      if (
        !options.forceIgnoreBackoff &&
        item.status === 'failed' &&
        item.nextRetryAt &&
        item.nextRetryAt > nowMs
      ) {
        failed++;
        earliestRetryAt =
          earliestRetryAt === null ? item.nextRetryAt : Math.min(earliestRetryAt, item.nextRetryAt);
        continue;
      }

      processed++;
      await updateQueueItem({ ...item, status: 'syncing' });

      // Detect concurrent multi-device edits before applying updates.
      const conflict = await detectUpdateConflict(expectedUserId, item);
      if (conflict) {
        await saveConflict(conflict);
        await updateQueueItem({
          ...item,
          status: 'conflict',
          lastError: 'Modified on another device before syncing.',
        });
        conflicts++;
        continue;
      }

      const res = await executeQueueItem(item);
      if (!res.error) {
        // Remove ONLY after Supabase confirms success.
        await removeQueueItem(item.id);
        succeeded++;
        continue;
      }

      const nextRetries = item.retries + 1;
      const delayMs = computeBackoffDelayMs(nextRetries);
      const nextRetryAt = Date.now() + delayMs;
      await updateQueueItem({
        ...item,
        status: 'failed',
        retries: nextRetries,
        nextRetryAt,
        lastError: res.error,
      });

      failed++;
      lastError = res.error;
      earliestRetryAt =
        earliestRetryAt === null ? nextRetryAt : Math.min(earliestRetryAt, nextRetryAt);

      if (res.isNetworkError) {
        return {
          processed,
          succeeded,
          failed,
          conflicts,
          skippedOffline: true,
          authMismatch: false,
          lastError: res.error,
          lastSyncedAt: null,
          nextRetryAt: earliestRetryAt,
        };
      }
      if (res.isAuthError) {
        return {
          processed,
          succeeded,
          failed,
          conflicts,
          skippedOffline: false,
          authMismatch: true,
          lastError: res.error,
          lastSyncedAt: null,
          nextRetryAt: null,
        };
      }
    }

    // Pull verified cloud snapshot when no conflicts/failures block the user's queue.
    const existingConflicts = await getConflictsForUser(expectedUserId);
    const totalConflicts = existingConflicts.length;

    if (options.skipPullIfFailed && failed > 0) {
      return {
        processed,
        succeeded,
        failed,
        conflicts: totalConflicts,
        skippedOffline: false,
        authMismatch: false,
        lastError,
        lastSyncedAt: null,
        nextRetryAt: earliestRetryAt,
      };
    }

    const pullRes = await fetchAllCloudData();
    if (pullRes.error || !pullRes.data) {
      return {
        processed,
        succeeded,
        failed,
        conflicts: totalConflicts,
        skippedOffline: Boolean(pullRes.isNetworkError),
        authMismatch: Boolean(pullRes.isAuthError),
        lastError: pullRes.error ?? lastError,
        lastSyncedAt: null,
        nextRetryAt: earliestRetryAt,
      };
    }

    const syncedAt = new Date().toISOString();
    // Only overwrite snapshot if there are zero pending/failed/conflict local items awaiting push.
    if (failed === 0 && totalConflicts === 0) {
      await saveOfflineSnapshot(expectedUserId, pullRes.data, syncedAt);
    }

    return {
      processed,
      succeeded,
      failed,
      conflicts: totalConflicts,
      skippedOffline: false,
      authMismatch: false,
      lastError,
      lastSyncedAt: failed === 0 && totalConflicts === 0 ? syncedAt : null,
      nextRetryAt: earliestRetryAt,
      pulledData: failed === 0 && totalConflicts === 0 ? pullRes.data : undefined,
    };
  } finally {
    inFlightUserId = null;
  }
}

/**
 * Resolve a detected conflict explicitly by user choice:
 * - 'local': force-applies user's queued local payload to Supabase and clears conflict.
 * - 'server': discards the conflicting queued item and keeps the server version.
 */
export async function resolveSyncConflict(
  expectedUserId: string,
  conflict: SyncConflict,
  choice: 'local' | 'server'
): Promise<CloudResult> {
  if (conflict.userId !== expectedUserId) {
    return { error: 'Conflict does not belong to the active user.' };
  }

  if (choice === 'server') {
    await removeQueueItem(conflict.queueItemId);
    await removeConflict(conflict.id);
    return { error: null };
  }

  const queue = await getQueueForUser(expectedUserId);
  const item = queue.find((q) => q.id === conflict.queueItemId);
  if (!item) {
    await removeConflict(conflict.id);
    return { error: null };
  }

  const res = await executeQueueItem(item);
  if (res.error) {
    return {
      error: res.error,
      isAuthError: res.isAuthError,
      isNetworkError: res.isNetworkError,
    };
  }

  await removeQueueItem(item.id);
  await removeConflict(conflict.id);
  return { error: null };
}
