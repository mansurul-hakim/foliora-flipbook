# Foliora Flipbook

A lightweight, responsive (**Mobile, Tablet & Desktop**) web-based **3D Personal Library & Realistic PDF Flipbook Reader** built with React, TypeScript, Vite, Three.js, Mozilla PDF.js, Dexie IndexedDB, and optional client-side Google Drive sync (`drive.file`).

---

## Features

- **3D Interactive Wooden Bookshelf:** Opens directly to a real-time Three.js wooden bookcase displaying uploaded PDFs as physical 3D hardcover books with rendered covers (*molat*), proportional spine thickness, paper-edge stacks, hover pull-out, and smooth fly-out + cover-opening animation.
- **Live Bookshelf Theme Switcher:** Starts with **Warm Classic Wooden Library** by default, with instant switching to **Modern Minimal** and **Dark Walnut** (persisted locally).
- **Smart PDF Scanner & Auto Table of Contents:** Runs in an offline-bundled Web Worker (`pdfjs-dist`) to extract Page 1 covers, book title/author metadata, embedded PDF outlines, and heuristic chapter headings—plus full inline title & TOC editing.
- **Realistic 3D Curved Flipbook Reader:**
  - Organic spine-arched open pages, center gutter shadows, and dynamic left/right stacked paper thickness.
  - Real-time 3D page-curl drag-to-flip (mouse & touch), corner tap/click, keyboard arrows, and smooth zoom/pan.
  - Adaptive **Desktop 2-Page Spread** and **Mobile/Portrait 1-Page Curved Focus View** powered by an LRU HiDPI page texture cache (memory-safe even for 500+ page PDFs).
- **Focus Mode UI:** Surrounding chrome shrinks into unobtrusive corner pills that auto-fade after 3 seconds of reading inactivity so the book owns 100% of attention.
- **Real-Time 3D Environment & Lighting Modes:** Accessible from the floating right-side button while reading:
  - **Candlelight:** Live sculpted 3D beeswax candle with animated flickering flame & warm dynamic lighting.
  - **Window Daylight:** Natural diagonal side sunlight beams and airy morning tone.
  - **Home Study Lamp:** Warm focused overhead reading desk spotlight.
  - **Dark Room:** Low-glare midnight reading environment with paper warmth slider & optional procedural page-flip sound.
- **Local-First Offline Persistence & PWA:** Works immediately without login—books, covers, TOCs, reading position, and preferences persist in IndexedDB across refreshes, with an installable offline PWA manifest & Service Worker.
- **Optional Google Drive Sync (`drive.file`):** Pure client-side OAuth 2.0 using only the non-sensitive `https://www.googleapis.com/auth/drive.file` scope—creates a visible `Foliora Books` folder with `foliora-index.json`, covers, and PDFs (lazy-downloading PDFs on demand when signing in on a new device).

---

## Local Development

```bash
npm install
npm run dev
```

## Lint & Production Build

```bash
npm run lint
npm run build
npm run preview
```

---

## Optional: Configuring Google Drive Sync (`drive.file`)

Foliora works 100% offline locally without any setup. To enable optional cross-device Google Drive sync:

1. In [Google Cloud Console](https://console.cloud.google.com/), enable the **Google Drive API**.
2. Configure the OAuth Consent Screen with only the non-sensitive scope:
   - `https://www.googleapis.com/auth/drive.file`
3. Create an **OAuth 2.0 Client ID (Web application)** and add your local/production origin (e.g. `http://localhost:5173` and your live domain) under **Authorized JavaScript origins**.
4. Copy `.env.example` to `.env` and set `VITE_GOOGLE_CLIENT_ID=<your-client-id>` — or paste the Client ID directly inside Foliora's **Drive Sync** modal.

---

## Architecture & Roadmap

See [PLAN.md](./PLAN.md) for the complete technical design and completed 6-phase implementation log.
