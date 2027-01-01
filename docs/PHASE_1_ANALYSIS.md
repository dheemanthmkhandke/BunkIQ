# BunkIQ — Phase 1 Complete Project Analysis

> **Status:** Read-only preparation & audit (no application logic, UI, storage, or PWA behavior altered).  
> **Backup location:** `BunkIQ_BACKUP/` (29 files verified readable; excludes `node_modules/`, `.git/`, `dist/`, `.env*`, `*.tsbuildinfo`).  
> **Verified environment:** Node.js `v26.14.0`, npm `11.21.3`, TypeScript `5.7.3`, Vite `6.4.6` (resolved in `node_modules` from `^6.2.0`).

---

## 1. Existing Technology Stack

Source: `package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`.

### Runtime Dependencies (`dependencies`)
| Package | Declared Range (`package.json`) | Purpose in BunkIQ |
| --- | --- | --- |
| `react` | `^19.0.0` | UI library |
| `react-dom` | `^19.0.0` | DOM renderer |
| `date-fns` | `^4.1.0` | Declared dependency (core date helpers in `src/utils/attendance.ts` currently use native `Date`) |
| `jspdf` | `^2.5.2` | Client-side pure-vector PDF generation |
| `jspdf-autotable` | `^3.8.4` | Styled PDF tables, status pill rendering & repeating headers |
| `lucide-react` | `^0.475.0` | SVG icons across UI |
| `recharts` | `^2.15.1` | Interactive in-app bar & area charts (`SubjectsView`, `CalendarView`) |
| `xlsx` | `^0.18.5` | Client-side `.xlsx`, `.xls`, `.csv`, `.tsv` timetable parsing |

### Development Dependencies (`devDependencies`)
| Package | Declared Range (`package.json`) | Purpose |
| --- | --- | --- |
| `@tailwindcss/vite` | `^4.0.9` | Tailwind CSS v4 Vite integration |
| `@types/react` | `^19.0.0` | React TypeScript definitions |
| `@types/react-dom` | `^19.0.0` | ReactDOM TypeScript definitions |
| `@vitejs/plugin-react` | `^4.3.4` | Vite React transform / Fast Refresh |
| `tailwindcss` | `^4.0.9` | Utility-first styling, dark mode & custom theme tokens |
| `typescript` | `^5.7.3` | Static type-checking (`strict: true`, `noEmit: true`) |
| `vite` | `^6.2.0` | Dev server & production bundler (manual chunks: `pdf`, `xlsx`, `charts`) |

### External Runtime Assets
- **Google Fonts** (`index.html`): `Plus Jakarta Sans` (400–800) and `JetBrains Mono` (400–700).
- **Backend / Auth / Cloud SDKs**: None currently installed.

### Audit Note
- `npm install` reported **`4 vulnerabilities (3 high, 1 critical)`** in transitive dependencies (likely associated with pinned packages such as `xlsx` / `jspdf`). No breaking upgrades were run during Phase 1; exact package advisories can be checked with `npm audit` before Phase 2 deployment.

---

## 2. Project Directory Structure

