# BunkIQ — Phase 3A Authentication Documentation

> **Phase Scope:** Authentication only (Registration, Email Verification, Login, Forgot Password, Password Reset, Logout, Protected Dashboard, Session Persistence).  
> **Out of Scope (Phase 3B+):** Cloud attendance sync, offline sync queue, local-to-cloud data migration, Realtime subscriptions, cloud attachment uploads, Vercel deployment, and Capacitor packaging.

---

## 1. Authentication Architecture

```mermaid
flowchart TD
  App["src/App.tsx"] --> Hook["useAuth() (src/hooks/useAuth.ts)"]
  Hook --> Svc["authService.ts (src/services/authService.ts)"]
  Svc --> Supa["supabase client (src/lib/supabase.ts)"]
  Supa --> Auth["Supabase Auth (jnuyfhqhagfoxobkioor)"]
  Auth --> Trigger["public.handle_new_user() trigger"]
  Trigger --> Profiles["public.profiles + public.user_settings"]
```

- **Auth Gate (`src/App.tsx`):**
  - When `isSupabaseConfigured` is **`true`**:
    - While restoring session (`loading === true`), displays frosted loading splash inside `<AuthShell />`.
    - When `isRecovery === true` (`PASSWORD_RECOVERY` event or `type=recovery` URL hash/query), renders `<ResetPassword />`.
    - When `!auth.user`, renders `<Login />`, `<Register />`, or `<ForgotPassword />`.
    - When authenticated (`auth.user` exists), renders the existing BunkIQ dashboard **unchanged**.
  - When `isSupabaseConfigured` is **`false`**:
    - Existing local-only mode runs identically with no login screen.
- **Session Persistence:** Managed by Supabase JS SDK (`persistSession: true`, `autoRefreshToken: true`, `detectSessionInUrl: true` in `src/lib/supabase.ts`).
- **Local Data Preservation:**
  - `signOutUser()` uses `supabase.auth.signOut({ scope: 'local' })`, clearing only auth session tokens.
  - `bunkiq_data_v1` (`localStorage`) and `bunkiq_attachments_db` (`IndexedDB`) are **never** deleted, modified, or auto-migrated.

---

## 2. Files Created & Modified

### Created
- `src/services/authService.ts` — Centralized Supabase Auth wrapper (`getCurrentSession`, `subscribeToAuthChanges`, `signUpWithEmail`, `signInWithEmail`, `signOutUser`, `sendPasswordRecoveryEmail`, `updateAccountPassword`), input validators (`isValidEmail`), `getPasswordStrength()`, and friendly error mapper (`mapAuthError()`).
- `src/hooks/useAuth.ts` — Shared React hook managing `user`, `session`, `loading`, `isRecovery`, `error`, and auth actions; keeps `<ResetPassword />` open until the user acknowledges the confirmation card.
- `src/components/auth/AuthShell.tsx` — Dark glassmorphism shell matching BunkIQ's ambient light canvas, logo, dot matrix, alert banners, and input/button tokens.
- `src/components/auth/Login.tsx` — Email/password login, show/hide password toggle, loading state, friendly errors, links to Register & Forgot Password.
- `src/components/auth/Register.tsx` — Full name, email, password, confirm password, live 4-segment strength meter + requirement checklist, validation, and **Registration Complete / Verify your email** screen.
- `src/components/auth/ForgotPassword.tsx` — Email input, `resetPasswordForEmail()` call, confirmation view.
- `src/components/auth/ResetPassword.tsx` — New password + confirmation, strength meter, `updateUser({ password })`, **You’re all set** screen.
- `supabase/migrations/004_profile_metadata_trigger.sql` — Updates `public.handle_new_user()` (also applied live to `jnuyfhqhagfoxobkioor`) to copy display-only `full_name` metadata into `profiles.student_name` on signup (never used for authorization/RLS).
- `docs/PHASE_3A_AUTHENTICATION.md` — This document.

### Modified
- `src/App.tsx` — Added `useAuth()` hook, auth gate (only when Supabase is configured), and passed account props to `SettingsView`.
- `src/components/SettingsView.tsx` — Added minimal **Account & Sign Out** card (visible only when signed in via Supabase Auth).
- `.gitignore` — Added `BunkIQ_BACKUP/` so the local backup folder stays excluded from Git.

### Untouched
- `src/utils/attendance.ts`, `src/utils/storage.ts`, `src/utils/pdfCharts.ts`, `src/utils/pdfReport.ts`, `src/utils/timetableImport.ts`, `public/manifest.webmanifest`, `public/sw.js`, `public/icon.svg`, `src/main.tsx`, and all dashboard views (`TodayView`, `TimetableView`, `SubjectsView`, `CalendarView`, `ReportsView`, `Layout`, `ProgressRing`).

---

## 3. Supabase Configuration

- **Project:** `BunkIQ` (`jnuyfhqhagfoxobkioor`)
- **URL:** `https://jnuyfhqhagfoxobkioor.supabase.co`
- **Environment variables (`.env.local`, gitignored):** `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`
- **Database trigger (`public.handle_new_user()`):**
  - Updated live on `jnuyfhqhagfoxobkioor` with `SECURITY DEFINER`, `SET search_path = ''`, and `REVOKE EXECUTE ... FROM public, anon, authenticated`.
  - Automatically creates exactly one row in `public.profiles` (with `student_name` populated from `full_name` display metadata) and one row in `public.user_settings` (`ON CONFLICT DO NOTHING`) — zero duplicate profile inserts from client code.

