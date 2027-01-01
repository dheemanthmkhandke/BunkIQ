# BunkIQ — Phase 3C: Offline-First Database, Persistent Sync Queue & Conflict Resolution

## 1. Architecture Overview

Phase 3C turns BunkIQ's cloud mode (Supabase project `jnuyfhqhagfoxobkioor`) into an **offline-first** application without modifying the deployed database schema or touching legacy local storage.

```text
UI Action (mark attendance, edit subject/timetable/holiday/settings)
  │
  ├─► 1. Optimistic local state update (useCloudData)
  ├─► 2. Persist per-user snapshot immediately → IndexedDB (bunkiq_offline_sync_db / snapshots)
  └─► 3. Coalesce & enqueue operation       → IndexedDB (bunkiq_offline_sync_db / sync_queue)
                                                    │
                                    (online / startup / visibility / manual / backoff)
                                                    ▼
                                          syncEngine.runSyncCycle()
                                            ├─ Revalidate auth.getUser().id === expectedUserId
                                            ├─ Detect multi-device conflicts (updated_at > baseUpdatedAt + 1000ms)
                                            ├─ Delegate writes to Phase 3B cloud services
                                            ├─ Remove queue item ONLY after Supabase confirms success
                                            ├─ Record failure + exponential backoff on error
                                            └─ Pull fresh snapshot ONLY when failed === 0 && conflicts === 0
```

### Legacy Data Preservation

- **`localStorage['bunkiq_data_v1']`** — untouched (only referenced in `src/utils/storage.ts`).
- **IndexedDB `bunkiq_attachments_db`** (`files` store, key `timetable_reference`) — untouched.
- **No historical local-to-cloud migration** and **no cloud attachment upload** were introduced in Phase 3C.

---

## 2. Files Created & Modified

### Created
- `src/lib/offlineDB.ts` — Dedicated IndexedDB wrapper for `bunkiq_offline_sync_db` (v1) with `snapshots`, `sync_queue`, and `conflicts` stores.
- `src/services/syncQueueService.ts` — Exponential backoff helper (`computeBackoffDelayMs`), pure operation coalescing (`coalesceQueueOperation`), and per-user CRUD helpers for `sync_queue` and `conflicts`.
- `src/services/syncEngine.ts` — Single-flight sync engine (`runSyncCycle`), concurrent edit detection (`detectUpdateConflict`), delegation to Phase 3B cloud services, and explicit conflict resolution (`resolveSyncConflict`).
- `src/hooks/useSync.ts` — React hook managing `SyncUIStatus`, `online`/`offline` and `visibilitychange` triggers, backoff retry timer, in-flight re-sync request chaining (`resyncRequestedRef`), and account-switch state isolation.
- `src/components/ui/SyncStatusIndicator.tsx` — Multi-state glass status pill (`sidebar` and `mobile` variants) and portal detail `<Modal>` with pending/failed/conflict counts, last sync time, error display, `Sync Now` / `Retry Failed` controls, and conflict resolution cards (`Keep Mine` / `Use Server`).
- `docs/PHASE_3C_OFFLINE_SYNC.md` — This document.

### Modified
- `src/hooks/useCloudData.ts` — Reworked to be offline-first: hydrates from `snapshots` immediately (guarded by `hasPulledFreshRef` against races), commits optimistic updates with stable `crypto.randomUUID()` IDs to React state + IndexedDB snapshot, and enqueues operations into `sync_queue`.
- `src/components/Layout.tsx` — Integrated `<SyncStatusIndicator variant="sidebar" />` and `<SyncStatusIndicator variant="mobile" />`.
- `src/App.tsx` — Passed `syncIndicator` props to `<Layout>` and narrowed error banner display to `isCloudMode && cloud.error && cloud.status === 'failed'`.

---

## 3. IndexedDB Structure (`bunkiq_offline_sync_db`, v1)

| Object Store | Key Path | Indexes | Purpose |
|---|---|---|---|
| `snapshots` | `userId` | — | Per-user cached `AppData` snapshot plus `cachedAt` and `lastSyncedAt`. |
| `sync_queue` | `id` (UUID) | `by_user`, `by_user_status`, `by_user_entity` | Persistent FIFO queue of pending/syncing/failed/conflict mutations. |
| `conflicts` | `id` (UUID) | `by_user` | Detected multi-device edit conflicts awaiting explicit user resolution. |

### `SyncQueueItem` Schema
- `id`: UUID string (unique operation ID)
- `userId`: authenticated Supabase user UUID (queue isolation)
- `entity`: `'subject' | 'timetable' | 'extra_class' | 'attendance' | 'holiday' | 'settings'`
- `op`: `'create' | 'update' | 'delete'`
- `recordId`: UUID for entities, `legacy_key` (`date__slotId`) for attendance, `'profile_settings'` for settings
- `payload`: record payload or `null` for deletes
- `label`: optional human-readable description shown in conflict cards
- `baseUpdatedAt`: ISO timestamp captured before local edit (used for conflict detection)
- `createdAt` / `updatedAt`: ISO timestamps
- `status`: `'pending' | 'syncing' | 'failed' | 'conflict'`
- `retries`: failure count
- `nextRetryAt`: epoch ms timestamp for exponential backoff (or `null`)
- `lastError`: human-readable error message (or `null`)

