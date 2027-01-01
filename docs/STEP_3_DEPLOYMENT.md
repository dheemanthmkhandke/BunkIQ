# BunkIQ — Step 3: Deployment & Production Launch Guide

**Project:** BunkIQ  
**GitHub Repository:** `https://github.com/dheemanthmkhandke/BunkIQ` (`main` → `origin/main` @ `f9446ac`)  
**Supabase Project:** `jnuyfhqhagfoxobkioor` (`https://jnuyfhqhagfoxobkioor.supabase.co`)  
**Vercel Project:** `bunkiq` (`prj_v40ky1qk0FAbsEac9feiqoy9DJas`, team: `dheemanth4`)  
**Deployment ID:** `dpl_HdRqLdA3TtxChccv61uVG9JCujZh` (`state: READY`, region: `iad1`)  
**Production URL:** `https://bunkiq-xi.vercel.app`  
**Deployment Status:** **Live & HTTP-verified** (manual Auth redirect update & browser/mobile QA remain).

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

## 4. Supabase Authentication URL Configuration (Manual Action Required)

Update **Supabase Dashboard → Project `jnuyfhqhagfoxobkioor` → Authentication → URL Configuration** with the actual live Vercel URL:

1. Set **Site URL** to: `https://bunkiq-xi.vercel.app`
2. Add to **Redirect URLs** (keep localhost entries!):
   - `https://bunkiq-xi.vercel.app/**`
   - `https://bunkiq-dheemanth4.vercel.app/**`
   - `http://localhost:5173/**`
   - `http://localhost:4173/**`
3. (Recommended from Step 1 audit) Open **Authentication → Password Security** and enable **Leaked Password Protection**.

---

## 5. GitHub Status (Completed)

Committed and pushed cleanly to `origin/main`:
- **Commit:** `f9446ac` (`c3f334f..f9446ac`, 69 files changed)
- Verified `.env.local`, `.env`, `.env.production.local`, `node_modules/`, `dist/`, and `BunkIQ_BACKUP/` were **not** staged or committed.
- **Note on Auto-Deploy:** The production deploy was created from `f9446ac` via Vercel's API (`create_deployment`). Connecting the GitHub app inside Vercel Dashboard → Project `bunkiq` → Settings → Git will enable automatic deploys on future pushes to `main`.

---

## 6. Live Verification Results

### Automated Checks (Executed & Passed)
- **TypeScript (`npx tsc --noEmit`):** **Passed (`TSC_OK`, 0 errors)**.
- **Production Build (`npm run build`):** **Passed (`BUILD_OK`, `2,334` modules transformed, `5.34s`)**.
- **Vercel Deployment (`dpl_HdRqLdA3TtxChccv61uVG9JCujZh`):** **`READY`** (aliases: `bunkiq-xi.vercel.app`, `bunkiq-dheemanth4.vercel.app`, `bunkiq-git-main-dheemanth4.vercel.app`).
- **Live HTTPS Endpoint Checks (`https://bunkiq-xi.vercel.app`):**
  - `/` → `200 OK` (`text/html; charset=utf-8`, title: `BunkIQ — Personal Attendance Tracker`)
  - `/reset-password` → `200 OK` (SPA fallback rewrite working, no 404)
  - `/?view=timetable` → `200 OK` (shortcut deep link working)
  - `/manifest.webmanifest` → `200 OK` (`application/manifest+json; charset=utf-8`, valid JSON, 4 icons, 3 shortcuts)
  - `/sw.js` → `200 OK` (`application/javascript; charset=utf-8`, `Cache-Control: no-cache, no-store, must-revalidate`, `Service-Worker-Allowed: /`, contains `bunkiq-v2`)
  - `/icon-192.png`, `/icon-512.png`, `/icon-maskable-512.png`, `/apple-touch-icon.png` → all `200 OK` (`image/png`)
  - `/assets/index-eboJ-WG1.js` → `200 OK` (`Cache-Control: public, max-age=31536000, immutable`)
- **Live Security Headers Verified:**
  - `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`
  - `X-Content-Type-Options: nosniff`
  - `X-Frame-Options: SAMEORIGIN`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - `Permissions-Policy: camera=(), microphone=(), geolocation=()`
- **Live JS Bundle Sanity & Secret Check:**
  - Contains `https://jnuyfhqhagfoxobkioor.supabase.co`: `True`
  - Contains public `sb_publishable_` key prefix: `True`
  - Contains `service_role` JWT: `False`
- **Git Ignore Verification:** `.env`, `.env.local`, `.env.production.local`, `node_modules/`, `dist/`, and `BunkIQ_BACKUP/` all confirmed ignored.
- **Supabase Production State (Verified in Step 1):** All 6 tables have `rls_enabled: true`; `timetables` bucket is `public: false` (`10 MB` limit, 4 owner-only policies).

### Interactive Browser & Mobile Tests (Pending Manual QA)
Not executed interactively in this environment (Chrome remote debugging / physical phones unavailable). Verify on `https://bunkiq-xi.vercel.app`:
1. Registration & email verification redirect to `https://bunkiq-xi.vercel.app`
2. Login / Logout / session persistence on refresh
3. Dashboard & deep link refresh (`/?view=timetable`, `/reset-password` → no 404)
4. Subject CRUD, Timetable CRUD, Attendance marking & calculations
5. Cloud sync across refresh / second device
6. Offline attendance + reconnect auto-sync
7. PDF Reports (complete + single subject)
8. Private Storage PDF/image upload, preview, download, replace, delete, signed URL refresh
9. Account isolation (second account sees zero cross-account data/files)
10. Mobile bottom navigation (`Home`, `Attendance`, `Timetable`, `Analytics`, `More`)
11. PWA install on Android Chrome & iPhone Safari

---

## 7. Mobile Installation Instructions

### Android (Chrome)
1. Open `https://bunkiq-xi.vercel.app` in Chrome.
2. Tap the **Install App** button inside BunkIQ (or Chrome menu `⋮` → **Install app** / **Add to Home screen**).
3. Confirm installation — launches standalone with the dark BunkIQ adaptive icon and shortcuts.

### iPhone / iPad (Safari)
> Note: iOS Safari does **not** display Android's automatic `beforeinstallprompt` install banner.
1. Open `https://bunkiq-xi.vercel.app` in **Safari**.
2. Tap the **Share** button (`□↑`).
3. Scroll and tap **Add to Home Screen**.
4. Tap **Add** — launches standalone with `apple-touch-icon.png`.

---

## 8. Known Limitations

- Supabase Auth URL Configuration (Site URL & Redirect URLs) must be updated manually in the Supabase Dashboard because no Auth URL config API tool is exposed in this session.
- Auto-deploy on future `git push` requires installing the Vercel GitHub integration in the Vercel Dashboard (`Project bunkiq → Settings → Git`).
- Browser-based daily attendance reminders fire while the app/tab is open or running in the background; guaranteed alerts when completely closed require native packaging or server push.
- `auth_leaked_password_protection` warning remains disabled until toggled on in Supabase Dashboard.
- All local and cloud user data remains untouched; zero schema changes or migration reruns were performed.
