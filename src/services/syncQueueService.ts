import {
  STORE_CONFLICTS,
  STORE_QUEUE,
  type SyncConflict,
  type SyncEntity,
  type SyncOp,
  type SyncQueueItem,
  idbDelete,
  idbGetAllByIndex,
  idbPut,
} from '../lib/offlineDB';
import { generateUuid } from './cloudDataService';

export interface EnqueueParams {
  userId: string;
  entity: SyncEntity;
  op: SyncOp;
  recordId: string;
  payload: unknown;
  label?: string;
  baseUpdatedAt?: string | null;
}

export const MAX_BACKOFF_MS = 30_000;
export const BASE_BACKOFF_MS = 1_000;

export function computeBackoffDelayMs(retries: number): number {
  const exp = Math.min(Math.max(retries, 0), 5);
  return Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * Math.pow(2, exp));
}

/**
 * Pure coalescing decision so duplicate offline edits don't pile up in the queue
 * and create+delete before syncing cancels cleanly without hitting Supabase.
 */
export function coalesceQueueOperation(
  existing: SyncQueueItem[],
  incoming: EnqueueParams,
  nowIso = new Date().toISOString()
): { action: 'insert' | 'update' | 'remove'; item?: SyncQueueItem; removeId?: string } {
  const match = existing.find(
    (item) =>
      item.userId === incoming.userId &&
      item.entity === incoming.entity &&
      item.recordId === incoming.recordId &&
      (item.status === 'pending' || item.status === 'failed')
  );

  if (!match) {
    return {
      action: 'insert',
      item: {
        id: generateUuid(),
        userId: incoming.userId,
        entity: incoming.entity,
        op: incoming.op,
        recordId: incoming.recordId,
        payload: incoming.payload,
        label: incoming.label,
        baseUpdatedAt: incoming.baseUpdatedAt ?? null,
        createdAt: nowIso,
        updatedAt: nowIso,
        status: 'pending',
        retries: 0,
        nextRetryAt: null,
        lastError: null,
      },
    };
  }

  // Created offline and deleted before ever reaching Supabase -> cancel both.
  if (match.op === 'create' && incoming.op === 'delete') {
    return { action: 'remove', removeId: match.id };
  }

  // Settings patches merge additively into one pending update.
  if (incoming.entity === 'settings') {
    const mergedPayload = {
      ...((match.payload as Record<string, unknown>) || {}),
      ...((incoming.payload as Record<string, unknown>) || {}),
    };
    return {
      action: 'update',
      item: {
        ...match,
        payload: mergedPayload,
        updatedAt: nowIso,
        status: 'pending',
        retries: 0,
        nextRetryAt: null,
        lastError: null,
      },
    };
  }

  // Keep original op='create' when updating a newly created offline record.
  const nextOp: SyncOp =
    match.op === 'create' && incoming.op === 'update' ? 'create' : incoming.op;

  return {
    action: 'update',
    item: {
      ...match,
      op: nextOp,
      payload: incoming.payload,
      label: incoming.label ?? match.label,
      // Preserve earliest baseUpdatedAt so conflict detection catches concurrent server edits.
      baseUpdatedAt: match.baseUpdatedAt ?? incoming.baseUpdatedAt ?? null,
      updatedAt: nowIso,
      status: 'pending',
      retries: 0,
      nextRetryAt: null,
      lastError: null,
    },
  };
}

export async function getQueueForUser(userId: string): Promise<SyncQueueItem[]> {
  const items = await idbGetAllByIndex<SyncQueueItem>(STORE_QUEUE, 'by_user', userId);
  return items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function enqueueOperation(params: EnqueueParams): Promise<SyncQueueItem | null> {
  const existing = await getQueueForUser(params.userId);
  const decision = coalesceQueueOperation(existing, params);

  if (decision.action === 'remove' && decision.removeId) {
    await idbDelete(STORE_QUEUE, decision.removeId);
    return null;
  }

  if (decision.item) {
    await idbPut(STORE_QUEUE, decision.item);
    return decision.item;
  }

  return null;
}

export async function updateQueueItem(item: SyncQueueItem): Promise<boolean> {
  return idbPut(STORE_QUEUE, item);
}

export async function removeQueueItem(id: string): Promise<boolean> {
  return idbDelete(STORE_QUEUE, id);
}

export async function resetFailedItemsForRetry(userId: string): Promise<number> {
  const items = await getQueueForUser(userId);
  let count = 0;
  for (const item of items) {
    if (item.status === 'failed' || item.status === 'syncing') {
      await idbPut(STORE_QUEUE, {
        ...item,
        status: 'pending',
        nextRetryAt: null,
        lastError: null,
      });
      count++;
    }
  }
  return count;
}

export async function getConflictsForUser(userId: string): Promise<SyncConflict[]> {
  const list = await idbGetAllByIndex<SyncConflict>(STORE_CONFLICTS, 'by_user', userId);
  return list.sort((a, b) => b.detectedAt.localeCompare(a.detectedAt));
}

export async function saveConflict(conflict: SyncConflict): Promise<boolean> {
  return idbPut(STORE_CONFLICTS, conflict);
}

export async function removeConflict(conflictId: string): Promise<boolean> {
  return idbDelete(STORE_CONFLICTS, conflictId);
}

/**
 * Deletes all pending/failed/conflict queue items and conflict records owned ONLY by `userId`.
 */
export async function clearQueueAndConflictsForUser(userId: string): Promise<void> {
  const [queue, conflicts] = await Promise.all([
    getQueueForUser(userId),
    getConflictsForUser(userId),
  ]);
  await Promise.all([
    ...queue.map((item) => idbDelete(STORE_QUEUE, item.id)),
    ...conflicts.map((conflict) => idbDelete(STORE_CONFLICTS, conflict.id)),
  ]);
}
