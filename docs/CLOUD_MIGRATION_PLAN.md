# BunkIQ — Cloud Migration Architecture Plan (Supabase)

> **Phase 1 Status:** Blueprint only. **No** Supabase SDK, auth flow, database connection, or Capacitor code has been implemented yet.

---

## 1. Target Architecture

| Layer | Technology | Role |
| --- | --- | --- |
| Frontend | React 19 + TypeScript + Vite 6 + Tailwind CSS 4 | Existing UI, calculations, charts, pure-vector PDF engine |
| Cloud Database | **Supabase PostgreSQL** | Single source of truth across devices with Row Level Security (RLS) |
| Authentication | **Supabase Auth (Email + Password)** | Personal single-owner account across laptop, phone & tablet |
| File Storage | **Supabase Storage** (private bucket) | Timetable reference photos & PDFs |
| Hosting | **Vercel** | Static deployment of `dist/` with HTTPS & SPA fallback |
| Mobile Packaging | **PWA + Capacitor** | Installable web app now; native Android APK / iOS later |
| Offline Engine | **Existing `localStorage` + `IndexedDB` + Sync Queue** | Instant local reads/writes offline; delta sync when online |

```mermaid
flowchart LR
  UI["React UI (Unchanged Views)"] --> Hooks["useAuth / useSync Hooks"]
  Hooks --> Local["localDB (IndexedDB + localStorage)"]
  Hooks --> Sync["syncService (Mutation Queue)"]
  Sync -->|"Online (HTTPS + JWT)"| Supa["Supabase Postgres + RLS"]
  Sync -->|"Binary Blobs"| Storage["Supabase Storage (timetables)"]
  Supa -->|"Delta Pull (updated_at > cursor)"| Local
```

---

## 2. Planned Database Schema & Exact Mapping from Existing Models

All tables enforce **UUID primary keys** (`gen_random_uuid()`), **`user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE`**, **`created_at`**, **`updated_at`**, and soft-delete **`deleted_at TIMESTAMPTZ`** (so deletions sync cleanly across devices without erasing history unexpectedly).

### A. `profiles` (split from `UserProfile` identity fields)
| Column | Type | Source (`src/types.ts`) | Notes |
| --- | --- | --- | --- |
| `id` | `uuid PK` | `auth.users.id` | 1:1 with authenticated user |
| `student_name` | `text` | `profile.studentName` | Default `''` |
| `institution` | `text` | `profile.institution` | Default `''` |
| `semester` | `text` | `profile.semester` | Default `'Semester 1'` |
| `roll_number` | `text` | `profile.rollNumber` | Default `''` |
| `attachment_path` | `text NULL` | IndexedDB `timetable_reference` | e.g. `{user_id}/timetable_reference.png` |
| `attachment_meta` | `jsonb NULL` | `attachmentMeta` | `{ name, type, size, uploadedAt }` |
| `created_at` | `timestamptz` | generated | |
| `updated_at` | `timestamptz` | generated | Auto-updated trigger |

### B. `user_settings` (split from `UserProfile` preferences/rules)
| Column | Type | Source (`src/types.ts`) | Notes |
| --- | --- | --- | --- |
| `user_id` | `uuid PK FK` | `auth.users.id` | 1:1 with authenticated user |
| `default_target_percent` | `smallint` | `profile.defaultTargetPercent` | CHECK `1..100`, default `75` |
| `semester_start` | `date NULL` | `profile.semesterStart` | `YYYY-MM-DD` |
| `semester_end` | `date NULL` | `profile.semesterEnd` | `YYYY-MM-DD` |
| `excused_counts_as_present` | `boolean` | `profile.excusedCountsAsPresent` | Default `true` |
| `theme` | `text` | `profile.theme` | CHECK `IN ('light','dark','system')` |
| `quick_reasons` | `text[]` | `profile.quickReasons` | Default array of chips |
| `reminder_enabled` | `boolean` | `profile.reminderEnabled` | Default `false` |
| `reminder_time` | `text` | `profile.reminderTime` | `"HH:mm"`, default `'18:00'` |
| `updated_at` | `timestamptz` | generated | |

