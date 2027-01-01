# BunkIQ — Phase 3B Cloud Database Integration

> **Phase Scope:** Direct Supabase PostgreSQL integration for all 6 deployed tables (`profiles`, `user_settings`, `subjects`, `timetable`, `attendance`, `holidays`), confirmed-write state updates, subtle cloud status indicator, and strict preservation of existing local data (`bunkiq_data_v1`, `bunkiq_attachments_db`).  
> **Out of Scope (Phase 3C+):** Automatic local-to-cloud migration, offline mutation queue, complex conflict resolution, background sync, Realtime subscriptions, cloud attachment uploads, Vercel deployment, and Capacitor packaging.

---

## 1. Architecture

```mermaid
flowchart LR
  UI["Existing BunkIQ Views (Unchanged)"] --> App["src/App.tsx (Mode Switch)"]
  App -->|"Signed in (isCloudMode)"| Hook["useCloudData()"]
  App -->|"Unconfigured (local-only)"| Local["localStorage (bunkiq_data_v1)"]
  Hook --> S1["cloudDataService.ts"]
  Hook --> S2["subjectCloudService.ts"]
  Hook --> S3["timetableCloudService.ts"]
  Hook --> S4["attendanceCloudService.ts"]
  Hook --> S5["settingsCloudService.ts"]
  S1 & S2 & S3 & S4 & S5 --> Supa["Supabase Postgres (RLS Protected)"]
```

- **Strict Data Separation:**
  - When signed in via Supabase Auth (`isCloudMode = true`), `App.tsx` reads and writes **exclusively** against Supabase via `useCloudData()`. `localStorage['bunkiq_data_v1']` and `IndexedDB['bunkiq_attachments_db']` are **never** overwritten, deleted, or auto-migrated.
  - When Supabase is not configured, `App.tsx` runs in the original local-only mode with zero behavior changes.
- **Confirmed-Write Semantics:**
  - Every mutation awaits Supabase confirmation before updating `cloudData` state or switching status to `Synced`.
  - Rapid text input (`markSession` reason edits and `updateProfile` text edits) is debounced (`400–450ms`) while displaying `Synchronizing...` until Supabase confirms.

---

## 2. Database Integration & CRUD Operations

Uses the **exact deployed schema** on `jnuyfhqhagfoxobkioor` — zero migrations modified or reapplied.

| Table | Service File | Operations Implemented |
| --- | --- | --- |
| `profiles` | `cloudDataService.ts`, `settingsCloudService.ts` | `SELECT` own row, `UPSERT` identity fields (`student_name`, `institution`, `semester`, `roll_number`) |
| `user_settings` | `cloudDataService.ts`, `settingsCloudService.ts` | `SELECT` own row, `UPSERT` rules/preferences (`default_target_percent`, `semester_start`, `semester_end`, `excused_counts_as_present`, `theme`, `quick_reasons`, `reminder_enabled`, `reminder_time`) |
| `subjects` | `subjectCloudService.ts` | `fetchSubjects`, `createSubject`, `createSubjectsBulk` (deduplicates via `legacy_id`), `updateSubject`, `softDeleteSubject` (sets `deleted_at` on subject + its `timetable` entries while keeping `attendance` snapshots) |
| `timetable` | `timetableCloudService.ts` | `fetchTimetable`, `createTimetableSlots`, `updateTimetableSlot`, `createExtraClass` (`is_extra = true`), `softDeleteTimetableEntry`, `replaceRecurringTimetableSlots` |
| `attendance` | `attendanceCloudService.ts` | `fetchAttendance`, `upsertAttendanceRecord` (idempotent lookup by `legacy_key` restoring soft-deleted rows cleanly), `upsertAttendanceBatch`, `updateAttendanceReason`, `softDeleteAttendanceRecord` |
| `holidays` | `attendanceCloudService.ts` | `fetchHolidays`, `createHoliday`, `softDeleteHoliday` |

### Query Optimization
- Initial load and manual refresh fetch all 6 tables in **one parallel `Promise.all` batch** (`fetchAllCloudData()`).
- `updateProfileAndSettings()` splits `UserProfile` patches and queries only the table(s) whose fields changed.
- Soft-deleted rows are filtered with `.is('deleted_at', null)`.

---

## 3. Files Created & Modified

