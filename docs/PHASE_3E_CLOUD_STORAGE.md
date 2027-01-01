# BunkIQ — Phase 3E: Cloud File Storage & Attachment Synchronization

## 1. Storage Architecture

Phase 3E connects BunkIQ's timetable reference attachment directly to the existing **private** Supabase Storage bucket `timetables` (project `jnuyfhqhagfoxobkioor`) while preserving offline access via IndexedDB `bunkiq_attachments_db`.

```text
TimetableView → TimetableAttachmentPanel → useFileStorage()
  │
  ├─► 1. validateAttachmentFile()  (PDF/PNG/JPG/JPEG/WEBP/GIF, <= 10 MB, MIME+ext match)
  ├─► 2. Save local buffer FIRST   → IndexedDB bunkiq_attachments_db / files / timetable_reference
  │       └─ Instant offline preview via Blob URL
  ├─► 3. Online?
  │       ├─ YES → fileService.{uploadTimetableFile | replaceTimetableFile}()
  │       │          ├─ Upload to private bucket: timetables/{auth_user_id}/{uniqueToken}_{safeName}
  │       │          ├─ Save pointer: public.profiles.{attachment_path, attachment_meta}
  │       │          ├─ Verify persisted DB pointer (rollback new object on failure)
  │       │          ├─ Delete old cloud object ONLY after new reference verified
  │       │          └─ Generate 1-hour signed URL for private preview
  │       └─ NO  → Persist pending job metadata in localStorage['bunkiq_pending_attachment_v1__<userId>']
  │                  └─ Automatically flush on 'online' event / startup / manual Retry
  └─► Cross-device open → Fetch profiles.{attachment_path, attachment_meta} → Create signed URL
```

---

## 2. Live Bucket Configuration (Verified)

Queried directly from `storage.buckets` and `pg_policies`:
- **Bucket ID / Name:** `timetables`
- **Public:** `false` (strictly private — zero `getPublicUrl()` calls anywhere in `src/`)
- **Max File Size:** `10,485,760` bytes (`10 MB`)
- **Allowed MIME Types:** `image/jpeg`, `image/png`, `image/webp`, `image/gif`, `application/pdf`
- **Storage RLS Policies (`storage.objects`):**
  - `timetables_storage_select_own` (`SELECT`, `authenticated`)
  - `timetables_storage_insert_own` (`INSERT`, `authenticated`)
  - `timetables_storage_update_own` (`UPDATE`, `authenticated`)
  - `timetables_storage_delete_own` (`DELETE`, `authenticated`)
  - All enforce `bucket_id = 'timetables' AND (storage.foldername(name))[1] = (select auth.uid())::text`.

---

## 3. Files Created & Modified

### Created
- `src/services/fileValidation.ts` — Pure validation, filename sanitization, path-traversal protection, ownership checks, duplicate-prevention signature, signed URL expiry check, and byte formatter.
- `src/services/fileService.ts` — Supabase Storage client wrapper implementing `getCloudAttachmentRecord`, `uploadTimetableFile`, `replaceTimetableFile` (safe 5-step flow), `createSignedAttachmentUrl`, `downloadCloudAttachment`, and `deleteTimetableFile`.
- `src/hooks/useFileStorage.ts` — Offline-first React hook managing IndexedDB hydration, cloud metadata sync, signed URL auto-refresh, drag-and-drop upload/replace/delete, offline pending job queue, duplicate prevention, account-switch state reset, and retry logic.
- `src/components/timetable/TimetableAttachmentPanel.tsx` — Responsive glassmorphic upload/preview panel with drag-and-drop, browse files, upload progress bar, status badges (`Local Only`, `Private Bucket`, `Pending Upload`, `Uploading`, `Synced to Cloud`, `Upload Failed`), image zoom, PDF preview, download, refresh URL, replace, retry, and delete.
- `docs/PHASE_3E_CLOUD_STORAGE.md` — This document.

### Modified
- `src/components/TimetableView.tsx` — Replaced the raw local-only photo/PDF panel with `<TimetableAttachmentPanel />` backed by `useFileStorage`.
- `src/App.tsx` — Passed `userId={auth.user?.id ?? null}` and `isCloudMode={isCloudMode}` into `<TimetableView />`.

---

## 4. Upload Validation & Path Security

