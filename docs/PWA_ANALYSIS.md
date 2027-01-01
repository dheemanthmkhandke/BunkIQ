# BunkIQ — PWA Architecture Analysis

> Read-only audit of `public/manifest.webmanifest`, `public/sw.js`, `src/main.tsx`, `index.html`, and `public/icon.svg`.

---

## 1. Web App Manifest (`public/manifest.webmanifest`)

| Field | Current Value | Assessment |
| --- | --- | --- |
| `name` | `BunkIQ — Personal Attendance Tracker` | Clear & descriptive |
| `short_name` | `BunkIQ` | Concise for home screens |
| `description` | `Personal dynamic attendance tracker...` | Accurate |
| `start_url` | `/` | Matches SPA entry |
| `display` | `standalone` | App-like chrome-free experience |
| `background_color` | `#0B0F19` | Matches dark theme splash |
| `theme_color` | `#0D9488` | Matches brand teal |
| `orientation` | `portrait-primary` | Ideal for mobile daily tracking |
| `icons` | `[{ src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any maskable" }]` | Valid for modern browsers, **missing PNG fallbacks** |

### Manifest Recommendations for Phase 2 / Mobile App
- Add PNG icons (`icon-192.png`, `icon-512.png`, and `maskable-512.png`) alongside `icon.svg` for older iOS Safari, Android home screen polish, and store packaging via Capacitor.
- Add `id: "/"` for consistent PWA identity across updates.

---

## 2. Service Worker (`public/sw.js`) & Registration (`src/main.tsx`)

### Registration (`src/main.tsx:13-17`)
- Registers `/sw.js` **only in production** (`import.meta.env.PROD`) on `window.load`.
- Registration errors are caught silently (`catch(() => undefined)`).
- **Install prompt handling:** `src/App.tsx:76-89` listens to `beforeinstallprompt`, stores the event, and displays an **Install App** button inside `Layout.tsx` when available.

### Cache Configuration
- `CACHE_NAME = 'bunkiq-v1'`
- Pre-cached `APP_SHELL`: `['/', '/index.html', '/icon.svg', '/manifest.webmanifest']`
- `install`: caches `APP_SHELL` and immediately calls `self.skipWaiting()`.
- `activate`: deletes all caches whose name `!== CACHE_NAME` and calls `self.clients.claim()`.

### Fetch Strategies
1. **Guard condition (`sw.js:22`):**
   - Only handles `GET` requests where `request.url.startsWith(self.location.origin)`.
   - Non-GET requests (`POST`, `PUT`, `PATCH`, `DELETE`) and cross-origin requests bypass the service worker completely.
2. **Navigation requests (`request.mode === 'navigate'`):**
   - **Network-First** with fallback to cached `/index.html` (`caches.match('/index.html')`).
   - Updates cached `/index.html` on every successful online navigation.
3. **Static same-origin assets (JS, CSS, SVG, manifest):**
   - **Cache-First**, populating `bunkiq-v1` on cache miss if `res.ok && res.type === 'basic'`.

### External Resources Not Cached
- Google Fonts (`fonts.googleapis.com`, `fonts.gstatic.com`) are cross-origin and bypass `sw.js`. Offline launches fall back cleanly to system UI sans/monospace fonts.

---

## 3. Authenticated Cloud Data & Caching Risks (Phase 2 Readiness)

Once Supabase Auth, REST/RPC API, and Storage are added, the following issues must be handled deliberately:

1. **Cross-origin Supabase API safety (currently safe):**
   - Supabase endpoints (`https://<project>.supabase.co/...`) are cross-origin, so the current `request.url.startsWith(self.location.origin)` guard ensures `sw.js` will **never accidentally cache authenticated Supabase JSON responses or tokens**.
   - **Rule for Phase 2:** Keep API requests out of CacheStorage; store user data only in `IndexedDB` (cleared on sign-out if switching accounts) with explicit user-scoped keys (`user_id`).
2. **Signed Storage URLs & sensitive PDFs:**
   - Never cache private Supabase Storage signed URLs inside the shared `bunkiq-v1` CacheStorage bucket. Download timetable reference files via authenticated SDK calls and store blobs in `IndexedDB` keyed by `user_id` so sign-out can cleanly purge them if requested.
3. **Aggressive `skipWaiting()` + `clients.claim()` update behavior:**
   - When deploying new hashed Vite JS chunks, an immediate `skipWaiting()` can occasionally cause an open tab running old JS to lazy-load a deleted chunk name.
   - **Phase 2 recommendation:** Bump `CACHE_NAME` (`bunkiq-v2`, etc.) per release, or move to a gentle "New version available — Refresh" prompt via `vite-plugin-pwa` or custom `controllerchange` listener.
4. **No explicit offline fallback check for sub-resources:**
   - If a user visits offline right after an update before the new hashed JS chunk is cached, `catch(() => cached)` returns `undefined` (resulting in a failed asset fetch). Keep previous chunk caching or pre-cache built assets cleanly in Phase 2.
5. **Auth redirect / OAuth callbacks (if ever added):**
   - Email/Password auth works without redirects, but if email confirmation links or password reset links navigate to `/?code=...` or `/#access_token=...`, the `navigate` handler already uses Network-First and returns `/index.html`, which preserves query/hash parameters in the browser URL.
6. **Capacitor WebView compatibility:**
   - Inside native Capacitor shells, local app assets are already bundled on disk (`dist/`). Service worker registration should be skipped or gated when running under `Capacitor.isNativePlatform()` so native updates are never shadowed by a stale SW cache.

---

## 4. Phase 1 Status
- **No changes were made** to `public/manifest.webmanifest`, `public/sw.js`, `public/icon.svg`, or `src/main.tsx`. All existing PWA functionality remains intact.