### C. `subjects` (from `AppData.subjects[]`)
| Column | Type | Source | Notes |
| --- | --- | --- | --- |
| `id` | `uuid PK` | mapped from `Subject.id` | New UUID on migration |
| `user_id` | `uuid NOT NULL FK` | `auth.users.id` | Indexed |
| `legacy_id` | `text NULL` | old `Subject.id` (`sub_...`) | Unique per user for idempotent import |
| `name` | `text NOT NULL` | `Subject.name` | |
| `code` | `text` | `Subject.code` | Default `''` |
| `color` | `text NOT NULL` | `Subject.color` | Hex string |
| `target_percent` | `smallint NULL` | `Subject.targetPercent` | CHECK `1..100` |
| `faculty` | `text NULL` | `Subject.faculty` | |
| `room` | `text NULL` | `Subject.room` | |
| `credits` | `numeric(3,1) NULL` | `Subject.credits` | |
| `created_at` | `timestamptz` | generated | |
| `updated_at` | `timestamptz` | generated | |
| `deleted_at` | `timestamptz NULL` | new | Soft-delete preserves past `attendance` |

### D. `timetable` (unifies `AppData.timetable[]` AND `AppData.extraClasses[]`)
| Column | Type | Source | Notes |
| --- | --- | --- | --- |
| `id` | `uuid PK` | mapped from `TimetableSlot.id` / `ExtraClass.id` | |
| `user_id` | `uuid NOT NULL FK` | `auth.users.id` | Indexed |
| `subject_id` | `uuid NOT NULL FK` | `subjectId` -> `subjects.id` | `ON DELETE RESTRICT` (soft-delete subjects instead) |
| `legacy_id` | `text NULL` | old `slot_...` / `extra_...` | Unique per user |
| `is_extra` | `boolean NOT NULL` | `false` for `TimetableSlot`, `true` for `ExtraClass` | |
| `day_of_week` | `smallint NULL` | `TimetableSlot.dayOfWeek` (`0..6`) | NULL when `is_extra = true` |
| `specific_date` | `date NULL` | `ExtraClass.date` | NULL when `is_extra = false` |
| `start_time` | `text NOT NULL` | `startTime` | `"HH:mm"` |
| `end_time` | `text NOT NULL` | `endTime` | `"HH:mm"` |
| `room` | `text NULL` | `room` | |
| `faculty` | `text NULL` | `faculty` | |
| `class_type` | `text NOT NULL` | `type` | CHECK `IN ('lecture','lab','tutorial','seminar','other')` |
| `note` | `text NULL` | `ExtraClass.note` | |
| `created_at` | `timestamptz` | generated | |
| `updated_at` | `timestamptz` | generated | |
| `deleted_at` | `timestamptz NULL` | new | Soft-delete preserves historical attendance |

### E. `attendance` (from `AppData.records`)
| Column | Type | Source | Notes |
| --- | --- | --- | --- |
| `id` | `uuid PK` | new UUID | |
| `user_id` | `uuid NOT NULL FK` | `auth.users.id` | Indexed |
| `subject_id` | `uuid NULL FK` | `records[k].subjectId` -> `subjects.id` | `ON DELETE SET NULL` (history preserved!) |
| `timetable_id` | `uuid NULL FK` | `records[k].slotId` -> `timetable.id` | `ON DELETE SET NULL` |
| `legacy_key` | `text NULL` | `records[k].id` (`${date}__${slotId}`) | Unique per user for idempotent import |
| `record_date` | `date NOT NULL` | `date` | Local calendar date |
| `start_time` | `text NOT NULL` | `startTime` | Snapshot `"HH:mm"` |
| `end_time` | `text NOT NULL` | `endTime` | Snapshot `"HH:mm"` |
| `class_type` | `text NOT NULL` | `type` | Snapshot class type |
| `room` | `text NULL` | `room` | Snapshot room |
| `status` | `text NOT NULL` | `status` | CHECK `IN ('present','absent','excused','cancelled')` |
| `reason` | `text NULL` | `reason` | Used directly in PDF reports |
| `note` | `text NULL` | `note` | |
| `is_extra` | `boolean NOT NULL` | `isExtra` | Default `false` |
| `updated_at` | `timestamptz NOT NULL` | `updatedAt` | Used for LWW conflict resolution |
| `deleted_at` | `timestamptz NULL` | new | Clearing a mark sets `deleted_at` |

