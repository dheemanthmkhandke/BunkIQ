# BunkIQ — Storage Architecture Analysis

> Complete audit of all `localStorage`, `sessionStorage`, `IndexedDB`, and `JSON.stringify`/`JSON.parse` operations found in `src/`.

## 1. Search Results Summary

Searched patterns: `localStorage`, `sessionStorage`, `indexedDB`, `JSON.stringify`, `JSON.parse`, `setItem`, `getItem`, `removeItem`.

| File & Line | Operation | Enclosing Function |
| --- | --- | --- |
| `src/App.tsx:46` | Comment referencing `localStorage` persistence | `App` (`useEffect` calling `saveAppData(data)`) |
| `src/utils/storage.ts:42` | `localStorage.getItem(STORAGE_KEY)` | `loadAppData()` |
| `src/utils/storage.ts:44` | `JSON.parse(raw)` | `loadAppData()` |
| `src/utils/storage.ts:65` | `localStorage.setItem(STORAGE_KEY, JSON.stringify(data))` | `saveAppData(data)` |
| `src/utils/storage.ts:72` | `JSON.stringify(data, null, 2)` | `exportBackupJSON(data)` |
| `src/utils/storage.ts:84` | `indexedDB.open(IDB_NAME, 1)` | `openIDB()` (used by `saveTimetableAttachment`, `loadTimetableAttachment`, `deleteTimetableAttachment`) |
| `src/components/SettingsView.tsx:53` | `JSON.parse(text)` | `handleRestoreFile(file)` |
| `src/utils/timetableImport.ts:236` | `JSON.parse(text)` | `parseTimetableFile(file, existingSubjects)` |

- **`sessionStorage` usage:** None.
- **`localStorage.removeItem` usage:** None (clearing data overwrites `bunkiq_data_v1` with `createEmptyData()` via `saveAppData`).
- **`localStorage.clear` usage:** None.

---

## 2. Detailed Storage Operation Audit

### A. Structured Application State (`localStorage`)
- **Key:** `bunkiq_data_v1`
- **File:** `src/utils/storage.ts`
- **Read function:** `loadAppData()` (called once in `useState(() => loadAppData())` inside `src/App.tsx:41`)
- **Write function:** `saveAppData(data)` (called inside `useEffect(() => saveAppData(data), [data])` inside `src/App.tsx:47-49`)
- **Data stored:** Full `AppData` object (`version`, `profile`, `subjects`, `timetable`, `extraClasses`, `records`, `holidays`, `attachmentMeta`).
- **Format:** Single serialized JSON string.
- **When updated:** On **every** React state change to `data` (including every character typed into reason inputs in `TodayView`, theme toggle, profile edits, adding/editing/deleting subjects/slots/holidays/extra classes, importing timetable, or restoring backups).
- **Error handling:** `loadAppData()` falls back to `createEmptyData()` on parse error; `saveAppData()` silently catches quota errors.
- **Requires cloud migration?** **Yes** (primary user data), except device-local UX preferences like `theme` (optional sync) and local sync metadata (must stay local).

### B. Full JSON Backup Export / Import (Filesystem Download / Upload)
- **Export:** `exportBackupJSON(data)` in `src/utils/storage.ts:71-79`
  - Serializes `AppData` with `JSON.stringify(data, null, 2)` and triggers browser download `BunkIQ-Backup-YYYY-MM-DD.json`.
  - Requires cloud migration? **No** — keep as manual user data-portability feature.
- **Restore:** `handleRestoreFile(file)` in `src/components/SettingsView.tsx:50-63`
  - Reads uploaded `.json` file, runs `JSON.parse(text)`, checks `Array.isArray(parsed.subjects)`, passes result to `onImportBackup(parsed)` (`setData(restored)` -> writes `localStorage`).
  - Requires cloud migration? **Indirectly** — after cloud sync is added, importing a backup should trigger a controlled upsert/merge rather than silently replacing remote data.

### C. Timetable JSON File Import
- **File:** `src/utils/timetableImport.ts:234-252` (`parseTimetableFile`)
- **Data:** User-selected `.json` file representing either an array of row objects or a BunkIQ backup object containing `.timetable` and `.subjects`.
- **Format:** JSON parsed into transient `ParsedImportResult`, committed only after user clicks **Import** (`handleImportTimetable` in `src/App.tsx`).
- **Requires cloud migration?** **No** (transient parser input); resulting subjects/slots flow into cloud sync.

### D. Timetable Reference Photo / PDF (`IndexedDB`)
- **Database:** `bunkiq_attachments_db` (version `1`)
- **Object Store:** `files`
- **Key:** `'timetable_reference'`
- **File:** `src/utils/storage.ts`
- **Functions:**
  - `openIDB()` (line 82) — opens DB and creates `files` store if missing.
  - `saveTimetableAttachment(file)` (line 95) — reads `file.arrayBuffer()`, writes `{ buffer, type, name, size }` under `'timetable_reference'`. Called from `TimetableView.tsx:handleReferenceUpload`.
  - `loadTimetableAttachment()` (line 110) — retrieves record, wraps `buffer` in a `Blob`, returns `URL.createObjectURL(blob)` + metadata. Called on mount in `TimetableView.tsx`.
  - `deleteTimetableAttachment()` (line 135) — removes `'timetable_reference'`. Called from `TimetableView.tsx:handleRemoveReference` and `App.tsx:onClearAllData`.
- **When updated:** Only when user uploads, replaces, or removes a reference photo/PDF, or resets all data.
- **Requires cloud migration?** **Yes** — migrate binary file to a private **Supabase Storage** bucket (`timetables`) and keep IndexedDB as an offline local cache.

---

## 3. Data That MUST Remain Available Locally for Offline Functionality

To keep BunkIQ instant and usable on campus without mobile signal:

| Data Category | Local Store (Phase 2+) | Reason |
| --- | --- | --- |
| Cached copy of `profiles`, `user_settings`, `subjects`, `timetable`, `holidays`, `attendance` | `localStorage` (migration read-back) → future `IndexedDB` (`src/lib/localDB.ts`) | Instant first paint & full offline viewing/marking/PDF generation |
| Pending offline mutation queue (`sync_queue`) | `IndexedDB` | Queues offline create/update/delete operations until connectivity returns |
| Last successful sync cursor (`last_synced_at`) | `localStorage` or `IndexedDB` | Enables incremental delta sync instead of downloading entire DB every time |
| Timetable reference photo/PDF blob | `IndexedDB` (`bunkiq_attachments_db/files`) | Allows viewing reference image/PDF offline without repeated egress downloads |
| Theme preference (`light` / `dark` / `system`) | `localStorage` | Prevents flash of wrong theme before auth/cloud resolves |
| Existing `bunkiq_data_v1` raw backup key | **Keep untouched until migration confirmed** | Safety net to prevent accidental data loss during Phase 2 upgrade |

---

## 4. Storage Risks Identified
1. **Unthrottled writes on text input**: Typing absence reasons calls `localStorage.setItem` on every keystroke. Adding a short debounce (`300–500ms`) in Phase 2 will also dramatically simplify sync-queue batching.
2. **Silent quota errors**: `saveAppData()` ignores exceptions if `localStorage` is full. Phase 2 `localDB.ts` should move large datasets (`records`) to IndexedDB and surface write warnings.
3. **No schema migration guard**: `loadAppData()` assumes `version: 1`. Phase 2 should introduce versioned migrations when adding `updatedAt`, `deletedAt`, and UUID mappings.
4. **Object URL cleanup**: `TimetableView.tsx` revokes old object URLs on replace/unmount; keep this pattern when caching Supabase Storage downloads locally.