---

## 4. Workflows

### Registration & Email Verification
1. User enters full name, email, password (8+ chars, strength meter displayed), and confirms password.
2. `signUpWithEmail()` calls `supabase.auth.signUp({ email, password, options: { data: { full_name }, emailRedirectTo: window.location.origin } })`.
3. Checks `data.user.identities.length === 0` to surface a friendly duplicate-email error when email enumeration protection is enabled.
4. Shows **Verify your email** screen (if `Confirm email` is enabled in Supabase Auth) or ready screen (if disabled).
5. Clicking the emailed verification link redirects back to `window.location.origin`, confirming the email.

### Login & Session Persistence
1. `signInWithEmail()` calls `supabase.auth.signInWithPassword({ email, password })`.
2. On success, `onAuthStateChange('SIGNED_IN', session)` updates shared state and unlocks the dashboard.
3. On page refresh, `getCurrentSession()` restores the persisted session and refreshes tokens automatically.

### Password Recovery & Reset
1. User submits email in `<ForgotPassword />` → `supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin })`.
2. Clicking the recovery link opens BunkIQ with `type=recovery` (handled by `PASSWORD_RECOVERY` event and initial URL hash check).
3. `<ResetPassword />` updates the password via `supabase.auth.updateUser({ password })`, clears URL recovery tokens via `window.history.replaceState`, and displays the confirmation card until the user clicks **Open Dashboard**.

### Logout
1. Clicking **Sign Out** in **Settings** calls `supabase.auth.signOut({ scope: 'local' })`.
2. React clears `session`/`user` state and returns to `<Login />`.
3. `bunkiq_data_v1` and `bunkiq_attachments_db` remain untouched.

---

## 5. Testing Results

### Automated Checks (Executed)
| Check | Result |
| --- | :---: |
| `npx tsc --noEmit` | **PASS** (0 errors) |
| `npm run build` | **PASS** (2,312 modules transformed, 5.48s) |
| `authService.ts` pure helper unit tests (`isValidEmail`, `getPasswordStrength`, `mapAuthError`) | **PASS** (`AUTH_UNIT_CHECKS_PASSED`; caught & fixed string-input branch in `mapAuthError`) |
| `.env.local` & `BunkIQ_BACKUP/` gitignore checks | **PASS** (both ignored) |
| Secret scan (`src`, `docs`, `supabase`) | **PASS** (only defensive checks for `service_role` / `sb_secret_` inside `src/lib/supabase.ts`) |
| Live DB trigger check (`public.handle_new_user`) | **PASS** (updated & verified on `jnuyfhqhagfoxobkioor`) |

### Manual Browser / Email Tests (Required by You)
Interactive Chrome automation was unavailable in this environment (`DevToolsActivePort` not enabled) and real email delivery requires your inbox. Please verify manually in **http://localhost:5173** (restart `npm run dev` once after editing `.env.local`!):

1. New user registration + strength meter + validation
2. Email verification link click from inbox
3. Successful login + show/hide password toggle
4. Incorrect password error message
5. Forgot password email delivery
6. Clicking reset link → `<ResetPassword />` → updating password
7. Logout from **Settings → Sign Out**
8. Session persistence after refreshing the browser
9. Protected dashboard redirect when signed out
10. Existing local data (`bunkiq_data_v1` & `bunkiq_attachments_db`) intact after login & logout
11. Responsive layout on mobile viewport & desktop
12. Offline/network failure error messaging

---

## 6. Required Manual Supabase Dashboard Configuration

1. **Authentication → URL Configuration**:
   - **Site URL:** `http://localhost:5173` (update to your Vercel production URL later).
   - **Redirect URLs:** Add `http://localhost:5173/**` (and later `https://your-app.vercel.app/**`).
2. **Authentication → Providers → Email**:
   - Keep **Confirm email** enabled if you want email verification before login.
3. **Restricting public signups after creating your personal account**:
   - Once you have registered and verified your own account, go to **Supabase Dashboard → Authentication → Providers → Email** (or **Authentication → Sign In / Providers**) and disable **"Allow new users to sign up"** (toggle off signups). Existing users can still log in and reset passwords, while strangers cannot create new accounts!
4. **Restart Vite dev server** if it was started before you updated `.env.local` so Vite picks up your publishable key.

---

## 7. Known Limitations (Phase 3A)
- Cloud sync of attendance/subjects/timetable/holidays is **not** connected yet (Phase 3B). Local data remains strictly on-device until Phase 3B migration.
- Auth UI screens follow a dark glass theme by design (matching the prompt's dark premium spec) independent of the dashboard's light/dark toggle.
- Custom SMTP is not configured on Supabase by default; default Supabase email sender has low hourly rate limits (fine for a single personal account).
- Because `handle_new_user()` was applied via `execute_sql`, `supabase_migrations.schema_migrations` does not track `004_profile_metadata_trigger.sql` automatically.