### F. `holidays` (from `AppData.holidays[]`)
| Column | Type | Source | Notes |
| --- | --- | --- | --- |
| `id` | `uuid PK` | mapped from `Holiday.id` | |
| `user_id` | `uuid NOT NULL FK` | `auth.users.id` | Indexed |
| `legacy_id` | `text NULL` | old `Holiday.id` (`hol_...`) | Unique per user |
| `name` | `text NOT NULL` | `Holiday.name` | |
| `start_date` | `date NOT NULL` | `Holiday.startDate` | |
| `end_date` | `date NOT NULL` | `Holiday.endDate` | CHECK `end_date >= start_date` |
| `kind` | `text NOT NULL` | `Holiday.kind` | CHECK `IN ('holiday','exam','break')` |
| `updated_at` | `timestamptz` | generated | |
| `deleted_at` | `timestamptz NULL` | new | |

---

## 3. UUID-Based Record Identifiers & One-Time Migration Strategy
- Existing IDs (`sub_...`, `slot_...`, `extra_...`, `hol_...`, `${date}__${slotId}`) are kept as `legacy_id` / `legacy_key` during one-time migration so importing local data is **100% idempotent** (re-running migration never duplicates rows).
- All newly created records in Phase 2+ use `crypto.randomUUID()` client-side so offline-created records already possess valid Postgres UUIDs before reaching the server!
- Maintain an in-memory/local mapping so `getSessionsForDate()` and `pdfReport.ts` continue operating identically without rewriting attendance calculation logic.

---

## 4. User Ownership & Row Level Security (RLS)
- Enable RLS on **every** table (`ALTER TABLE <table> ENABLE ROW LEVEL SECURITY;`).
- Enforce strict single-owner policies using Supabase’s `auth.uid()`:
  - `profiles`: `id = auth.uid()` for `SELECT`, `INSERT`, `UPDATE`.
  - `user_settings`: `user_id = auth.uid()` for `SELECT`, `INSERT`, `UPDATE`.
  - `subjects`, `timetable`, `attendance`, `holidays`: `user_id = auth.uid()` for `SELECT`, `INSERT`, `UPDATE`, `DELETE` (both `USING` and `WITH CHECK`).
- Add a Postgres `handle_new_user()` trigger on `auth.users` to auto-seed empty `profiles` and `user_settings` rows on signup.
- **Zero service-role keys** in frontend code. Only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (public anon key protected by RLS) live in `.env.local` and Vercel environment settings.

---

## 5. Offline Synchronization Queue & Conflict Resolution

### Local-First Mutation Flow
1. Every user action updates React state and writes to `localDB` (IndexedDB) **immediately** (0ms perceived latency).
2. A compact mutation record is appended to IndexedDB `sync_queue`:
   `{ id: uuid, table, recordId, op: 'upsert' | 'delete', payload, clientUpdatedAt, retries }`
3. Debounce text edits (e.g., typing an absence reason) by **400ms** before enqueueing so rapid typing coalesces into a single upsert.
4. When `navigator.onLine` is true (or on `window.online` event / app focus / manual "Sync Now"):
   - **Push:** Flush `sync_queue` in FIFO order using batched Supabase `upsert` (soft deletes send `deleted_at`).
   - **Pull:** Fetch rows where `updated_at > last_synced_at` per table, including soft-deleted tombstones.
   - Update `last_synced_at` only after both push and pull succeed.

