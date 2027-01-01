# BunkIQ — Step 2: Mobile App Experience (PWA, Navigation & Reminders)

## 1. Mobile Navigation Changes

- **Desktop Sidebar (`hidden md:flex`):** Preserved completely intact (`Today`, `Timetable`, `Subjects`, `Calendar`, `PDF Reports`, `Settings`, Sync Status, Install App).
- **Fixed Glass Bottom Navigation (`md:hidden`):** Upgraded in `src/components/Layout.tsx` to match the exact requested hierarchy with `min-h-[48px]` touch targets, `pb-safe` (`env(safe-area-inset-bottom)`), and active state pills:
  - **Home** (`today` — `Home` icon, amber dot when unmarked past classes exist)
  - **Attendance** (`calendar` — `CheckCircle2` icon)
  - **Timetable** (`timetable` — `CalendarRange` icon)
  - **Analytics** (`reports` — `BarChart3` icon)
  - **More** (`MoreHorizontal` icon, rose dot when subjects are at risk) → opens a glass bottom-sheet `<Modal>` containing:
    - **Subjects** (with at-risk count badge)
    - **Holidays & Exams** (opens Calendar & Holidays)
    - **Settings** (reminders, migration, account, backups)
    - **Install BunkIQ App** button (when `beforeinstallprompt` is available)
- **Touch Optimization (`src/index.css`):** Added `touch-action: manipulation` and `-webkit-tap-highlight-color: transparent` to buttons and links for responsive one-handed taps without 300ms delay.
- **App Shortcut Support (`src/App.tsx`):** Reads `?view=` query param (`today`, `timetable`, `subjects`, `calendar`, `reports`, `settings`) so manifest home-screen shortcuts launch straight to the chosen section.

---

## 2. App Icon Assets & Branding

Generated crisp, anti-aliased **real PNG assets** on the premium dark BunkIQ slate canvas (`#0B0F17 → #101B29`) with ambient teal/emerald glow, glowing progress arc, and centered white checkmark:

| Asset | Size | Format | Purpose |
|---|---|---|---|
| `public/icon-192.png` | `192×192` | PNG (`21.7 KB`) | Standard Android/Chrome icon (`any`) |
| `public/icon-512.png` | `512×512` | PNG (`62.4 KB`) | High-res install / splash icon (`any`) |
| `public/icon-maskable-512.png` | `512×512` | PNG (`59.8 KB`) | Android adaptive maskable icon (`maskable`, 68% safe-zone scale) |
| `public/apple-touch-icon.png` | `180×180` | PNG (`19.3 KB`) | Opaque iOS home-screen icon (zero border artifact) |
| `public/icon.svg` | Vector | SVG | Updated to match dark BunkIQ brand identity |

All PNG icons were visually verified after generation.

---

## 3. PWA Manifest, Meta Tags & Service Worker

### `public/manifest.webmanifest`
- `name`: `"BunkIQ"`, `short_name`: `"BunkIQ"`, `id`: `"/"`, `start_url`: `"/"`, `scope`: `"/"`
- `display`: `"standalone"`
- `background_color`: `"#0B0F17"`, `theme_color`: `"#0B0F17"`, `orientation`: `"portrait-primary"`
- `icons`: `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `icon.svg`
- `shortcuts`: **Today's Attendance** (`/?view=today`), **Timetable** (`/?view=timetable`), **Analytics & PDF** (`/?view=reports`)

### `index.html`
- `viewport-fit=cover` for notched phones
- Dual `theme-color` meta tags (`#0B0F17` dark / `#F8FAFC` light)
- `mobile-web-app-capable`, `apple-mobile-web-app-capable`, `apple-mobile-web-app-status-bar-style="black-translucent"`, `apple-mobile-web-app-title="BunkIQ"`
- `apple-touch-icon` (`180×180` PNG) and `icon-192.png` links
- Instant inline launch background CSS (`#F8FAFC` light / `#0B0F17` dark) to avoid white flash on cold standalone launch

### `public/sw.js`
- Bumped cache version to **`bunkiq-v2`** and cached all new PNG icons + app shell.
- Continues to **skip non-GET and cross-origin requests** so private Supabase Auth, PostgREST, and signed Storage URLs are **never** cached.

---

