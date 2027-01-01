# BunkIQ — Phase 3D: Historical Local-to-Cloud Data Migration

## 1. Architecture Overview

Phase 3D adds an explicit, user-controlled, resumable migration system that copies historical BunkIQ records from `localStorage['bunkiq_data_v1']` into the authenticated user's Supabase PostgreSQL account (`jnuyfhqhagfoxobkioor`) **without ever modifying or deleting local data**.

```text
Settings → Historical Local-to-Cloud Migration (DataMigrationCard)
  │
  ├─► 1. buildMigrationPreview(userId)  [STRICTLY READ-ONLY]
  │       ├─ Reads localStorage['bunkiq_data_v1'] + computes FNV-1a checksum
  │       ├─ Reads bunkiq_attachments_db metadata only (never uploads or modifies)
  │       ├─ Counts existing rows across 6 Supabase tables
  │       └─ Estimates new vs already-matched vs invalid local records
  │
  ├─► 2. Explicit Confirmation Modal (never starts automatically)
  │
  └─► 3. runLocalToCloudMigration({ expectedUserId, mode, signal, onProgress })
          ├─ Revalidates auth.getUser().id === expectedUserId before start & every stage
          ├─ Stage 1: profile       → public.profiles
          ├─ Stage 2: settings      → public.user_settings
          ├─ Stage 3: subjects      → public.subjects      (records subjectIdMap)
          ├─ Stage 4: timetable     → public.timetable     (is_extra = false, records timetableIdMap)
          ├─ Stage 5: extra_classes → public.timetable     (is_extra = true,  records timetableIdMap)
          ├─ Stage 6: attendance    → public.attendance    (snapshot-safe, timestamp merge)
          ├─ Stage 7: holidays      → public.holidays
          └─ Stage 8: verifying     → re-queries cloud counts, FK orphans, & local checksum
```

---

## 2. Files Created & Modified

### Created
- `src/services/migrationValidation.ts` — Pure validators, normalizers, FNV-1a checksum helper, natural key builders, and `decideAttendanceMergeAction()` conflict policy.
- `src/services/migrationService.ts` — Read-only preview builder, per-user checkpoint storage (`bunkiq_migration_state_v1__<userId>`), 8-stage dependency-ordered orchestrator with pause/resume/retry, and post-migration integrity verifier.
- `src/components/settings/DataMigrationCard.tsx` — Responsive glassmorphic migration UI card with preview grid, explicit confirmation modal, progress bar, pause/resume/retry controls, verification report, and expandable skipped/failed log.
- `docs/PHASE_3D_DATA_MIGRATION.md` — This document.

### Modified
- `src/components/SettingsView.tsx` — Mounted `<DataMigrationCard />` inside Settings when signed in to Supabase cloud mode.
- `src/App.tsx` — Passed `authUserId` and `onMigrationComplete={isCloudMode ? cloud.refresh : undefined}` into `<SettingsView />`.

---

## 3. Local Source & Cloud Mapping

| Local (`bunkiq_data_v1`) | Supabase Table | Key Preservation / Mapping |
|---|---|---|
| `profile.{studentName, institution, semester, rollNumber}` | `public.profiles` | Fills only empty/default cloud profile fields; never overwrites populated cloud fields. |
| `profile.{defaultTargetPercent, semesterStart, semesterEnd, excusedCountsAsPresent, theme, quickReasons, reminderEnabled, reminderTime}` | `public.user_settings` | Inserts sanitized settings only if no cloud `user_settings` row exists; preserves existing cloud preferences. |
| `subjects[]` | `public.subjects` | Valid UUID preserved as `id`; legacy ID stored in `legacy_id`. Validates non-empty `name`, hex `color`, `target_percent` (`1–100`), positive `credits`. |
| `timetable[]` | `public.timetable` (`is_extra = false`) | Resolves `subject_id` via `subjectIdMap`; preserves UUID or stores `legacy_id`. Validates `day_of_week` (`0–6`), `HH:mm`, `end_time > start_time`. |
| `extraClasses[]` | `public.timetable` (`is_extra = true`) | Resolves `subject_id` via `subjectIdMap`; preserves UUID or stores `legacy_id`. Validates ISO `specific_date`, `HH:mm`, `end_time > start_time`. |
| `records{}` | `public.attendance` | Matches by `legacy_key` (`${date}__${slotId}`) and `(record_date, timetable_id)`. Resolves `subject_id`/`timetable_id` via ID maps; preserves historical snapshot with `NULL` FK when parent is missing. |
| `holidays[]` | `public.holidays` | Valid UUID preserved as `id`; legacy ID stored in `legacy_id`. Validates non-empty `name`, ISO dates, `end_date >= start_date`, `kind`. |