- Rejects empty files (`size <= 0`) and files over `10 MB` (`10,485,760` bytes).
- Requires MIME type in `['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf']`.
- Requires filename extension to match the declared MIME type (blocks spoofing such as `malware.exe` typed as `image/png` or `evil.html` typed as `application/pdf`).
- Sanitizes filenames (`sanitizeAttachmentFilename`) by stripping directories, blocking `..` traversal, replacing unsafe characters with `_`, and truncating stems to `64` chars.
- Constructs immutable unique paths: `{authenticated_user_id}/{timestamp}_{random}_{sanitizedName}`.
- `isPathOwnedByUser()` rejects `..`, `\`, null bytes, leading `/`, nested subfolders, and any prefix other than the authenticated user's UUID.

---

## 5. Private Signed URLs

- Signed URLs are generated with `SIGNED_URL_TTL_SECONDS = 3600` (1 hour) via `storage.from('timetables').createSignedUrl(path, 3600)` **only after** verifying `isPathOwnedByUser(path, userId)`.
- Manual **Refresh URL** button lets users regenerate a fresh signed URL anytime.
- `handlePreviewLoadError()` automatically refreshes the signed URL once if an `<img>` or `<iframe>` fails to load due to expiry.
- Authenticated downloads use `storage.from('timetables').download(path)` (falling back to the cached local Blob URL when offline).

---

## 6. Offline Upload Queue & Retry Mechanism

- Local binary record `{ buffer, type, name, size }` remains safely stored in **IndexedDB `bunkiq_attachments_db`** (`files` store, key `timetable_reference`) — exact existing schema preserved.
- Pending upload/delete job metadata is persisted per user in `localStorage['bunkiq_pending_attachment_v1__<userId>']`.
- When offline:
  - File saves immediately to IndexedDB for uninterrupted offline preview.
  - Pending job tracks `op` (`'upload' | 'delete'`), `signature` (`name|size|type` for duplicate prevention), `oldCloudPath`, `status`, `attempts`, and `lastError`.
- On browser `online` event, startup, or manual **Retry** click, `flushPendingJob()` reads the buffered file from IndexedDB and uploads/replaces/deletes via `fileService`.
- Switching accounts resets in-memory cloud state immediately and never uploads another user's pending file (`job.userId === activeUserId`).

---

## 7. Replace & Delete Safety

### Replace (`replaceTimetableFile`)
1. Validate new file and resolve authenticated `userId`.
2. Upload new file to a brand-new unique path (`upsert: false`).
3. Update `public.profiles.{attachment_path, attachment_meta}` to the new path.
4. **Re-read & verify** `profiles.attachment_path === newPath`. If DB update or verification fails, delete the newly uploaded file and leave the old valid copy intact.
5. Delete `oldPath` **only after** verification succeeds (partial cleanup failure returns a non-fatal warning).

### Delete (`deleteTimetableFile`)
1. Verify `isPathOwnedByUser(storagePath, userId)`.
2. Clear `public.profiles.{attachment_path: null, attachment_meta: null}` **first** so no dangling DB pointer remains.
3. Delete the object from Supabase Storage (returns a non-fatal warning if cleanup fails).

---

## 8. Verification Results

### Automated Checks (Executed)
- **TypeScript (`npx tsc --noEmit`)**: **Passed** (`TSC_OK`, 0 errors).
- **Production Build (`npm run build` / `tsc -b && vite build`)**: **Passed** (`BUILD_OK`, `2,331` modules transformed, built in `8.38s`).
- **Unit Tests (`run_file_storage_tests.cjs` via `esbuild` + `node`)**: **Passed** (`FILE_STORAGE_UNIT_CHECKS_PASSED (6/6 groups)`):
  1. Bucket constants & allowed MIME types match live `timetables` bucket.
  2. Valid PDF, PNG, JPG, JPEG, WEBP, GIF, and exact 10 MB files accepted.
  3. Empty file, `> 10 MB`, `image/svg+xml`, `text/html`, and mismatched extensions (`spoof.exe` / `spoof.html`) rejected.
  4. Filename sanitization strips paths & traversal (`../../etc/passwd.pdf` → `passwd.pdf`).
  5. Storage path construction & strict ownership validation (`cross-account`, `..`, leading `/`, `\`, nested folders, empty filename rejected).
  6. Duplicate-prevention signature normalization, signed URL expiry detection, and byte formatting.
- **Security & Privacy Checks**:
  - `.env.local` ignored (`.gitignore:27:*.local`) and `BunkIQ_BACKUP/` ignored (`.gitignore:31:BunkIQ_BACKUP/`).
  - Secret scan across `src/`: **0 secrets found** (only defensive checks in `src/lib/supabase.ts:26-27`).
  - `getPublicUrl` scan across `src/` & `supabase/`: **0 occurrences** (strictly private signed URLs).
  - Live Supabase query verified `timetables` bucket has `public: false`, `file_size_limit: 10485760`, and all 4 owner-only RLS policies on `storage.objects`.

### Manual / Browser & Cross-Device Tests (Not Automated — Chrome Remote Debugging Unavailable)
1. Upload a valid PDF and a valid image via drag-and-drop and Browse.
2. Verify files `> 10 MB` and unsupported types show clear validation errors without overwriting the existing attachment.
3. Preview PDF (including Open in new tab) and image (Zoom In / Zoom Out).
4. Click **Download** and confirm the file downloads cleanly.
5. **Replace** the file and verify the old cloud object is deleted only after the new pointer is saved.
6. **Delete** the file and confirm both DB reference and cloud object are cleared.
7. Test expired signed URL refresh (manually or via **Refresh URL** button).
8. Disconnect network (DevTools Offline), replace/upload a file, confirm `Pending Upload (Offline)` + local preview works, reconnect, and verify automatic upload finishes.
9. Open BunkIQ on a second device/browser with the same account → verify PDF/image preview & download work.
10. Sign in with a second account → verify zero access to the first account's attachment.
11. Confirm `bunkiq_attachments_db` (`files` / `timetable_reference`) remains intact in DevTools → Application.

---

## 9. Known Limitations & Phase Boundary

- Supabase JS `storage.upload()` does not emit fine-grained byte-level XHR progress events, so the progress bar uses deterministic milestone stages (`10% → 30% → 65%/75% → 82% → 100%`).
- Pending offline uploads persist metadata in `localStorage` and rely on the existing single-slot `bunkiq_attachments_db` key (`timetable_reference`) for the file bytes; closing the browser before reconnection keeps the file queued until the app is opened again while online.
- **Phase Boundary Respected:** No Vercel deployment, no Capacitor packaging, no unrelated UI redesign, no database schema changes, no migration reruns, and bucket remains strictly private.