### `SyncConflict` Schema
- `id`, `queueItemId`, `userId`, `entity`, `recordId`, `label`
- `localPayload`, `serverPayload`
- `baseUpdatedAt`, `serverUpdatedAt`, `localUpdatedAt`, `detectedAt`

---

## 4. Queue Coalescing & Duplicate Prevention

`coalesceQueueOperation()` only matches existing items with the **same `userId`, `entity`, and `recordId`** whose status is `'pending'` or `'failed'`:

1. **Create + Update (offline)** → keeps `op: 'create'` with latest payload and preserves existing `label`.
2. **Create + Delete (before sync)** → removes the queued `'create'` item so nothing hits Supabase.
3. **Update + Update** → merges into latest payload, preserves **earliest `baseUpdatedAt`** so server-side conflict detection stays accurate, and resets `status: 'pending'`, `retries: 0`, `nextRetryAt: null`, `lastError: null`.
4. **Settings + Settings** → merges patch objects additively into one pending update.
5. **Different `userId`** → never coalesces (inserts a separate isolated record).
6. **`'conflict'` or `'syncing'` items** → never overwritten; new edits queue behind them cleanly.

Idempotency is reinforced by client-generated UUIDs (`crypto.randomUUID()`) for new entities and `legacy_key` lookup in `attendanceCloudService.ts`.

---

## 5. Synchronization Workflow & Retry Mechanism

- **Triggers (no Background Sync API dependency):**
  - App startup / sign-in
  - Browser `online` event (`forceIgnoreBackoff: true`)
  - Tab foreground `visibilitychange`
  - Immediately after enqueue (when online)
  - Manual `Sync Now` / `Retry Failed` buttons in the Sync Status modal
  - Automatic backoff timer (`setTimeout`)
- **Single-flight + Chaining:**
  - `runSyncCycle` prevents concurrent cycles via `inFlightUserId`.
  - `useSync` sets `resyncRequestedRef` if an enqueue arrives mid-cycle so the queued follow-up flushes automatically once the active cycle completes.
- **Crash / Reload Recovery:**
  - Items left in `status: 'syncing'` after a refresh or crash are automatically picked up and retried on the next cycle.
- **Exponential Backoff:**
  - `computeBackoffDelayMs(retries) = min(30_000, 1_000 * 2^min(max(retries, 0), 5))`
  - Sequence: `1s → 2s → 4s → 8s → 16s → 30s` (capped at `30s`).
  - Failed items are **never** silently discarded.

---

## 6. Conflict Detection & Resolution

Before applying any queued `op: 'update'` with a valid `baseUpdatedAt` on `attendance`, `subject`, or `timetable`, `detectUpdateConflict()` fetches the live server row:

- Flags a conflict when `server.updated_at > baseUpdatedAt + 1000ms` (for `attendance`, also requires a meaningful diff in `status`, `reason`, or `deleted_at`).
- Persists the `SyncConflict` in `conflicts`, marks the queue item `status: 'conflict'`, and pauses overwriting the cached snapshot until resolved.
- User resolves explicitly in the **Cloud Sync Status** modal:
  - **Keep Mine** (`choice: 'local'`): applies the queued local payload to Supabase via Phase 3B service, removes queue item and conflict record, and refreshes snapshot.
  - **Use Server** (`choice: 'server'`): discards the queued local item and conflict record, then pulls the authoritative server state.

---

## 7. Account Isolation & Security

- Every snapshot, queue item, and conflict row is scoped by `userId`.
- Before flushing, `runSyncCycle()` calls `getAuthenticatedUserId()` (`auth.getUser()`) and **aborts immediately** if the active Supabase user does not match `expectedUserId`.
- `resolveSyncConflict()` rejects any conflict whose `userId !== expectedUserId`.
- Signing out clears **only** in-memory React state and pauses sync; queued records remain safely stored under that user's ID in IndexedDB and are never uploaded by a different account.
- Supabase Row Level Security (RLS) remains enabled on all 6 tables (`profiles`, `user_settings`, `subjects`, `timetable`, `attendance`, `holidays`).

---

## 8. Bugs Caught & Fixed During Verification