```text
BunkIQ/
├── .gitignore
├── index.html
├── package.json
├── package-lock.json
├── README.md
├── tsconfig.json
├── vite.config.ts
├── public/
│   ├── icon.svg
│   ├── manifest.webmanifest
│   └── sw.js
└── src/
    ├── App.tsx                  # Central React state store, CRUD callbacks, view switcher, theme & PWA prompt
    ├── index.css                # Tailwind v4 tokens, 8pt grid, modular type scale, layered glass & ambient light
    ├── main.tsx                 # React root mount + production service worker registration
    ├── types.ts                 # All TypeScript interfaces and union types
    ├── vite-env.d.ts            # Vite client type reference
    ├── components/
    │   ├── CalendarView.tsx     # Monthly attendance heatmap, 6-week Recharts trend, holiday manager
    │   ├── Layout.tsx           # Ambient backdrop, glass desktop sidebar, mobile top bar & floating dock
    │   ├── ProgressRing.tsx     # Reusable SVG circular attendance gauge
    │   ├── ReportsView.tsx      # Dynamic PDF filters, reason search, CSV export & preview tables
    │   ├── SettingsView.tsx     # Student profile, target rules, quick reasons, JSON backup/restore
    │   ├── SubjectsView.tsx     # Subject CRUD, Recharts comparison chart, BunkIQ simulator & log editor
    │   ├── TimetableView.tsx    # Excel/CSV/JSON/paste importer, IndexedDB photo/PDF viewer, weekly slot CRUD
    │   └── TodayView.tsx        # Daily auto-populated schedule, Present/Absent/OD/Cancel marking, extra classes
    ├── data/
    │   └── sampleData.ts        # Demo dataset generator (buildSampleData)
    └── utils/
        ├── attendance.ts        # Date/time helpers, session builder, bunk math, stats & streak calculations
        ├── pdfCharts.ts         # Pure-vector jsPDF chart, gauge, icon & diagram primitives
        ├── pdfReport.ts         # Editorial single-subject & consolidated PDF generators + CSV export
        ├── storage.ts           # localStorage persistence, JSON export & IndexedDB attachment helper
        └── timetableImport.ts   # SheetJS/JSON/text timetable parsers & CSV template downloader
```

### Routing Architecture
- **No URL router** (`react-router-dom` is not used). Navigation is state-driven inside `src/App.tsx`:
  `const [activeView, setActiveView] = useState<AppView>('today')`
- Valid views (`AppView`): `'today' | 'timetable' | 'subjects' | 'calendar' | 'reports' | 'settings'`.

---

## 3. All `localStorage` Keys & Purposes

| Key | File | Format | Purpose |
| --- | --- | --- | --- |
| `bunkiq_data_v1` | `src/utils/storage.ts` (`STORAGE_KEY`) | JSON string (`AppData`) | Stores the entire structured application state: profile/settings, subjects, weekly timetable slots, extra classes, attendance records map, holidays, and attachment metadata. |

No `sessionStorage` keys exist anywhere in the codebase.

---

## 4. IndexedDB Databases, Object Stores & Schemas

| Database Name | Version | Object Store | Key Path / Key | Stored Value Shape | Purpose |
| --- | --- | --- | --- | --- | --- |
| `bunkiq_attachments_db` | `1` | `files` | Out-of-line key: `'timetable_reference'` | `{ buffer: ArrayBuffer, type: string, name: string, size: number }` | Stores the user’s uploaded timetable reference image or PDF offline without hitting `localStorage`’s ~5 MB limit. |

Source: `src/utils/storage.ts` (`IDB_NAME`, `IDB_STORE`, `TIMETABLE_KEY`).

---

## 5. TypeScript Data Models (`src/types.ts`)

### Union Types
- `AttendanceStatus = 'present' | 'absent' | 'excused' | 'cancelled'`
- `ClassType = 'lecture' | 'lab' | 'tutorial' | 'seminar' | 'other'`
- `ThemeMode = 'light' | 'dark' | 'system'`
- `AppView = 'today' | 'timetable' | 'subjects' | 'calendar' | 'reports' | 'settings'`

### Root Persisted State (`AppData`)
```ts
interface AppData {
  version: number; // Currently 1
  profile: UserProfile;
  subjects: Subject[];
  timetable: TimetableSlot[];
  extraClasses: ExtraClass[];
  records: Record<string, AttendanceRecord>; // Key: `${date}__${slotId}`
  holidays: Holiday[];
  attachmentMeta?: TimetableAttachmentMeta | null;
}
```

### Derived / Non-Persisted View Models
- `ScheduledSession` — computed per day by `getSessionsForDate()` combining `timetable`, `extraClasses`, and orphaned `records`.
- `SubjectStats` — computed by `computeSubjectStats()` (percentages, minutes, `canBunk`, `mustAttend`, `status`, `unmarkedPast`, weekly load).

---

