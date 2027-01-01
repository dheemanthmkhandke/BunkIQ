import type { AppData } from '../types';

/**
 * Dedicated IndexedDB database for Phase 3C offline cache, persistent sync queue,
 * and conflict records.
 *
 * CRITICAL: Completely separate from `bunkiq_attachments_db` (which holds the user's
 * `timetable_reference` file) and `localStorage['bunkiq_data_v1']`.
 */
export const OFFLINE_DB_NAME = 'bunkiq_offline_sync_db';
export const OFFLINE_DB_VERSION = 1;

export const STORE_SNAPSHOTS = 'snapshots';
export const STORE_QUEUE = 'sync_queue';
export const STORE_CONFLICTS = 'conflicts';

export type SyncEntity =
  | 'subject'
  | 'timetable'
  | 'extra_class'
  | 'attendance'
  | 'holiday'
  | 'settings';

export type SyncOp = 'create' | 'update' | 'delete';

export type SyncItemStatus = 'pending' | 'syncing' | 'failed' | 'conflict';

export interface OfflineSnapshot {
  userId: string;
  data: AppData;
  cachedAt: string;
  lastSyncedAt: string | null;
}

export interface SyncQueueItem {
  id: string;
  userId: string;
  entity: SyncEntity;
  op: SyncOp;
  recordId: string;
  payload: unknown;
  label?: string;
  baseUpdatedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  status: SyncItemStatus;
  retries: number;
  nextRetryAt: number | null;
  lastError: string | null;
}

export interface SyncConflict {
  id: string;
  queueItemId: string;
  userId: string;
  entity: SyncEntity;
  recordId: string;
  label: string;
  localPayload: unknown;
  serverPayload: unknown;
  baseUpdatedAt: string | null;
  serverUpdatedAt: string | null;
  localUpdatedAt: string;
  detectedAt: string;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

export function openOfflineDB(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(OFFLINE_DB_NAME, OFFLINE_DB_VERSION);

      req.onupgradeneeded = () => {
        const db = req.result;

        if (!db.objectStoreNames.contains(STORE_SNAPSHOTS)) {
          db.createObjectStore(STORE_SNAPSHOTS, { keyPath: 'userId' });
        }

        if (!db.objectStoreNames.contains(STORE_QUEUE)) {
          const queueStore = db.createObjectStore(STORE_QUEUE, { keyPath: 'id' });
          queueStore.createIndex('by_user', 'userId', { unique: false });
          queueStore.createIndex('by_user_status', ['userId', 'status'], { unique: false });
          queueStore.createIndex('by_user_entity', ['userId', 'entity', 'recordId'], {
            unique: false,
          });
        }

        if (!db.objectStoreNames.contains(STORE_CONFLICTS)) {
          const conflictStore = db.createObjectStore(STORE_CONFLICTS, { keyPath: 'id' });
          conflictStore.createIndex('by_user', 'userId', { unique: false });
        }
      };

      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        dbPromise = null;
        resolve(null);
      };
      req.onblocked = () => {
        resolve(null);
      };
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });

  return dbPromise;
}

export async function idbGet<T>(storeName: string, key: IDBValidKey): Promise<T | null> {
  const db = await openOfflineDB();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function idbPut<T>(storeName: string, value: T): Promise<boolean> {
  const db = await openOfflineDB();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(value);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function idbDelete(storeName: string, key: IDBValidKey): Promise<boolean> {
  const db = await openOfflineDB();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function idbGetAllByIndex<T>(
  storeName: string,
  indexName: string,
  key: IDBValidKey
): Promise<T[]> {
  const db = await openOfflineDB();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).index(indexName).getAll(key);
      req.onsuccess = () => resolve((req.result as T[]) ?? []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

// ============================================================================
// Snapshot Helpers (per-user cached copy of cloud AppData)
// ============================================================================

export async function loadOfflineSnapshot(userId: string): Promise<OfflineSnapshot | null> {
  return idbGet<OfflineSnapshot>(STORE_SNAPSHOTS, userId);
}

export async function saveOfflineSnapshot(
  userId: string,
  data: AppData,
  lastSyncedAt: string | null
): Promise<boolean> {
  const snapshot: OfflineSnapshot = {
    userId,
    data,
    cachedAt: new Date().toISOString(),
    lastSyncedAt,
  };
  return idbPut(STORE_SNAPSHOTS, snapshot);
}