### Conflict Resolution Policy
- **Default rule:** **Last-Write-Wins (LWW) per row** comparing ISO `updated_at` timestamps (server timestamp enforced via `BEFORE UPDATE` trigger for consistency across skewed device clocks).
- **Safe attendance tie-breaker:** If an `attendance` row has the exact same timestamp, never silently overwrite a filled `reason` with an empty string.
- **Reset / Demo Data safeguard:** Never push `buildSampleData()` to a signed-in user's cloud account without an explicit confirmation dialog.

---

## 6. File Storage (Supabase Storage)
- Create a **private** bucket named `timetables`.
- Enforce storage RLS policies checking `(storage.foldername(name))[1] = auth.uid()::text` so only the owner can read/upload/delete their file.
- Store file path `{user_id}/timetable_reference.<ext>` in `profiles.attachment_path` and metadata in `profiles.attachment_meta`.
- Keep the downloaded blob cached inside existing IndexedDB (`bunkiq_attachments_db/files['timetable_reference']`) for offline viewing and zero extra bandwidth.
- Limit accepted uploads to images (`image/*`) and PDFs (`application/pdf`) up to e.g. `10 MB`.

---

## 7. Authentication & Data Privacy
- **Provider:** Supabase Auth with Email & Password.
- **Session persistence:** Supabase JS default persisted session (auto-refresh token).
- **Guest / Local Mode option:** Allow users to keep using BunkIQ locally even before signing in; upon first login, prompt: *"Upload your existing local data to your cloud account?"* (reads existing `bunkiq_data_v1` **without deleting it** until verified).
- **Sign-out safety:** Provide a clear option on sign-out to either keep an offline copy on personal devices or wipe local cached cloud data on shared computers.
- **Secrets hygiene:** `.env.local` is already covered by `.gitignore`. Never commit keys, tokens, or backup files containing personal student info.

---

## 8. Recommended Module Structure (Task 7)

All recommended new modules fit cleanly alongside existing files with **zero duplication**:

| Planned File | Responsibility | Existing Equivalent? |
| --- | --- | --- |
| `src/lib/supabase.ts` | Singleton Supabase client reading `import.meta.env.VITE_SUPABASE_URL` & `VITE_SUPABASE_ANON_KEY` | None (new) |
| `src/lib/localDB.ts` | IndexedDB wrapper for cached tables, `sync_queue`, and `last_synced_at` (wraps/coexists with `src/utils/storage.ts`) | Complements `src/utils/storage.ts` (do **not** delete `storage.ts` during migration) |
| `src/services/authService.ts` | Sign up, sign in, sign out, password reset, session listener | None (new) |
| `src/services/subjectService.ts` | Cloud CRUD + delta pull for `subjects` | None (new; `App.tsx` currently holds in-memory callbacks) |
| `src/services/attendanceService.ts` | Cloud CRUD + batched upsert + delta pull for `attendance`, `timetable`, `holidays` | None (new) |
| `src/services/syncService.ts` | Queue enqueue/coalesce/flush, online listener, LWW merge, one-time local→cloud migration | None (new) |
| `src/services/fileService.ts` | Upload/download/delete timetable reference in Supabase Storage + local IndexedDB cache | Complements attachment helpers in `src/utils/storage.ts` |
| `src/hooks/useAuth.ts` | React hook exposing `{ user, session, loading, signIn, signUp, signOut }` | None (new) |
| `src/hooks/useSync.ts` | React hook exposing `{ status, pendingCount, lastSyncedAt, syncNow }` | None (new) |

> **Note:** Empty placeholder folders/files were **not** created in Phase 1 so the codebase stays spotless until Phase 2 implementation begins.