## 6. Attendance Data Structure (`AttendanceRecord`)
```ts
interface AttendanceRecord {
  id: string;              // Composite key `${date}__${slotId}`
  date: string;            // Local ISO "YYYY-MM-DD"
  slotId: string;          // References TimetableSlot.id or ExtraClass.id
  subjectId: string;       // Snapshot reference to Subject.id
  startTime: string;       // Snapshot "HH:mm" (protects history when timetable changes)
  endTime: string;         // Snapshot "HH:mm"
  type: ClassType;         // Snapshot class type
  room?: string;           // Snapshot room
  status: AttendanceStatus;
  reason?: string;         // Absence/OD/cancellation reason (included in PDF reports)
  note?: string;           // Optional note
  updatedAt: string;       // ISO-8601 timestamp
  isExtra?: boolean;       // True when originating from ExtraClass
}
```

## 7. Subject Data Structure (`Subject`)
```ts
interface Subject {
  id: string;              // Generated via genId('sub') -> "sub_<base36>_<rand>"
  name: string;
  code: string;
  color: string;           // Hex string (e.g., "#0D9488")
  targetPercent?: number;  // Optional per-subject override (falls back to profile.defaultTargetPercent)
  faculty?: string;
  room?: string;
  credits?: number;
}
```

## 8. Timetable Data Structures (`TimetableSlot` & `ExtraClass`)
```ts
interface TimetableSlot {
  id: string;              // Generated via genId('slot')
  subjectId: string;       // FK -> Subject.id
  dayOfWeek: number;       // 0 = Sun, 1 = Mon, ..., 6 = Sat
  startTime: string;       // "HH:mm" (24-hour)
  endTime: string;         // "HH:mm" (24-hour)
  room?: string;
  faculty?: string;
  type: ClassType;
}

interface ExtraClass {
  id: string;              // Generated via genId('extra')
  date: string;            // "YYYY-MM-DD"
  subjectId: string;       // FK -> Subject.id
  startTime: string;       // "HH:mm"
  endTime: string;         // "HH:mm"
  room?: string;
  faculty?: string;
  type: ClassType;
  note?: string;
}
```

## 9. Profile, Settings & Supporting Structures
```ts
interface UserProfile {
  studentName: string;
  institution: string;
  semester: string;
  rollNumber: string;
  defaultTargetPercent: number;   // Default 75
  semesterStart: string;          // "YYYY-MM-DD"
  semesterEnd: string;            // "YYYY-MM-DD"
  excusedCountsAsPresent: boolean;// Default true
  theme: ThemeMode;               // Default 'light'
  quickReasons: string[];         // Customizable chips
  reminderEnabled: boolean;       // Stored; notification scheduler NOT yet implemented
  reminderTime: string;           // Default "18:00"
}

interface Holiday {
  id: string;                     // Generated via genId('hol')
  name: string;
  startDate: string;              // "YYYY-MM-DD"
  endDate: string;                // "YYYY-MM-DD"
  kind: 'holiday' | 'exam' | 'break';
}

interface TimetableAttachmentMeta {
  name: string;
  type: string;
  size: number;
  uploadedAt: string;             // ISO-8601
}
```

> **Verification note:** `profile.reminderEnabled` and `profile.reminderTime` exist in the data model (`src/types.ts`, `src/utils/storage.ts`), but no notification scheduling logic or UI control for reminders exists yet in the inspected source files.

---

## 10. Data Relationships

```mermaid
erDiagram
  USER_PROFILE ||--o{ SUBJECT : owns
  USER_PROFILE ||--o{ HOLIDAY : defines
  USER_PROFILE ||--o| TIMETABLE_ATTACHMENT : attaches
  SUBJECT ||--o{ TIMETABLE_SLOT : scheduled_in
  SUBJECT ||--o{ EXTRA_CLASS : has_makeup
  SUBJECT ||--o{ ATTENDANCE_RECORD : tracked_by
  TIMETABLE_SLOT ||--o{ ATTENDANCE_RECORD : generates_daily
  EXTRA_CLASS ||--o| ATTENDANCE_RECORD : generates_once
```