## 4. Attendance Reminders (Browser Notification API)

Uses existing `profile.reminderEnabled` and `profile.reminderTime` fields (persisted in `public.user_settings` when in cloud mode — **zero DB schema changes**).

### Created
- `src/services/reminderService.ts` — Pure helpers (`isNotificationSupported`, `getNotificationPermission`, `isIosNonStandalone`, `isReminderTimeFormatValid`, `shouldFireDailyReminder`, `requestReminderPermission`, `showBrowserNotification` with `ServiceWorkerRegistration.showNotification` fallback for Android Chrome).
- `src/hooks/useReminders.ts` — Checks every 60 seconds (and on `visibilitychange`) while app/tab is open; fires **at most once per calendar day** when `currentHHmm >= reminderTime` and `unmarkedTodayCount > 0`. Scopes duplicate-prevention key per user (`bunkiq_last_reminder_date__<scopeKey>`).

### Settings UI (`src/components/SettingsView.tsx`)
- Enable/disable toggle (requests `Notification.requestPermission()` **only** when the user explicitly turns reminders ON).
- Custom `HH:mm` time picker (`min-h-[52px]` touch target).
- Live permission badge (`Permission Granted`, `Blocked in Browser`, `Not Requested`, `Unsupported`).
- **Test** notification button.
- iOS Safari non-standalone hint (Add to Home Screen required on iOS 16.4+).
- Clear limitation note: browser reminders run while the app/tab is open or active in the background; guaranteed alerts when completely closed require native mobile packaging or server push.

---

## 5. Installation Instructions

- **Android Chrome:** Open BunkIQ over HTTPS (or localhost) → tap **Install App** button (or Chrome menu `⋮ → Install app` / `Add to Home screen`).
- **iPhone / iPad Safari:** Open BunkIQ → tap **Share** (`□↑`) → **Add to Home Screen** → **Add** (launches in `standalone` mode with `apple-touch-icon.png`).
- **Desktop Chrome / Edge:** Click the install icon in the address bar or **Install App** in the sidebar.

---

## 6. Verification Results

### Automated Checks (Executed & Passed)
- **TypeScript (`npx tsc --noEmit`)**: **Passed (`TSC_OK`, 0 errors)**.
- **Production Build (`npm run build`)**: **Passed (`BUILD_OK`, `2,334` modules transformed, built in `5.34s`)**.
- **All 5 Unit Test Suites Passed:**
  - `PWA_AND_REMINDER_UNIT_CHECKS_PASSED (3/3 groups)` (time validation, duplicate-per-day suppression, manifest integrity, all referenced icons exist on disk)
  - `ATTENDANCE_MATH_UNIT_CHECKS_PASSED (9/9 groups)`
  - `SYNC_QUEUE_UNIT_CHECKS_PASSED (9/9 groups)`
  - `MIGRATION_UNIT_CHECKS_PASSED (10/10 groups, 5000-record stress check OK)`
  - `FILE_STORAGE_UNIT_CHECKS_PASSED (6/6 groups)`

### Manual / Device Tests (Not Executed in This Environment)
Chrome remote debugging (`DevToolsActivePort`) and physical Android/iPhone devices are unavailable here. The following remain manual verification items:
1. Install BunkIQ on **Android Chrome** and verify standalone launch, adaptive icon mask, splash screen, and shortcuts.
2. Add BunkIQ to Home Screen on **iPhone Safari** and verify `apple-touch-icon.png`, safe-area padding, and status bar.
3. Verify **Desktop Chrome** install prompt and standalone window.
4. Spot-check `320×568`, `375×667`, `390×844`, `430×932`, `768×1024`, `1024×768`, `1366×768` viewports in both light and dark modes (zero overflow, bottom nav clear of content, More sheet smooth).
5. Test offline startup, offline attendance marking, reconnect auto-sync, reminder permission prompt, **Test** notification, file upload, logout, and account switching.

---

## 7. Data Preservation & Phase Boundary

- `localStorage['bunkiq_data_v1']`, `bunkiq_attachments_db`, `bunkiq_offline_sync_db`, and all Supabase tables/attachments remain completely untouched.
- No Vercel deployment, no Play Store / App Store publishing, no framework rewrite, no backend push service, no DB schema changes, and no git push performed.
