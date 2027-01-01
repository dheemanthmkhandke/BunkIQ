import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AppData } from '../types';
import type { SyncConflict } from '../lib/offlineDB';
import {
  clearQueueAndConflictsForUser,
  enqueueOperation,
  getConflictsForUser,
  getQueueForUser,
  resetFailedItemsForRetry,
  type EnqueueParams,
} from '../services/syncQueueService';
import { resolveSyncConflict, runSyncCycle } from '../services/syncEngine';

export type SyncUIStatus =
  | 'idle'
  | 'loading'
  | 'synced'
  | 'offline'
  | 'pending'
  | 'syncing'
  | 'failed'
  | 'conflict';

export interface SyncStatusSnapshot {
  status: SyncUIStatus;
  isOnline: boolean;
  isSyncing: boolean;
  pendingCount: number;
  failedCount: number;
  conflictCount: number;
  conflicts: SyncConflict[];
  lastSyncedAt: string | null;
  lastError: string | null;
}

export interface UseSyncOptions {
  userId: string | null;
  enabled: boolean;
  onPulledData: (data: AppData, syncedAt: string) => void;
}

export function useSync({ userId, enabled, onPulledData }: UseSyncOptions) {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' && navigator.onLine === false ? false : true
  );
  const [isSyncing, setIsSyncing] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [failedCount, setFailedCount] = useState(0);
  const [conflicts, setConflicts] = useState<SyncConflict[]>([]);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);

  const backoffTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlightRef = useRef(false);
  const resyncRequestedRef = useRef(false);
  const activeUserRef = useRef<string | null>(userId);
  activeUserRef.current = userId;
  const onPulledRef = useRef(onPulledData);
  onPulledRef.current = onPulledData;

  const clearBackoffTimer = () => {
    if (backoffTimerRef.current) {
      clearTimeout(backoffTimerRef.current);
      backoffTimerRef.current = null;
    }
  };

  const refreshCounts = useCallback(async (uid: string) => {
    const [queue, conflictList] = await Promise.all([
      getQueueForUser(uid),
      getConflictsForUser(uid),
    ]);
    if (activeUserRef.current !== uid) {
      return { queue: [], conflictList: [] };
    }
    setPendingCount(queue.filter((i) => i.status === 'pending' || i.status === 'syncing').length);
    setFailedCount(queue.filter((i) => i.status === 'failed').length);
    setConflicts(conflictList);
    const firstFailed = queue.find((i) => i.status === 'failed' && i.lastError);
    if (firstFailed?.lastError) setLastError(firstFailed.lastError);
    return { queue, conflictList };
  }, []);

  const syncNow = useCallback(
    async (opts?: { forceIgnoreBackoff?: boolean }) => {
      if (!enabled || !userId) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setIsOnline(false);
        return;
      }

      if (inFlightRef.current) {
        resyncRequestedRef.current = true;
        return;
      }

      clearBackoffTimer();
      inFlightRef.current = true;
      resyncRequestedRef.current = false;
      setIsSyncing(true);

      let summary;
      try {
        summary = await runSyncCycle(userId, {
          forceIgnoreBackoff: opts?.forceIgnoreBackoff,
          skipPullIfFailed: false,
        });
      } finally {
        inFlightRef.current = false;
        setIsSyncing(false);
      }

      if (activeUserRef.current !== userId) return;

      if (summary.skippedOffline) {
        setIsOnline(false);
      } else {
        setIsOnline(true);
      }

      if (summary.lastError) {
        setLastError(summary.lastError);
      } else if (summary.failed === 0 && summary.conflicts === 0 && !summary.skippedOffline) {
        setLastError(null);
      }

      if (summary.lastSyncedAt) {
        setLastSyncedAt(summary.lastSyncedAt);
      }

      if (summary.pulledData && summary.lastSyncedAt) {
        onPulledRef.current(summary.pulledData, summary.lastSyncedAt);
      }

      await refreshCounts(userId);

      if (resyncRequestedRef.current && !summary.skippedOffline && !summary.authMismatch) {
        resyncRequestedRef.current = false;
        void syncNow();
        return;
      }

      // Schedule exponential backoff retry if failed operations remain & online
      if (summary.nextRetryAt && !summary.skippedOffline && !summary.authMismatch) {
        const waitMs = Math.max(1000, summary.nextRetryAt - Date.now());
        backoffTimerRef.current = setTimeout(() => {
          void syncNow();
        }, waitMs);
      }
    },
    [enabled, userId, refreshCounts]
  );

  const retryFailed = useCallback(async () => {
    if (!enabled || !userId) return;
    await resetFailedItemsForRetry(userId);
    setLastError(null);
    await refreshCounts(userId);
    await syncNow({ forceIgnoreBackoff: true });
  }, [enabled, userId, refreshCounts, syncNow]);

  const enqueue = useCallback(
    async (params: Omit<EnqueueParams, 'userId'>, triggerSync = true) => {
      if (!enabled || !userId) return;
      await enqueueOperation({ ...params, userId });
      await refreshCounts(userId);
      if (triggerSync && typeof navigator !== 'undefined' && navigator.onLine !== false) {
        void syncNow();
      }
    },
    [enabled, userId, refreshCounts, syncNow]
  );

  const resolveConflictChoice = useCallback(
    async (conflict: SyncConflict, choice: 'local' | 'server') => {
      if (!enabled || !userId) return { error: 'Not signed in.' };
      setIsSyncing(true);
      const res = await resolveSyncConflict(userId, conflict, choice);
      setIsSyncing(false);
      if (res.error) {
        setLastError(res.error);
        return res;
      }
      await refreshCounts(userId);
      await syncNow();
      return { error: null };
    },
    [enabled, userId, refreshCounts, syncNow]
  );

  // Reset UI counters safely on sign-out / account switch (NEVER deletes another user's IndexedDB queue!)
  useEffect(() => {
    clearBackoffTimer();
    resyncRequestedRef.current = false;
    if (!enabled || !userId) {
      setIsSyncing(false);
      setPendingCount(0);
      setFailedCount(0);
      setConflicts([]);
      setLastSyncedAt(null);
      setLastError(null);
      return;
    }

    void refreshCounts(userId).then(() => {
      if (typeof navigator === 'undefined' || navigator.onLine !== false) {
        void syncNow();
      }
    });

    return () => clearBackoffTimer();
  }, [enabled, userId, refreshCounts, syncNow]);

  // Network & tab foreground automatic sync listeners (works with or without Background Sync API)
  useEffect(() => {
    if (!enabled || !userId) return;

    const handleOnline = () => {
      setIsOnline(true);
      void syncNow({ forceIgnoreBackoff: true });
    };
    const handleOffline = () => {
      clearBackoffTimer();
      setIsOnline(false);
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && navigator.onLine !== false) {
        void syncNow();
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [enabled, userId, syncNow]);

  const status: SyncUIStatus = useMemo(() => {
    if (!enabled || !userId) return 'idle';
    if (isSyncing) return 'syncing';
    if (conflicts.length > 0) return 'conflict';
    if (!isOnline) return 'offline';
    if (failedCount > 0) return 'failed';
    if (pendingCount > 0) return 'pending';
    return 'synced';
  }, [enabled, userId, isSyncing, conflicts.length, isOnline, failedCount, pendingCount]);

  const clearUserQueueState = useCallback(async () => {
    clearBackoffTimer();
    resyncRequestedRef.current = false;
    if (userId) {
      await clearQueueAndConflictsForUser(userId);
    }
    setPendingCount(0);
    setFailedCount(0);
    setConflicts([]);
    setLastError(null);
  }, [userId]);

  return {
    status,
    isOnline,
    isSyncing,
    pendingCount,
    failedCount,
    conflictCount: conflicts.length,
    conflicts,
    lastSyncedAt,
    setLastSyncedAt,
    lastError,
    setLastError,
    clearError: () => setLastError(null),
    enqueue,
    syncNow,
    retryFailed,
    resolveConflictChoice,
    clearUserQueueState,
    refreshCounts: () => (userId ? refreshCounts(userId) : Promise.resolve()),
  };
}