- **Important referential behavior:**
  - `handleDeleteSubject()` removes the subject plus matching `timetable` slots and `extraClasses`, **but intentionally leaves historical `records`** intact (rendered as `'Deleted Subject'` / `'Untitled Subject'` if orphaned).
  - `handleDeleteSlot()` removes the slot from `timetable`, **preserving historical `records`** via the snapshot fields (`startTime`, `endTime`, `subjectId`, `type`, `room`) in `getSessionsForDate()` step 3.
  - `AttendanceRecord.id` uses a deterministic composite key (`${date}__${slotId}`), preventing duplicate marks for the same class slot on the same date.

---

## 11. Functions Responsible for CRUD Operations

### Persistence Layer (`src/utils/storage.ts`)
- `createDefaultProfile()` — constructs default `UserProfile`
- `createEmptyData()` — constructs empty `AppData`
- `loadAppData()` — reads & parses `localStorage['bunkiq_data_v1']`
- `saveAppData(data)` — serializes & writes `AppData` to `localStorage['bunkiq_data_v1']`
- `exportBackupJSON(data)` — downloads full JSON backup file
- `saveTimetableAttachment(file)` — writes file `ArrayBuffer` + metadata to IndexedDB `bunkiq_attachments_db/files['timetable_reference']`
- `loadTimetableAttachment()` — reads blob from IndexedDB and returns object URL + metadata
- `deleteTimetableAttachment()` — deletes `'timetable_reference'` from IndexedDB

### In-Memory State CRUD (`src/App.tsx`)
| Entity | Create | Read | Update | Delete |
| --- | --- | --- | --- | --- |
| `AppData` | `createEmptyData()`, `buildSampleData()` | `loadAppData()` | `setData` (auto-persisted via `useEffect` -> `saveAppData`) | `onClearAllData` (`deleteTimetableAttachment()` + `createEmptyData()`) |
| `Subject` | `handleAddSubject`, `handleImportTimetable` | `data.subjects` | `handleUpdateSubject` | `handleDeleteSubject` |
| `TimetableSlot` | `handleAddSlots`, `handleImportTimetable` | `data.timetable` | `handleUpdateSlot` | `handleDeleteSlot` |
| `ExtraClass` | `handleAddExtraClass` | `data.extraClasses` | *(none currently)* | `handleDeleteExtraClass` |
| `AttendanceRecord` | `handleMarkSession`, `handleMarkAllPresent` | `data.records`, `getRecordsForSubject()` | `handleMarkSession`, `handleUpdateRecordReason` | `handleClearMark` |
| `Holiday` | `handleAddHoliday` | `data.holidays` | *(none currently)* | `handleDeleteHoliday` |
| `UserProfile` | `createDefaultProfile()` | `data.profile` | `handleUpdateProfile`, `handleToggleTheme` | *(reset via `onClearAllData`)* |
| Attachment Meta | `handleSetAttachmentMeta` | `data.attachmentMeta` | `handleSetAttachmentMeta` | `handleSetAttachmentMeta(null)` |

### Backup Restore & Importers
- `src/components/SettingsView.tsx` — `handleRestoreFile(file)` parses uploaded JSON backup and replaces state via `onImportBackup(parsed)`.
- `src/utils/timetableImport.ts` — `parseTimetableFile(file, existingSubjects)`, `parsePastedText(text, existingSubjects)`, `parseRowsToTimetable(rows, existingSubjects)`.

---

## 12. Existing PWA Architecture (Summary)
- Manifest: `public/manifest.webmanifest` (`display: standalone`, `start_url: /`, `theme_color: #0D9488`).
- Service worker: `public/sw.js` (`CACHE_NAME = 'bunkiq-v1'`, registered only when `import.meta.env.PROD` in `src/main.tsx`).
- Icon: `public/icon.svg` (single SVG icon for `any maskable`; no PNG fallbacks yet).
- Full audit in `docs/PWA_ANALYSIS.md`.

---

## 13. Potential Migration Challenges

