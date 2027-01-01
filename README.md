# BunkIQ — Personal Attendance Tracker

A private, offline-first personal attendance tracker built as a Progressive Web App (PWA) with a layered glass UI, dynamic timetable management, bunk/recovery calculator, and publication-grade vector PDF reports.

## Features

- **Daily Attendance Tracker**: Auto-populates daily classes from your timetable with start/end times and duration. Mark **Present**, **Absent** (with reason input & quick chips), **OD/Medical**, or **Cancelled** — plus quick-type status input and one-click extra classes.
- **Dynamic Timetable Upload & Editor**: Import via **Excel (`.xlsx`/`.xls`), CSV, TSV, JSON**, paste directly from Sheets/Excel, or pin a **photo/PDF reference** offline (IndexedDB). Edit, duplicate, or add slots across multiple days at once.
- **Editorial Vector PDF Reports**: Generate crisp, print-ready per-subject PDFs and a consolidated semester report featuring cover pages, dynamic Table of Contents, radial gauges, weekday bar charts, cumulative trajectory area charts, BunkIQ formula callouts, absence reason infographics, and pill-styled attendance ledgers.
- **Subjects & BunkIQ Predictor**: Per-subject target %, comparison bar chart, exact safe-skip / recovery calculation, interactive What-If simulator, and editable attendance history.
- **Calendar & Holidays**: Color-coded monthly heatmap, 6-week attendance trend chart, and holiday/exam break manager.
- **Private & Mobile-Ready**: 100% local storage (`localStorage` + `IndexedDB`), JSON backup/restore, light/dark/system themes, installable PWA (`manifest.webmanifest` + `sw.js`), and ready to wrap into an Android/iOS app with Capacitor.

## Tech Stack

- **React 19** + **TypeScript** + **Vite 6**
- **Tailwind CSS v4** (8-point grid, modular type scale, layered glass surfaces, ambient light)
- **Lucide React** icons
- **Recharts** (in-app interactive charts)
- **jsPDF** + **jsPDF-AutoTable** (pure-vector PDF generation)
- **SheetJS (`xlsx`)** (Excel/CSV parsing)

## Getting Started

```bash
npm install
npm run dev
```

Build for production:

```bash
npm run build
npm run preview
```

## Convert to Mobile App (Optional)

- **Instant PWA**: Deploy `dist/` to Vercel/Netlify → open on your phone → **Add to Home Screen / Install App**.
- **Native APK / iOS via Capacitor**:
  ```bash
  npm i @capacitor/core @capacitor/cli @capacitor/android
  npx cap init BunkIQ com.yourname.bunkiq --web-dir=dist
  npx cap add android
  npm run build
  npx cap sync
  ```