> **Local attachments untouched:** `bunkiq_attachments_db` (`files` store, key `timetable_reference`) is only checked read-only for metadata display in the preview. No binary data is read or uploaded in Phase 3D.

---

## 4. Duplicate Prevention & Conflict Resolution

### Duplicate Matching Order
- **Subjects:** `id` → `legacy_id` → case-insensitive trimmed `name` (active rows)
- **Timetable slots / Extra classes:** `id` → `legacy_id` → natural key `(subject_id, is_extra, dayOrDate, start_time, end_time, class_type)`
- **Attendance:** `legacy_key` (including soft-deleted rows to respect `uq_attendance_user_legacy_key`) → active `(record_date, timetable_id)` (respects `uq_attendance_user_date_slot_active`)
- **Holidays:** `id` → `legacy_id` → natural key `(name.toLowerCase(), start_date, end_date, kind)`

### Conflict Resolution Policy (`decideAttendanceMergeAction`)
When an attendance record exists in both local storage and Supabase:
1. **Identical fields + active (`deleted_at IS NULL`)** → `skip_identical` (idempotent no-op).
2. **Invalid/missing timestamp on either side** → `skip_uncertain_timestamp` (preserves cloud record).
3. **Cloud `updated_at` is newer (or within 1000ms)** → `skip_cloud_newer` (never blindly overwrites newer cloud data).
4. **Local `updatedAt` is strictly newer (> 1000ms)** → `update_from_local` (safely updates snapshot fields and restores `deleted_at: null`).

On `insert` of legacy attendance rows lacking a valid timestamp (`1970-01-01`), `updated_at` is omitted so Postgres stamps `now()` rather than an epoch date.

---

## 5. Resumability, Recovery & Error Handling

- Checkpoints persist per user in `localStorage['bunkiq_migration_state_v1__<userId>']` — completely separate from `bunkiq_data_v1`, `bunkiq_attachments_db`, and `bunkiq_offline_sync_db`.
- Stores `subjectIdMap`, `timetableIdMap`, `completedKeys`, `skippedItems`, `failedItems`, `currentStage`, counters, and `verification`.
- Checkpoints flush after every stage and every 10 subjects / 15 slots / 25 attendance records.
- **Pause / Disconnect:** Clicking **Pause Migration** (via `AbortController`) or encountering a network/auth error transitions status to `'paused'` and preserves all progress for one-click **Resume Migration**.
- **Retry Failed Records:** `mode: 'retry_failed'` re-runs only items in `failedItems` without re-uploading completed records.
- **Invalid Records:** Flagged in `failedItems` with explicit validation reasons (`retryable: false`); never silently dropped.

---

## 6. Security & Local Data Preservation

- Requires an active authenticated Supabase user; revalidates `auth.getUser().id === expectedUserId` before starting and before **every** stage.
- Relies on existing Supabase RLS policies across all 6 tables; never uses a client-supplied user ID for authorization.
- Secret scan confirmed zero `service_role` / `sb_secret_` / private keys in `src/`.
- Automated write-path audit confirmed `migrationService.ts` calls `localStorage.setItem`/`removeItem` **only** on `getCheckpointKey(userId)` (`bunkiq_migration_state_v1__<userId>`), never on `bunkiq_data_v1`.
- FNV-1a checksum (`computeRawChecksum`) verifies `localStorage['bunkiq_data_v1']` before and after migration and surfaces the result in the Verification Report.

---

## 7. Verification Results

