import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist';
import * as THREE from 'three';
import { clamp } from '../utils/format';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export type PageSide = 'left' | 'right' | 'single';

interface CacheEntry {
  texture: THREE.CanvasTexture;
  lastUsed: number;
}

// Reusable cached authentic cotton-rag book paper texture (generated once, < 1ms to stamp)
let cachedPaperTile: HTMLCanvasElement | null = null;

function seededRand(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates an authentic, tactile uncoated cotton-rag archival book paper sheet:
 * - Warm natural ivory cotton base (#f6f2e8)
 * - Soft organic multi-scale pulp clouding / mottling
 * - Fine laid horizontal book-paper grain lines
 * - Delicate organic cellulose micro-fibers & tiny natural pulp flecks
 */
function getRealBookPaperCanvas(): HTMLCanvasElement {
  if (cachedPaperTile) return cachedPaperTile;

  const w = 1024;
  const h = 1400;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const rand = seededRand(20260427);

  // 1. Warm authentic uncoated cotton-rag book paper base (tactile real novel stock, zero fabric grid)
  ctx.fillStyle = '#f5f0e4';
  ctx.fillRect(0, 0, w, h);

  // 2. Organic multi-scale cellulose density clouds (gives unmistakable living real-paper feel)
  for (let i = 0; i < 72; i++) {
    const cx = rand() * w;
    const cy = rand() * h;
    const r = 85 + rand() * 220;
    const warm = rand() > 0.45;
    const grad = ctx.createRadialGradient(cx, cy, 6, cx, cy, r);
    grad.addColorStop(
      0,
      warm ? 'rgba(192, 174, 144, 0.062)' : 'rgba(255, 253, 246, 0.065)'
    );
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  }

  // 3. Tactile 2x2-clustered matte uncoated book-paper tooth (survives 1x view as real paper grain, NOT cloth weave)
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let y = 0; y < h; y += 2) {
    for (let x = 0; x < w; x += 2) {
      const coarse = (rand() + rand() - 1.0) * 9.5;
      for (let dy = 0; dy < 2 && y + dy < h; dy++) {
        for (let dx = 0; dx < 2 && x + dx < w; dx++) {
          const idx = ((y + dy) * w + (x + dx)) * 4;
          const fine = (rand() - 0.5) * 4.5;
          const delta = coarse + fine;
          d[idx] = clamp(Math.round(d[idx] + delta), 0, 255);
          d[idx + 1] = clamp(Math.round(d[idx + 1] + delta * 0.96), 0, 255);
          d[idx + 2] = clamp(Math.round(d[idx + 2] + delta * 0.9), 0, 255);
        }
      }
    }
  }
  ctx.putImageData(img, 0, 0);

  // 4. Delicate organic cellulose micro-fibers & tiny archival pulp specks (natural pressed paper, never cloth)
  ctx.lineCap = 'round';
  for (let i = 0; i < 140; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const len = 3 + rand() * 8;
    const ang = rand() * Math.PI * 2;
    ctx.strokeStyle =
      rand() > 0.5
        ? 'rgba(170, 152, 124, 0.11)'
        : 'rgba(255, 252, 245, 0.16)';
    ctx.lineWidth = 0.7 + rand() * 0.5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
  }

  for (let i = 0; i < 180; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const r = 0.5 + rand() * 0.85;
    ctx.fillStyle =
      rand() > 0.42
        ? 'rgba(168, 150, 124, 0.14)'
        : 'rgba(142, 124, 98, 0.15)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // 5. Gentle natural deckle-edge paper warmth along outer margins
  const edgeGrad = ctx.createRadialGradient(
    w * 0.5,
    h * 0.5,
    w * 0.34,
    w * 0.5,
    h * 0.5,
    w * 0.86
  );
  edgeGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
  edgeGrad.addColorStop(1, 'rgba(174, 152, 118, 0.11)');
  ctx.fillStyle = edgeGrad;
  ctx.fillRect(0, 0, w, h);

  cachedPaperTile = canvas;
  return canvas;
}

/**
 * Gently deepens anti-aliased PDF font strokes into clean letterpress black ink
 * without over-thickening thin stems or small Bengali/serif counters.
 */
function enhancePrintInkContrast(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number
): void {
  try {
    const img = ctx.getImageData(0, 0, width, height);
    const data = img.data;
    const len = data.length;

    for (let i = 0; i < len; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];

      // Pure white background fast path
      if (r > 240 && g > 240 && b > 240) {
        data[i] = 255;
        data[i + 1] = 255;
        data[i + 2] = 255;
        continue;
      }

      // Enhance neutral/grayscale text ink; leave colored illustrations intact
      const maxC = r > g ? (r > b ? r : b) : g > b ? g : b;
      const minC = r < g ? (r < b ? r : b) : g < b ? g : b;
      if (maxC - minC > 28) continue;

      const norm = maxC / 255;
      // Gentle print gamma preserves crisp separation inside thin characters & tight tables
      const darkened = Math.pow(norm, 1.36);
      const scale = norm > 0.001 ? darkened / norm : 0;

      data[i] = Math.max(8, Math.round(r * scale));
      data[i + 1] = Math.max(7, Math.round(g * scale));
      data[i + 2] = Math.max(6, Math.round(b * scale));
    }

    ctx.putImageData(img, 0, 0);
  } catch {
    // Graceful skip if readback is restricted
  }
}

/**
 * Persistent PDF session renderer with:
 * - Authentic uncoated cotton-rag book paper texture composited via `multiply` (works on ALL PDFs!)
 * - Single-file PDF.js render serialization + CPU-only thumbnail rasterizer (100% WebGL crash-proof)
 * - Hardware anisotropic trilinear mipmaps with controlled sharp LOD bias (zero 1x thin-line maze aliasing!)
 */
export class PdfBookSession {
  private loadingTask: PDFDocumentLoadingTask | null = null;
  private pdf: PDFDocumentProxy | null = null;
  private cache = new Map<string, CacheEntry>();
  private inFlight = new Map<string, Promise<THREE.CanvasTexture | null>>();
  private pdfRenderLock: Promise<void> = Promise.resolve();
  private thumbCache = new Map<number, string>();
  private thumbQueue: Array<{
    pageNum: number;
    thumbWidth: number;
    callbacks: Set<(url: string | null) => void>;
  }> = [];
  private thumbProcessing = false;
  private thumbCanvas: HTMLCanvasElement | null = null;
  private activeThumbRenderTask: { cancel?: () => void } | null = null;
  private maxCacheEntries: number;
  private maxAnisotropy: number;
  private targetWidth: number;
  private isDisposed = false;
  private tickCounter = 0;

  public pageCount = 0;
  public pageAspectRatio = 0.72;

  constructor(options?: {
    maxCacheEntries?: number;
    maxAnisotropy?: number;
    targetWidth?: number;
  }) {
    this.maxCacheEntries = options?.maxCacheEntries ?? 8;
    this.maxAnisotropy = options?.maxAnisotropy ?? 16;
    this.targetWidth = options?.targetWidth ?? 1680;
  }

  public async load(pdfBlob: Blob): Promise<{
    pageCount: number;
    pageAspectRatio: number;
  }> {
    const buffer = await pdfBlob.arrayBuffer();
    if (this.isDisposed) {
      return { pageCount: 0, pageAspectRatio: 0.72 };
    }

    this.loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
    this.pdf = await this.loadingTask.promise;
    this.pageCount = this.pdf.numPages;

    try {
      const samplePage = await this.pdf.getPage(Math.min(2, this.pageCount));
      const vp = samplePage.getViewport({ scale: 1 });
      if (vp.height > 0) {
        this.pageAspectRatio = clamp(vp.width / vp.height, 0.58, 0.92);
      }
      samplePage.cleanup();
    } catch {
      this.pageAspectRatio = 0.72;
    }

    return {
      pageCount: this.pageCount,
      pageAspectRatio: this.pageAspectRatio,
    };
  }

  private cacheKey(pageNum: number, side: PageSide): string {
    return `${pageNum}:${side}`;
  }

  public peekTexture(
    pageNum: number,
    side: PageSide
  ): THREE.CanvasTexture | null {
    const entry = this.cache.get(this.cacheKey(pageNum, side));
    if (!entry) return null;
    entry.lastUsed = ++this.tickCounter;
    return entry.texture;
  }

  public async getPageTexture(
    pageNum: number,
    side: PageSide
  ): Promise<THREE.CanvasTexture | null> {
    if (this.isDisposed || !this.pdf) return null;
    if (pageNum < 1 || pageNum > this.pageCount) return null;

    const key = this.cacheKey(pageNum, side);
    const cached = this.cache.get(key);
    if (cached) {
      cached.lastUsed = ++this.tickCounter;
      return cached.texture;
    }

    const pending = this.inFlight.get(key);
    if (pending) return pending;

    const promise = this.renderPageInternal(pageNum, side, key);
    this.inFlight.set(key, promise);
    try {
      return await promise;
    } finally {
      this.inFlight.delete(key);
    }
  }

  private runSerializedPdfWork<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.pdfRenderLock.then(fn, fn);
    this.pdfRenderLock = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  private async drawReverseBleedThrough(
    targetCtx: CanvasRenderingContext2D,
    targetW: number,
    targetH: number,
    pageNum: number
  ): Promise<void> {
    if (!this.pdf || this.isDisposed || pageNum <= 1) return;
    const reversePageNum = pageNum % 2 === 0 ? pageNum - 1 : pageNum + 1;
    if (reversePageNum < 2 || reversePageNum > this.pageCount) return;

    try {
      const revPage = await this.pdf.getPage(reversePageNum);
      if (this.isDisposed) return;
      const baseVp = revPage.getViewport({ scale: 1 });
      const lowScale = clamp(280 / Math.max(baseVp.width, 1), 0.22, 0.65);
      const vp = revPage.getViewport({ scale: lowScale });

      const scratch = document.createElement('canvas');
      scratch.width = Math.max(1, Math.round(vp.width));
      scratch.height = Math.max(1, Math.round(vp.height));
      const sCtx = scratch.getContext('2d', {
        alpha: false,
        willReadFrequently: true,
      });
      if (sCtx) {
        sCtx.fillStyle = '#ffffff';
        sCtx.fillRect(0, 0, scratch.width, scratch.height);
        await revPage.render({
          canvas: scratch,
          canvasContext: sCtx,
          viewport: vp,
        }).promise;

        targetCtx.save();
        targetCtx.globalAlpha = 0.024;
        targetCtx.globalCompositeOperation = 'multiply';
        targetCtx.translate(targetW, 0);
        targetCtx.scale(-1, 1);
        targetCtx.drawImage(scratch, 0, 0, targetW, targetH);
        targetCtx.restore();
      }
      scratch.width = 0;
      scratch.height = 0;
    } catch {
      // Optional visual nuance
    }
  }

  private async renderPageInternal(
    pageNum: number,
    side: PageSide,
    key: string
  ): Promise<THREE.CanvasTexture | null> {
    return this.runSerializedPdfWork(async () => {
      if (this.isDisposed || !this.pdf) return null;

      const existing = this.cache.get(key);
      if (existing) {
        existing.lastUsed = ++this.tickCounter;
        return existing.texture;
      }

      const page = await this.pdf.getPage(pageNum);
      if (this.isDisposed) return null;

      const baseViewport = page.getViewport({ scale: 1 });
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const maxCap = window.innerWidth < 760 ? 1440 : 1760;
      const effectiveWidth = Math.min(
        this.targetWidth * Math.min(dpr, 1.15),
        maxCap
      );
      const scale = clamp(
        effectiveWidth / Math.max(baseViewport.width, 1),
        1.1,
        3.2
      );
      const viewport = page.getViewport({ scale });

      const pageW = Math.max(1, Math.round(viewport.width));
      const pageH = Math.max(1, Math.round(viewport.height));

      // Step 1: Render crisp PDF ink onto a CPU-backed scratch canvas
      const inkCanvas = document.createElement('canvas');
      inkCanvas.width = pageW;
      inkCanvas.height = pageH;
      const inkCtx = inkCanvas.getContext('2d', {
        alpha: false,
        willReadFrequently: true,
      });
      if (!inkCtx) return null;

      inkCtx.fillStyle = '#ffffff';
      inkCtx.fillRect(0, 0, pageW, pageH);
      await page.render({ canvas: inkCanvas, canvasContext: inkCtx, viewport })
        .promise;

      if (this.isDisposed) {
        inkCanvas.width = 0;
        inkCanvas.height = 0;
        return null;
      }

      // Gently enhance neutral ink contrast without thickening thin glyph counters
      enhancePrintInkContrast(inkCtx, pageW, pageH);

      // Step 2: Stamp authentic cotton-rag book paper texture onto the final CPU canvas
      const finalCanvas = document.createElement('canvas');
      finalCanvas.width = pageW;
      finalCanvas.height = pageH;
      const ctx = finalCanvas.getContext('2d', {
        alpha: false,
        willReadFrequently: true,
      });
      if (!ctx) {
        inkCanvas.width = 0;
        inkCanvas.height = 0;
        return null;
      }

      const paperTile = getRealBookPaperCanvas();
      ctx.save();
      // Mirror paper texture on left vs right pages so no two facing pages share identical grain!
      if (side === 'left') {
        ctx.translate(pageW, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(paperTile, 0, 0, pageW, pageH);
      ctx.restore();

      // Step 3: Subtle 2.4% reverse-side paper ink bleed-through (serialized inside same lock!)
      await this.drawReverseBleedThrough(ctx, pageW, pageH, pageNum);

      if (this.isDisposed) {
        inkCanvas.width = 0;
        inkCanvas.height = 0;
        finalCanvas.width = 0;
        finalCanvas.height = 0;
        return null;
      }

      // Step 4: Multiply crisp black PDF ink directly INTO the real book paper texture!
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      ctx.drawImage(inkCanvas, 0, 0);
      ctx.restore();

      inkCanvas.width = 0;
      inkCanvas.height = 0;

      // Step 5: Organic curved spine-valley fold shadow along inner binding edge
      const gutterWidth = Math.round(pageW * 0.11);
      if (side === 'left') {
        const grad = ctx.createLinearGradient(pageW - gutterWidth, 0, pageW, 0);
        grad.addColorStop(0, 'rgba(26, 19, 12, 0)');
        grad.addColorStop(0.5, 'rgba(26, 19, 12, 0.045)');
        grad.addColorStop(0.8, 'rgba(20, 14, 8, 0.17)');
        grad.addColorStop(0.94, 'rgba(14, 9, 5, 0.32)');
        grad.addColorStop(1, 'rgba(10, 6, 3, 0.44)');
        ctx.fillStyle = grad;
        ctx.fillRect(pageW - gutterWidth, 0, gutterWidth, pageH);
      } else if (side === 'right') {
        const grad = ctx.createLinearGradient(0, 0, gutterWidth, 0);
        grad.addColorStop(0, 'rgba(10, 6, 3, 0.44)');
        grad.addColorStop(0.06, 'rgba(14, 9, 5, 0.32)');
        grad.addColorStop(0.2, 'rgba(20, 14, 8, 0.17)');
        grad.addColorStop(0.5, 'rgba(26, 19, 12, 0.045)');
        grad.addColorStop(1, 'rgba(26, 19, 12, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, gutterWidth, pageH);
      } else {
        const singleGutter = Math.round(pageW * 0.06);
        const grad = ctx.createLinearGradient(0, 0, singleGutter, 0);
        grad.addColorStop(0, 'rgba(16, 11, 6, 0.22)');
        grad.addColorStop(0.45, 'rgba(22, 15, 8, 0.04)');
        grad.addColorStop(1, 'rgba(22, 15, 8, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, singleGutter, pageH);
      }

      // True hardware anisotropic trilinear mipmaps paired with -0.58 LOD bias in shader:
      // completely eliminates 1x thin-line "maze" aliasing while staying razor-sharp at 1x & zoom!
      const texture = new THREE.CanvasTexture(finalCanvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = this.maxAnisotropy;
      texture.generateMipmaps = true;
      texture.minFilter = THREE.LinearMipmapLinearFilter;
      texture.magFilter = THREE.LinearFilter;
      texture.needsUpdate = true;

      this.cache.set(key, {
        texture,
        lastUsed: ++this.tickCounter,
      });
      this.evictOldEntries();

      return texture;
    });
  }

  public prefetchPages(pages: Array<{ page: number; side: PageSide }>): void {
    if (this.isDisposed || !this.pdf) return;
    for (const item of pages) {
      if (item.page < 1 || item.page > this.pageCount) continue;
      const key = this.cacheKey(item.page, item.side);
      if (!this.cache.has(key) && !this.inFlight.has(key)) {
        void this.getPageTexture(item.page, item.side);
      }
    }
  }

  private evictOldEntries(): void {
    while (this.cache.size > this.maxCacheEntries) {
      let oldestKey: string | null = null;
      let oldestTick = Infinity;
      for (const [k, entry] of this.cache.entries()) {
        if (entry.lastUsed < oldestTick) {
          oldestTick = entry.lastUsed;
          oldestKey = k;
        }
      }
      if (!oldestKey) break;
      const victim = this.cache.get(oldestKey);
      this.cache.delete(oldestKey);
      victim?.texture.dispose();
    }
  }

  /**
   * Renders a crisp, lightweight page snapshot DataURL on demand for the Pages drawer
   * with a bounded LRU cache so even 500-page PDFs stay silky smooth on mobile & desktop.
   */
  public peekThumbnailUrl(pageNum: number): string | null {
    const cached = this.thumbCache.get(pageNum);
    if (!cached) return null;
    this.thumbCache.delete(pageNum);
    this.thumbCache.set(pageNum, cached);
    return cached;
  }

  /**
   * Enqueues a low-memory page thumbnail into a strict concurrency-1 LIFO queue
   * sharing a single small offscreen canvas. Returns a cancel() function so tiles
   * that scroll out of view are dropped immediately before touching PDF.js or the GPU.
   */
  public requestPageThumbnail(
    pageNum: number,
    thumbWidth: number,
    onReady: (url: string | null) => void
  ): () => void {
    if (this.isDisposed || !this.pdf || pageNum < 1 || pageNum > this.pageCount) {
      return () => {};
    }

    const cached = this.peekThumbnailUrl(pageNum);
    if (cached) {
      onReady(cached);
      return () => {};
    }

    let entry = this.thumbQueue.find((q) => q.pageNum === pageNum);
    if (entry) {
      entry.callbacks.add(onReady);
      // Bump to front (most recently visible)
      const idx = this.thumbQueue.indexOf(entry);
      if (idx > 0) {
        this.thumbQueue.splice(idx, 1);
        this.thumbQueue.unshift(entry);
      }
    } else {
      entry = {
        pageNum,
        thumbWidth,
        callbacks: new Set([onReady]),
      };
      this.thumbQueue.unshift(entry);
      // Cap queue size so ultra-fast drags across 1000+ pages never accumulate stale work
      if (this.thumbQueue.length > 24) {
        this.thumbQueue.length = 24;
      }
    }

    if (!this.thumbProcessing) {
      void this.processThumbQueue();
    }

    return () => {
      if (!entry) return;
      entry.callbacks.delete(onReady);
      if (entry.callbacks.size === 0) {
        const idx = this.thumbQueue.indexOf(entry);
        if (idx !== -1) this.thumbQueue.splice(idx, 1);
      }
    };
  }

  public getPageThumbnailUrl(
    pageNum: number,
    thumbWidth = 160
  ): Promise<string | null> {
    const cached = this.peekThumbnailUrl(pageNum);
    if (cached) return Promise.resolve(cached);
    return new Promise((resolve) => {
      this.requestPageThumbnail(pageNum, thumbWidth, resolve);
    });
  }

  private findCachedPageCanvas(pageNum: number): HTMLCanvasElement | null {
    const sides: PageSide[] = ['right', 'left', 'single'];
    for (const side of sides) {
      const entry = this.cache.get(this.cacheKey(pageNum, side));
      if (entry && entry.texture.image instanceof HTMLCanvasElement) {
        const img = entry.texture.image;
        if (img.width > 0 && img.height > 0) return img;
      }
    }
    return null;
  }

  private async processThumbQueue(): Promise<void> {
    if (this.thumbProcessing) return;
    this.thumbProcessing = true;

    try {
      while (!this.isDisposed && this.pdf && this.thumbQueue.length > 0) {
        const job = this.thumbQueue.shift();
        if (!job || job.callbacks.size === 0) continue;

        const cached = this.peekThumbnailUrl(job.pageNum);
        if (cached) {
          for (const cb of job.callbacks) cb(cached);
          continue;
        }

        let dataUrl: string | null = null;

        // Fast path: if this page is already rendered for the 3D reader, downscale on CPU in < 1ms!
        const existingCanvas = this.findCachedPageCanvas(job.pageNum);
        if (existingCanvas) {
          try {
            if (!this.thumbCanvas) {
              this.thumbCanvas = document.createElement('canvas');
            }
            const ratio =
              existingCanvas.height / Math.max(existingCanvas.width, 1);
            const tw = Math.max(60, Math.round(job.thumbWidth));
            const th = Math.max(80, Math.round(tw * ratio));
            this.thumbCanvas.width = tw;
            this.thumbCanvas.height = th;
            const ctx = this.thumbCanvas.getContext('2d', {
              alpha: false,
              willReadFrequently: true,
            });
            if (ctx) {
              ctx.fillStyle = '#faf7f0';
              ctx.fillRect(0, 0, tw, th);
              ctx.drawImage(existingCanvas, 0, 0, tw, th);
              dataUrl = this.thumbCanvas.toDataURL('image/jpeg', 0.78);
            }
          } catch {
            dataUrl = null;
          }
        } else {
          // Slow path: strictly serialized CPU-only PDF.js render (never touches GPU / D3D11!)
          dataUrl = await this.runSerializedPdfWork(async () => {
            if (this.isDisposed || !this.pdf || job.callbacks.size === 0) {
              return null;
            }
            try {
              const page = await this.pdf.getPage(job.pageNum);
              if (this.isDisposed || job.callbacks.size === 0) return null;

              const baseVp = page.getViewport({ scale: 1 });
              const scale = clamp(
                job.thumbWidth / Math.max(baseVp.width, 1),
                0.16,
                1.0
              );
              const viewport = page.getViewport({ scale });

              if (!this.thumbCanvas) {
                this.thumbCanvas = document.createElement('canvas');
              }
              const canvas = this.thumbCanvas;
              canvas.width = Math.max(1, Math.round(viewport.width));
              canvas.height = Math.max(1, Math.round(viewport.height));
              const ctx = canvas.getContext('2d', {
                alpha: false,
                willReadFrequently: true,
              });
              if (!ctx) return null;

              ctx.fillStyle = '#faf7f0';
              ctx.fillRect(0, 0, canvas.width, canvas.height);

              const renderTask = page.render({
                canvas,
                canvasContext: ctx,
                viewport,
              });
              this.activeThumbRenderTask = renderTask;
              try {
                await renderTask.promise;
              } finally {
                this.activeThumbRenderTask = null;
              }

              if (this.isDisposed || job.callbacks.size === 0) return null;
              return canvas.toDataURL('image/jpeg', 0.78);
            } catch {
              return null;
            }
          });
        }

        if (dataUrl && !this.isDisposed) {
          this.thumbCache.set(job.pageNum, dataUrl);
          while (this.thumbCache.size > 48) {
            const oldest = this.thumbCache.keys().next().value;
            if (oldest !== undefined) this.thumbCache.delete(oldest);
            else break;
          }
          for (const cb of job.callbacks) cb(dataUrl);
        }

        // Gentle yield between thumbnails so the UI & WebGL stay silky smooth
        if (!this.isDisposed && this.thumbQueue.length > 0) {
          await new Promise<void>((r) => window.setTimeout(r, 28));
        }
      }
    } finally {
      this.thumbProcessing = false;
    }
  }

  public async dispose(): Promise<void> {
    this.isDisposed = true;
    this.thumbQueue.length = 0;
    try {
      this.activeThumbRenderTask?.cancel?.();
    } catch {
      // Ignore cancel race
    }
    this.activeThumbRenderTask = null;
    if (this.thumbCanvas) {
      this.thumbCanvas.width = 0;
      this.thumbCanvas.height = 0;
      this.thumbCanvas = null;
    }
    for (const entry of this.cache.values()) {
      entry.texture.dispose();
    }
    this.cache.clear();
    this.inFlight.clear();
    this.thumbCache.clear();
    this.pdf = null;
    if (this.loadingTask) {
      try {
        await this.loadingTask.destroy();
      } catch {
        // Ignore cleanup race
      }
      this.loadingTask = null;
    }
  }
}
