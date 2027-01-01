# BunkIQ — Step 3: Deployment & Production Launch Guide

**Project:** BunkIQ  
**GitHub Repository:** `https://github.com/dheemanthmkhandke/BunkIQ` (`main` → `origin/main`)  
**Supabase Project:** `jnuyfhqhagfoxobkioor` (`https://jnuyfhqhagfoxobkioor.supabase.co`)  
**Deployment Status:** **Prepared — awaiting user approval to push to GitHub & deploy on Vercel** (no live URL exists yet).

---

## 1. Deployment Architecture

```text
GitHub (dheemanthmkhandke/BunkIQ, branch: main)
  │
  ▼  (Vercel Git Integration — HTTPS)
Vercel Hosting (Framework: Vite · Build: npm run build · Output: dist)
  ├─ SPA fallback rewrite (vercel.json)
  ├─ Hardened security headers (nosniff, SAMEORIGIN, Referrer-Policy, Permissions-Policy)
  ├─ PWA cache headers (sw.js no-cache, manifest.webmanifest, immutable /assets/*)
  │
  ▼  (Public publishable key only — RLS enforced)
Supabase (jnuyfhqhagfoxobkioor)
  ├─ Auth (Email/Password + Redirect URLs)
  ├─ PostgreSQL (6 RLS-enabled tables)
  └─ Storage (private bucket: timetables, 10 MB, signed URLs)
```

---

## 2. Vercel Configuration (`vercel.json`)

Created `vercel.json` at repository root:
- **Framework:** `vite`
- **Install Command:** `npm install`
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **SPA Rewrite:** routes non-asset paths (including `/reset-password` and `/?view=...`) to `/index.html` so deep links and refreshes never return `404`.
- **Headers:**
  - All routes: `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN` (allows same-origin PDF iframe previews), `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`
  - `/sw.js`: `Cache-Control: no-cache, no-store, must-revalidate`, `Service-Worker-Allowed: /`
  - `/manifest.webmanifest`: `Content-Type: application/manifest+json; charset=utf-8`, `Cache-Control: public, max-age=0, must-revalidate`
  - `/assets/*`: `Cache-Control: public, max-age=31536000, immutable`

Keep the default `*.vercel.app` domain initially (no custom domain purchased/configured).

---

## 3. Environment Variables (Set in Vercel Dashboard)

In **Vercel → Project Settings → Environment Variables** (enable for **Production** and **Preview**):

| Variable Name | Value |
|---|---|
| `VITE_SUPABASE_URL` | `https://jnuyfhqhagfoxobkioor.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | `<copy from your local .env.local — NEVER paste secret/service_role keys>` |

> Never commit `.env`, `.env.local`, or `.env.production.local`. All three are verified ignored by `.gitignore`.

---

## 4. Supabase Authentication URL Configuration

After Vercel assigns the real `https://<your-app>.vercel.app` URL:

1. Open **Supabase Dashboard → Project `jnuyfhqhagfoxobkioor` → Authentication → URL Configuration**.
2. Set **Site URL** to: `https://<your-app>.vercel.app`
3. Add to **Redirect URLs** (keep localhost entries!):
   - `https://<your-app>.vercel.app/**`
   - `http://localhost:5173/**`
   - `http://localhost:4173/**`
4. (Recommended from Step 1 audit) Open **Authentication → Password Security** and enable **Leaked Password Protection**.

---

## 5. GitHub Push Commands (Requires Your Approval)

Nothing has been committed or pushed yet. Review `git status` and approve before running:

```bash
git status
git add .gitignore index.html package.json package-lock.json vercel.json .env.example public/ src/ supabase/ docs/
git status   # double-check .env.local and BunkIQ_BACKUP/ are NOT staged
git commit -m "Complete BunkIQ cloud auth, offline sync, migration, storage, audit, PWA & Vercel config"
git push origin main
```

---

## 6. Pre-Deployment Verification Results

### Automated Checks (Executed)
- **TypeScript (`npx tsc --noEmit`):** **Passed (`TSC_OK`, 0 errors)**.
- **Production Build (`npm run build`):** **Passed (`BUILD_OK`, `2,334` modules transformed, `5.34s`)**.
- **`dist/` Output Verified:** `index.html`, `manifest.webmanifest`, `sw.js`, `icon.svg`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `apple-touch-icon.png`, and `assets/` all present.
- **`dist/` Security Scan:** Confirmed matches for `sb_secret_` and `getPublicUrl` exist **only** inside `@supabase/supabase-js` / `@supabase/storage-js` library definitions — zero exposed secrets and zero `getPublicUrl` calls in BunkIQ code.
- **Git Ignore Verification:** `.env`, `.env.local`, `.env.production.local`, `node_modules/`, `dist/`, and `BunkIQ_BACKUP/` all confirmed ignored.
- **Supabase Production State (Verified in Step 1):** All 6 tables have `rls_enabled: true`; `timetables` bucket is `public: false` (`10 MB` limit, 4 owner-only policies).

### Live Deployment & Browser Tests (Pending Actual Vercel Deploy)
Not executed yet because GitHub push and Vercel deployment require your explicit approval & authorization. Once live, verify all 18 items:
1. Homepage loads over HTTPS
2. Registration & email verification redirect to live URL
3. Login / Logout / session persistence on refresh
4. Dashboard & deep link refresh (`/?view=timetable`, `/reset-password` → no 404)
5. Subject CRUD, Timetable CRUD, Attendance marking & calculations
6. Cloud sync across refresh / second device
7. Offline attendance + reconnect auto-sync
8. PDF Reports (complete + single subject)
9. Private Storage PDF/image upload, preview, download, replace, delete, signed URL refresh
10. Account isolation (second account sees zero cross-account data/files)
11. Mobile bottom navigation (`Home`, `Attendance`, `Timetable`, `Analytics`, `More`)
12. PWA manifest, Service Worker (`bunkiq-v2`), icons, and standalone launch

---

## 7. Mobile Installation Instructions (After Vercel URL Is Live)

### Android (Chrome)
1. Open the live `https://<your-app>.vercel.app` URL in Chrome.
2. Tap the **Install App** button inside BunkIQ (or Chrome menu `⋮` → **Install app** / **Add to Home screen**).
3. Confirm installation — launches standalone with the dark BunkIQ adaptive icon and shortcuts.

### iPhone / iPad (Safari)
> Note: iOS Safari does **not** display Android's automatic `beforeinstallprompt` install banner.
1. Open the live `https://<your-app>.vercel.app` URL in **Safari**.
2. Tap the **Share** button (`□↑`).
3. Scroll and tap **Add to Home Screen**.
4. Tap **Add** — launches standalone with `apple-touch-icon.png`.

---

## 8. Known Limitations

- Vercel CLI is not installed in this environment, and no deployment URL exists yet until you approve pushing to GitHub and connecting/deploying on Vercel.
- Browser-based daily attendance reminders fire while the app/tab is open or running in the background; guaranteed alerts when completely closed require native packaging or server push.
- `auth_leaked_password_protection` warning remains disabled until toggled on in Supabase Dashboard.
- All local and cloud user data remains untouched; zero schema changes or migration reruns were performed.