1. **Non-UUID string IDs**: Current IDs use `genId()` (`sub_...`, `slot_...`, `extra_...`, `hol_...`) and composite strings (`${date}__${slotId}`). Supabase PostgreSQL tables typically use UUID primary keys — migration needs either a deterministic client-to-UUID mapping table or a `client_id` column during one-time local import.
2. **Orphaned historical attendance records**: Deleting a `Subject` or `TimetableSlot` preserves past `AttendanceRecord` entries with snapshot fields (`startTime`, `endTime`, `subjectId`, `room`, `type`). Using hard `ON DELETE CASCADE` in Postgres would silently erase attendance history unless soft-delete (`deleted_at`) or `ON DELETE SET NULL` is used.
3. **Single monolithic `localStorage` write**: Every keystroke (e.g., typing an absence reason in `TodayView`) triggers `setData` → `useEffect` → full `JSON.stringify(data)` → `localStorage.setItem`. Direct cloud writes per keystroke would flood Supabase — needs debouncing + offline sync queue.
4. **No `deleted_at` / tombstone tracking**: Hard deletes in React state arrays cannot propagate deletions across multiple synced devices without tombstones.
5. **No `updatedAt` on `Subject`, `TimetableSlot`, `ExtraClass`, `Holiday`, `UserProfile`**: Only `AttendanceRecord` currently tracks `updatedAt`. Conflict resolution (e.g., Last-Write-Wins) requires `updated_at` on every synced entity.
6. **JSON backup validation**: `SettingsView.tsx` currently validates only `Array.isArray(parsed.subjects)` when restoring JSON backups. Needs stricter schema validation before syncing restored data to the cloud.
7. **Combined `UserProfile` + settings**: `UserProfile` mixes identity fields (`studentName`, `institution`, `semester`, `rollNumber`) with app settings (`theme`, `defaultTargetPercent`, `excusedCountsAsPresent`, `quickReasons`, `reminderEnabled`, `reminderTime`), which should split cleanly into `profiles` and `user_settings`.
8. **Binary attachment (`timetable_reference`)**: Currently stored as a raw `ArrayBuffer` in IndexedDB with no `user_id` or cloud URL. Needs migration to a private Supabase Storage bucket with signed URLs and local IndexedDB cache.
9. **Sample/demo data pollution**: Users can click **Try Demo Data** (`buildSampleData()`). Cloud migration should prevent accidental overwrite of real cloud records (or require explicit confirmation before uploading demo data).
10. **PDF / static PWA icon gap**: Single SVG icon works on modern Chromium/Android, but older iOS/Play Store/Capacitor builds expect PNG icons (`192x192`, `512x512`).

---

## 14. Recommended Cloud Database Mapping

| Current Local Entity | Target Supabase Table | Notes |
| --- | --- | --- |
| `AppData.profile` (identity fields) | `profiles` | `student_name`, `institution`, `semester`, `roll_number`, `attachment_path`, `attachment_meta` |
| `AppData.profile` (preferences/rules) | `user_settings` | `default_target_percent`, `semester_start`, `semester_end`, `excused_counts_as_present`, `theme`, `quick_reasons`, `reminder_enabled`, `reminder_time` |
| `AppData.subjects[]` | `subjects` | Add `user_id`, UUID `id`, `legacy_id`, `updated_at`, `deleted_at` |
| `AppData.timetable[]` + `AppData.extraClasses[]` | `timetable` | Discriminated by `is_extra` boolean (nullable `day_of_week` for extra classes, nullable `specific_date` for recurring slots), preserving single `slot_id` link |
| `AppData.records` (map values) | `attendance` | Preserve composite unique `(user_id, record_date, timetable_id)` or `(user_id, legacy_key)` + snapshot fields (`start_time`, `end_time`, `class_type`, `room`) |
| `AppData.holidays[]` | `holidays` | Add `user_id`, UUID `id`, `updated_at`, `deleted_at` |
| IndexedDB `timetable_reference` blob | Supabase Storage bucket (`timetables`) | Private bucket path `{user_id}/timetable_reference.<ext>` with local IndexedDB read-through cache |

See `docs/CLOUD_MIGRATION_PLAN.md` for full schemas, RLS policies, and sync design.
