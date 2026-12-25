# Foliora Flipbook

A lightweight, responsive (Mobile, Tablet & Desktop) web-based 3D personal library and PDF flipbook reader.

- **Local-First Offline Storage:** Books, covers, Table of Contents, and reading progress persist locally in IndexedDB (`Dexie.js`) across browser refreshes without requiring an account.
- **Smart PDF Scanner:** Automatically extracts Page 1 cover images, book titles, embedded PDF outlines, and heuristic chapter headings in a background Web Worker (`pdfjs-dist`).
- **Multi-Theme Library:** Starts with a **Warm Classic Wooden Library** theme and supports live switching to **Modern Minimal** and **Dark Walnut**.
- **Roadmap:** See [PLAN.md](./PLAN.md) for the full 6-phase architecture and implementation roadmap (including Phase 2 3D Bookshelf, Phase 3 3D Flipbook Reader, Phase 4 Candle/Window/Lamp/Dark Ambience Modes, and Phase 5 Google Drive `drive.file` Sync).

## Local Development

```bash
npm install
npm run dev
```

## Build & Lint

```bash
npm run lint
npm run build
```