### Created
- `src/services/cloudDataService.ts` — DB row types, UUID helpers, `mapCloudError()`, `getAuthenticatedUserId()`, row mappers, and parallel `fetchAllCloudData()`.
- `src/services/subjectCloudService.ts` — Subject CRUD & bulk import with `legacy_id` deduplication.
- `src/services/timetableCloudService.ts` — Recurring timetable + extra class (`is_extra`) CRUD & safe replace.
- `src/services/attendanceCloudService.ts` — Idempotent attendance upsert (`legacy_key`), batch mark-all-present, reason update, soft-delete, and holidays CRUD.
- `src/services/settingsCloudService.ts` — Split `profiles` + `user_settings` reads and partial upserts.
- `src/hooks/useCloudData.ts` — React hook encapsulating cloud state, loading/syncing/synced/error/offline status, debounced text edits, online/offline listeners, and confirmed-write mutations.
- `docs/PHASE_3B_CLOUD_INTEGRATION.md` — This document.

### Modified
- `src/components/Layout.tsx` — Added subtle cloud status indicator (`Loading cloud...`, `Synchronizing...`, `Synced`, `Offline · Retry`, `Sync failed · Retry`) in desktop sidebar footer and compact status icon button on mobile top bar.
- `src/App.tsx` — Wired `useCloudData` when signed in while preserving local-only mode and `bunkiq_data_v1` isolation; added dismissible retry error banner for failed cloud loads/writes; guarded `onClearAllData` in cloud mode so cloud/local backups are never silently wiped.

### Untouched
- Existing views (`TodayView`, `TimetableView`, `SubjectsView`, `CalendarView`, `ReportsView`, `SettingsView`, `ProgressRing`), `src/utils/attendance.ts`, `src/utils/pdfCharts.ts`, `src/utils/pdfReport.ts`, `src/utils/storage.ts`, `src/utils/timetableImport.ts`, PWA files (`public/*`), and all SQL migration files.

---

## 4. Security Implementation
- **Server-verified ownership:** Every cloud service resolves `user_id` via `supabase.auth.getUser()` — never trusting an arbitrary client-supplied user ID.
- **RLS enforced:** All 22 existing owner-only `(select auth.uid())` policies verified live across all 6 tables; `anon` access remains revoked.
- **No secret keys:** Uses only `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` via `src/lib/supabase.ts`.
- **Error mapping:** `mapCloudError()` translates `PGRST301`/`401` (expired JWT), `42501` (RLS), `23505` (duplicate), `23503` (FK), `23514` (CHECK), and network failures into clear user-facing messages.

---

## 5. Testing Results

### Automated Checks (Executed)
| Check | Result |
| --- | :---: |
| Live schema & 22 RLS policy inspection on `jnuyfhqhagfoxobkioor` | **PASS** (all 6 tables `rls_enabled = true`) |
| Live `profiles` / `user_settings` check | **PASS** (`1` row each — confirms Phase 3A `handle_new_user()` trigger fired on real signup) |
| `cloudDataService.ts` unit tests (UUID checks, all 6 row mappers, error mapping) | **PASS** (`CLOUD_UNIT_CHECKS_PASSED`; caught & fixed `navigator.onLine === false` bug) |
| `npx tsc --noEmit` | **PASS** (0 errors) |
| `npm run build` | **PASS** (see final report for timing) |

### Manual Tests Required by You
Interactive browser automation and a second user account/device session are unavailable here. Please verify manually on **http://localhost:5173** (and a second browser/incognito/device):
1. Create subject → refresh page → confirm persisted from Supabase.
2. Update subject → confirm updated in Supabase.
3. Create timetable entry & extra class → confirm `is_extra` rows appear correctly.
4. Mark Present/Absent with reason → refresh → confirm attendance & reason persist.
5. Add/remove holiday → refresh → confirm persisted.
6. Update profile & target % in Settings → refresh → confirm persisted across `profiles` & `user_settings`.
7. Log into the same account on Device B → verify cloud records appear → edit on Device B → click refresh / **Synced** indicator on Device A → verify update appears.
8. Log out → confirm cloud records remain safely in Supabase and local `bunkiq_data_v1` remains intact.
9. Log into a second account → confirm it cannot see the first account’s records.
10. Disconnect internet → attempt a write → confirm error banner & **Offline · Retry** status appear (no fake success).

---

## 6. Remaining Limitations (Deferred to Phase 3C+)
- **No automatic local-to-cloud migration** (existing `bunkiq_data_v1` stays preserved separately until Phase 3C).
- **No offline mutation queue or background sync** (failed offline writes must be retried when back online).
- **No Realtime subscriptions** (refresh Device A via the subtle cloud status button or page reload to pull edits from Device B).
- **Timetable photo/PDF reference** remains local-only in IndexedDB (`bunkiq_attachments_db`) until the storage upload phase.
- **Settings `Reset All Data` button** is safely turned into a no-op while in cloud mode; `Import Backup` updates only the preserved local store rather than pushing to cloud.
- **Demo Data button** in cloud mode imports sample subjects + timetable slots (no historical demo attendance rows) so you can safely test timetable/PDF flows if desired.