### Automated Checks (Executed)
- **TypeScript (`npx tsc --noEmit`)**: **Passed** (`TSC_OK`, 0 errors).
- **Production Build (`npm run build` / `tsc -b && vite build`)**: **Passed** (`2,327` modules transformed, built in `7.11s`, `dist/` generated).
- **Unit Tests (`run_migration_tests.cjs` via `esbuild` + `node`)**: **Passed** (`MIGRATION_UNIT_CHECKS_PASSED (10/10 groups, 5000-record stress check OK)`):
  1. Empty local data (`computeLocalCounts(null)`, `sumCounts`)
  2. FNV-1a checksum determinism & tamper detection
  3. Date (`2026-02-30` rejected), time (`24:00` rejected), UUID, and hex color helpers
  4. Subject validation (valid trim, empty name rejected, `targetPercent > 100` rejected)
  5. Timetable & extra class validation (missing subject rejected, `endTime <= startTime` rejected)
  6. Attendance validation (missing parent preserved as snapshot with `null` FKs + warnings, invalid status rejected)
  7. Attendance timestamp conflict policy (`skip_identical`, `skip_cloud_newer`, `update_from_local`, `skip_uncertain_timestamp`)
  8. Holiday (`endDate < startDate` rejected) & settings sanitization (`targetPercent`, `semesterEnd`, `reminderTime`, deduplicated `quickReasons`)
  9. Natural key generation (timetable & holiday)
  10. 5,000-record attendance validation stress check (`5000/5000` passed)
- **Git & Security Checks**:
  - `.env.local` ignored (`.gitignore:27:*.local`)
  - `BunkIQ_BACKUP/` ignored (`.gitignore:31:BunkIQ_BACKUP/`)
  - Secret scan across `src/`: **0 secrets found**
  - Legacy write audit across `src/services/migration*.ts` and `src/components/settings/*.tsx`: writes restricted exclusively to per-user checkpoint key `bunkiq_migration_state_v1__<userId>`.

### Manual / Browser Tests (Not Automated — Chrome Remote Debugging Unavailable)
Interactive browser QA could not be executed in this environment. The following end-to-end tests remain for manual verification in a browser:
1. Open Settings → verify preview with empty `bunkiq_data_v1` shows the clean empty-state notice.
2. Restore/populate historical data in `bunkiq_data_v1`, refresh preview, verify local vs cloud counts and invalid count.
3. Click **Start Migration** → confirm explicit modal opens (migration does not auto-start).
4. Run migration → verify progress bar, stage labels, counters, and post-migration verification report.
5. Run migration a second time → confirm duplicate attempt skips existing rows cleanly with zero duplicates created in Supabase.
6. Test **Pause Migration** mid-run and **Resume Migration** (plus DevTools Offline disconnect → reconnect resume).
7. Test **Retry Failed** when a record fails validation or a transient error.
8. Test with two different accounts to confirm checkpoint & cloud isolation.
9. Confirm `localStorage['bunkiq_data_v1']` and IndexedDB `bunkiq_attachments_db` (`timetable_reference`) remain untouched in DevTools → Application.

---

## 8. Known Limitations & Phase Boundary

- `profiles` and `user_settings` use non-destructive preservation rules (empty cloud profile fields are filled; existing `user_settings` row is preserved rather than overwritten) because `profiles`/`user_settings` carry no per-field timestamps.
- Orphaned `timetable` / `extra_classes` rows whose referenced subject is missing cannot be inserted due to the NOT NULL foreign key `timetable.subject_id → subjects.id`; they are reported in `failedItems` instead of silently dropped.
- Orphaned `attendance` records whose parent subject or slot is missing are preserved as historical snapshots with `subject_id = NULL` / `timetable_id = NULL`, and the verification report displays the orphaned link counts.
- `runLocalToCloudMigration()` processes records sequentially inside each stage to preserve deterministic error handling, pause responsiveness, and checkpoint accuracy. For very large histories (thousands of attendance records), network latency scales linearly with record count.
- **Phase Boundary Respected:** No cloud attachment uploads, no Supabase Storage integration, no Vercel deployment, no Capacitor packaging, no unrelated UI redesign, and no database schema changes or migration reruns were performed.