1. **`src/services/syncEngine.ts:442`** — TypeScript error `TS2322` returning `CloudResult<unknown>` from `resolveSyncConflict` (`CloudResult<void>`). Fixed by returning `{ error, isAuthError, isNetworkError }`.
2. **`src/hooks/useSync.ts`** — Concurrent enqueues arriving while a sync cycle was in flight were dropped until the next event. Added `resyncRequestedRef` to trigger one follow-up flush automatically, plus `activeUserRef` guards inside `refreshCounts` and `syncNow` to prevent cross-account UI flashes.
3. **`src/hooks/useCloudData.ts`** — Added `hasPulledFreshRef` so a slower IndexedDB `loadOfflineSnapshot` read cannot overwrite fresher cloud data pulled by `onPulledData`; updated `importTimetable` to trigger sync when `replace` clears slots even with zero new slots.

---

## 9. Verification Results

### Automated Checks (Executed)
- **TypeScript (`npx tsc --noEmit`)**: **Passed** (`TSC_OK`, 0 errors).
- **Production Build (`npm run build` / `tsc -b && vite build`)**: **Passed** (`2,324` modules transformed, built in `11.86s`, `dist/` generated).
- **Unit Tests (`run_sync_tests.cjs` via `esbuild` + `node`)**: **Passed** (`SYNC_QUEUE_UNIT_CHECKS_PASSED (9/9 groups)`):
  - `computeBackoffDelayMs` (`-1`, `0`, `1`, `2`, `3`, `4`, `5`, `10` retries)
  - Insert new create
  - Create + update coalescing (stays `op: 'create'`, preserves label)
  - Create + delete cancellation (`action: 'remove'`)
  - Update + update preserves earliest `baseUpdatedAt` and resets retry/error state
  - Settings patch additive merge
  - Cross-user isolation (never coalesces across different `userId`s)
  - Conflict item preservation
  - Actively syncing item preservation
- **Git & Secret Safety Checks**:
  - `.env.local` ignored (`.gitignore:27:*.local`)
  - `BunkIQ_BACKUP/` ignored (`.gitignore:31:BunkIQ_BACKUP/`)
  - Secret scan across `src/`: **0 secrets found** (only defensive checks in `src/lib/supabase.ts:26-27`).
- **Legacy Storage Audit**:
  - `bunkiq_data_v1` and `bunkiq_attachments_db` appear only in `src/utils/storage.ts` (code comments elsewhere).
  - `bunkiq_offline_sync_db` is strictly isolated in `src/lib/offlineDB.ts`.
- **Supabase Live DB Verification (`list_tables` on `jnuyfhqhagfoxobkioor`)**:
  - `public.profiles` (`rls_enabled: true`, 1 row)
  - `public.user_settings` (`rls_enabled: true`, 1 row)
  - `public.subjects` (`rls_enabled: true`, 6 rows)
  - `public.timetable` (`rls_enabled: true`, 16 rows)
  - `public.attendance` (`rls_enabled: true`, 3 rows)
  - `public.holidays` (`rls_enabled: true`, 0 rows)

### Manual / Browser Tests (Not Automated — Chrome DevTools Remote Debugging Unavailable)
Interactive browser QA could not be executed in this environment because Chrome remote debugging (`DevToolsActivePort`) is disabled. The following end-to-end checks remain for manual verification in a browser:
1. Load data online, verify pill shows `Online · Synced`.
2. Switch browser DevTools Network to **Offline**.
3. Mark attendance, edit a reason, and create a subject/extra class/holiday offline.
4. Refresh and restart the browser while offline; verify data and pending count persist in `bunkiq_offline_sync_db`.
5. Restore network; verify automatic sync clears pending count and updates Supabase without duplicates.
6. Verify simulated failure + `Retry Failed` button and exponential backoff.
7. Edit the same attendance record on two devices/tabs while one is offline; reconnect and verify the Conflict card (`Keep Mine` / `Use Server`).
8. Logout with pending operations; confirm queue pauses, sign in as a second account to confirm isolation, then sign back in and confirm original queue flushes.
9. Confirm `bunkiq_attachments_db` (`timetable_reference`) and `localStorage['bunkiq_data_v1']` remain intact in DevTools → Application.

---

## 10. Known Limitations & Phase Boundary

- Conflict detection applies to `op: 'update'` on `attendance`, `subject`, and `timetable` (not `settings` additive merges or `create`/`delete` ops).
- `updateSubjectItem` and `updateSlot` use `sync.lastSyncedAt` as `baseUpdatedAt` because `Subject` and `TimetableSlot` TypeScript models do not carry a per-row `updatedAt` field.
- Debounced profile (`400ms`) and reason-only (`450ms`) timers may be dropped if the browser tab is forcibly closed within that half-second window before enqueue completes.
- Offline app shell loading relies on the existing Service Worker (`public/sw.js`); no changes were made to caching or Background Sync API.
- **Phase Boundary Respected:** No historical local-to-cloud migration, no cloud attachment uploads, no Supabase Storage integration, no Vercel deployment, no Capacitor packaging, and no database schema migrations were executed.
