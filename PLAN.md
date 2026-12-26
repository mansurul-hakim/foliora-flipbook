# Foliora Flipbook — Architecture & Implementation Plan

> Web-based, lightweight, responsive (Mobile, Tablet & Desktop) 3D PDF Bookshelf & Realistic Flipbook Reader with Local-First IndexedDB persistence and optional Google Drive (`drive.file`) sync.

---

## 1. Product Vision & Requirements

- **Lightweight & Fast Load:** Code-split Vite + React + TypeScript app with clean modular Vanilla CSS design tokens, on-demand 3D rendering, and lazy PDF page rendering.
- **Responsive (Mobile, Tablet & Desktop):** Adaptive bookshelf and reading layout (Desktop 2-page spread, Mobile/Portrait 1-page curved focus view, smooth touch & mouse interactions).
- **Smart PDF Upload & TOC Scan:**
  - Drag & drop or file picker upload directly on the homepage.
  - Background Web Worker parsing (`pdfjs-dist`) extracts book title, Page 1 cover thumbnail (WebP/JPEG), page count, and Table of Contents (native embedded PDF Outline with intelligent heading/contents heuristic fallback + manual TOC editing).
- **3D Bookshelf & Themes:**
  - Opens directly to an interactive 3D bookshelf displaying uploaded books with their covers (*molat*) and spine thickness proportional to page count.
  - **Theme Switcher:** Starts with **Warm Classic Wooden Library** by default, plus switchable themes (**Modern Minimal** and **Dark Walnut**).
- **Realistic 3D Flipbook Reader & Focus Mode:**
  - Clicking a book animates it opening smoothly toward the reader.
  - Curved 3D page-turning physics, realistic paper crease/gutter shading, page stack thickness, and crisp HiDPI PDF page textures (LRU cached).
  - **Focus Mode:** Surrounding UI shrinks/fades into unobtrusive minimal corner controls once a book opens so reading stays distraction-free.
- **Immersive Environment & Lighting Modes:**
  - Accessible via a right-side floating mode icon while reading:
    - **Candlelight Mode:** Warm flickering candle flame with dynamic shadows across the pages.
    - **Window / Daylight Mode:** Soft natural side sunlight and airy desk ambiance.
    - **Home / Study Lamp Mode:** Warm focused study lamp glow.
    - **Dark Room / Night Mode:** Eye-comfort dark ambiance with gentle reading illumination and optional warm paper tint.
- **Local-First Persistence & Optional Google Drive Sync:**
  - Instant guest usage without login; books, covers, TOCs, reading progress, and preferences persist locally in **IndexedDB** across browser refreshes.
  - Optional **Google Sign-In + Google Drive Sync** using the non-sensitive **`https://www.googleapis.com/auth/drive.file`** scope (visible `Foliora Books` folder containing `foliora-index.json`, covers, and PDFs—easy OAuth verification, client-side only, lazy PDF download on new devices).

---

## 2. Tech Stack

| Layer | Technology | Rationale |
| :--- | :--- | :--- |
| **Core** | React + TypeScript + Vite | Fast startup, strict type safety, clean code splitting. |
| **Styling** | Vanilla CSS (Design Tokens in `index.css`) | Zero CSS framework bloat, rich wood/paper textures, instant theme switching. |
| **3D Engine** | Modular Vanilla Three.js *(Phase 2–4)* | Tree-shaken (~150KB gzipped), real curved page shaders, real-time dynamic lighting for Candle/Window/Lamp/Dark modes, on-demand rendering to save mobile battery. |
| **PDF Engine** | `pdfjs-dist` (Web Worker) | Off-main-thread PDF parsing, cover rendering, outline & text extraction, HiDPI canvas textures. |
| **Local Storage** | IndexedDB via `Dexie.js` | Large binary storage (hundreds of MBs), separated `books` metadata and `pdfBlobs` tables for instant bookshelf load. |
| **Cloud Sync** | Google Identity Services (GIS) + Drive REST API v3 (`drive.file`) | Pure client-side OAuth2, privacy-first, non-sensitive scope. |
| **Icons** | `lucide-react` | Crisp, minimal tree-shaken vector icons. |

---

## 3. Data Model (IndexedDB)

- **`books` table:** `id`, `title`, `author`, `fileName`, `fileSize`, `pageCount`, `coverBlob`, `coverAspectRatio`, `toc` (`TocItem[]`), `lastPage`, `createdAt`, `updatedAt`, `driveFileId?`, `driveCoverId?`, `syncStatus` (`'local' | 'synced' | 'pending' | 'cloud-only'`).
- **`pdfBlobs` table:** `bookId` (PK), `blob` (`Blob`) — stored separately so homepage bookshelf loads instantly without loading PDF binaries into RAM.
- **`preferences` table:** `key` (PK), `value` — stores active bookshelf theme (`'warm-wooden'` default, `'modern-minimal'`, `'dark-walnut'`), active lighting mode (`'candle'`, `'window'`, `'lamp'`, `'dark'`), paper warmth, and reader settings.

---

## 4. Phase-by-Phase Roadmap & Progress

- [x] **Phase 1: Project Setup, Local Storage Core & PDF Upload/TOC Engine**
  - Vite + React + TypeScript setup & design system (`Warm Classic Wooden Library` default + theme switcher).
  - IndexedDB (`Dexie.js`) schema & CRUD repository layer.
  - `pdfjs-dist` Web Worker pipeline: PDF upload, cover thumbnail rendering, title extraction, native outline + heuristic TOC scanner, and manual TOC/title editing.
  - Responsive Phase 1 library shelf UI with persistent storage across refreshes.
- [x] **Phase 2: Interactive 3D Bookshelf & Book Opening Transition**
  - Modular Three.js 3D wooden bookshelf scene with theme-aware materials (`Warm Classic Wood`, `Modern Minimal`, `Dark Walnut`).
  - Dynamic 3D book meshes (front cover texture, proportional spine thickness, paper edges, hover pull-out, touch/mouse scroll & navigation).
  - Smooth fly-out & cover-open transition animation when clicking a book.
- [x] **Phase 3: Realistic 3D Flipbook Reader & Focus Mode**
  - Curved 3D open-book mesh with realistic page-curl drag/tap/keyboard physics, spine gutter shadows, and page-stack depth.
  - Adaptive Desktop 2-page spread & Mobile/Portrait 1-page curved reader with HiDPI LRU page texture cache.
  - Focus Mode minimal auto-hiding controls, slide-out TOC drawer, and page scrubber.
- [x] **Phase 4: Immersive Environment & Lighting Modes**
  - Right-side floating mode switcher panel.
  - Real-time Three.js lighting environments: **Candle** (animated flickering flame + warm dynamic shadow), **Window Daylight**, **Home Study Lamp**, and **Dark Room** + paper tint controls.
- [ ] **Phase 5: Optional Google Sign-In & Drive Sync (`drive.file`)**
  - Client-side Google Identity Services OAuth flow (`drive.file` scope).
  - `Foliora Books` Drive folder management, `foliora-index.json` sync, cover sync, and lazy on-demand PDF download across devices.
- [ ] **Phase 6: Performance Optimization, PWA & Polish**
  - Offline PWA service worker & manifest.
  - Mobile gesture fine-tuning, large PDF memory profiling, and final QA.
