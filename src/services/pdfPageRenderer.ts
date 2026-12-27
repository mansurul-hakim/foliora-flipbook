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

  const rand = seededRand(20260417);

  // 1. Authentic uncoated archival cotton-rag book stock base
  ctx.fillStyle = '#f5f1e7';
  ctx.fillRect(0, 0, w, h);

  // 2. Soft balanced cotton-pulp mottling (subtle natural paper life without cloudy patches)
  for (let i = 0; i < 72; i++) {
    const cx = rand() * w;
    const cy = rand() * h;
    const r = 85 + rand() * 200;
    const warm = rand() > 0.45;
    const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, r);
    grad.addColorStop(
      0,
      warm ? 'rgba(182, 162, 130, 0.042)' : 'rgba(255, 253, 248, 0.055)'
    );
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  }

  // 3. Laid archival book-paper ribs (fine horizontal laid lines + delicate vertical chain lines)
  for (let y = 0; y < h; y += 4) {
    const alpha = 0.026 + rand() * 0.024;
    ctx.fillStyle =
      y % 8 === 0
        ? `rgba(132, 112, 84, ${alpha.toFixed(3)})`
        : `rgba(255, 254, 250, ${(alpha * 1.05).toFixed(3)})`;
    ctx.fillRect(0, y, w, 1.5);
  }
  for (let x = 24; x < w; x += 36) {
    ctx.fillStyle = 'rgba(136, 116, 88, 0.022)';
    ctx.fillRect(x, 0, 1, h);
  }

  // 4. Clustered 2x2 uncoated paper tooth/grain (stays tactile and visible even at 1x view!)
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let y = 0; y < h; y += 2) {
    for (let x = 0; x < w; x += 2) {
      const clusterGrain = (rand() - 0.5) * 14.5;
      for (let dy = 0; dy < 2 && y + dy < h; dy++) {
        for (let dx = 0; dx < 2 && x + dx < w; dx++) {
          const idx = ((y + dy) * w + (x + dx)) * 4;
          const micro = clusterGrain + (rand() - 0.5) * 4.2;
          d[idx] = clamp(Math.round(d[idx] + micro), 0, 255);
          d[idx + 1] = clamp(Math.round(d[idx + 1] + micro * 0.96), 0, 255);
          d[idx + 2] = clamp(Math.round(d[idx + 2] + micro * 0.88), 0, 255);
        }
      }
    }
  }
  ctx.putImageData(img, 0, 0);

  // 5. Delicate organic cotton/linen cellulose micro-fibers & archival flecks
  ctx.lineWidth = 0.85;
  for (let i = 0; i < 560; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const len = 4 + rand() * 11;
    const ang = rand() * Math.PI * 2;
    ctx.strokeStyle =
      rand() > 0.35
        ? 'rgba(128, 108, 80, 0.14)'
        : 'rgba(98, 80, 56, 0.18)';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
  }

  for (let i = 0; i < 140; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const r = 0.65 + rand() * 1.15;
    ctx.fillStyle = 'rgba(116, 96, 70, 0.19)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // 6. Gentle warm archival edge patina around outer page margins
  const edgeGrad = ctx.createRadialGradient(
    w * 0.5,
    h * 0.5,
    w * 0.3,
    w * 0.5,
    h * 0.5,
    w * 0.82
  );
  edgeGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
  edgeGrad.addColorStop(1, 'rgba(154, 128, 92, 0.125)');
  ctx.fillStyle = edgeGrad;
  ctx.fillRect(0, 0, w, h);

  cachedPaperTile = canvas;
  return canvas;
}

/**
 * Deepens anti-aliased thin PDF font strokes into crisp, rich letterpress black ink
 * while leaving white PDF backgrounds pure white (for clean multiply compositing onto
 * real textured book paper) and preserving colorful artwork faithfully.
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
      // Rich letterpress gamma curve keeps thin serif & Bengali font stems dark and crisp at 1x
      const darkened = Math.pow(norm, 1.88);
      const scale = norm > 0.001 ? darkened / norm : 0;

      data[i] = Math.max(6, Math.round(r * scale));
      data[i + 1] = Math.max(5, Math.round(g * scale));
      data[i + 2] = Math.max(4, Math.round(b * scale));
    }

    ctx.putImageData(img, 0, 0);
  } catch {
    // Graceful skip if readback is restricted
  }
}

/**
 * Persistent PDF session renderer with:
 * - Authentic uncoated cotton-rag book paper texture composited via `multiply` (works on ALL PDFs!)
 * - 2.4K vector rasterization + letterpress ink darkening
 * - Subtle 2.5% reverse-page ink bleed-through
 * - Zero box-filtered mipmap blur (Mip 0 paired with 4-tap RGSS shader in FlipbookScene)
 */
export class PdfBookSession {
  private loadingTask: PDFDocumentLoadingTask | null = null;
  private pdf: PDFDocumentProxy | null = null;
  private cache = new Map<string, CacheEntry>();
  private inFlight = new Map<string, Promise<THREE.CanvasTexture | null>>();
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
    this.maxCacheEntries = options?.maxCacheEntries ?? 10;
    this.maxAnisotropy = options?.maxAnisotropy ?? 16;
    this.targetWidth = options?.targetWidth ?? 2048;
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
      if (this.isDisposed) {
        revPage.cleanup();
        return;
      }
      const baseVp = revPage.getViewport({ scale: 1 });
      const lowScale = clamp(320 / Math.max(baseVp.width, 1), 0.25, 0.75);
      const vp = revPage.getViewport({ scale: lowScale });

      const scratch = document.createElement('canvas');
      scratch.width = Math.max(1, Math.round(vp.width));
      scratch.height = Math.max(1, Math.round(vp.height));
      const sCtx = scratch.getContext('2d');
      if (sCtx) {
        sCtx.fillStyle = '#ffffff';
        sCtx.fillRect(0, 0, scratch.width, scratch.height);
        await revPage.render({
          canvas: scratch,
          canvasContext: sCtx,
          viewport: vp,
        }).promise;

        targetCtx.save();
        targetCtx.globalAlpha = 0.025;
        targetCtx.globalCompositeOperation = 'multiply';
        targetCtx.translate(targetW, 0);
        targetCtx.scale(-1, 1);
        targetCtx.drawImage(scratch, 0, 0, targetW, targetH);
        targetCtx.restore();
      }
      revPage.cleanup();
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
    if (this.isDisposed || !this.pdf) return null;

    const page = await this.pdf.getPage(pageNum);
    if (this.isDisposed) {
      page.cleanup();
      return null;
    }

    const baseViewport = page.getViewport({ scale: 1 });
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const maxCap = window.innerWidth < 760 ? 1720 : 2400;
    const effectiveWidth = Math.min(this.targetWidth * Math.min(dpr, 1.35), maxCap);
    const scale = clamp(
      effectiveWidth / Math.max(baseViewport.width, 1),
      1.1,
      4.0
    );
    const viewport = page.getViewport({ scale });

    const pageW = Math.max(1, Math.round(viewport.width));
    const pageH = Math.max(1, Math.round(viewport.height));

    // Step 1: Render crisp PDF ink onto a pure white scratch canvas
    const inkCanvas = document.createElement('canvas');
    inkCanvas.width = pageW;
    inkCanvas.height = pageH;
    const inkCtx = inkCanvas.getContext('2d', {
      alpha: false,
      willReadFrequently: true,
    });
    if (!inkCtx) {
      page.cleanup();
      return null;
    }

    inkCtx.fillStyle = '#ffffff';
    inkCtx.fillRect(0, 0, pageW, pageH);
    await page.render({ canvas: inkCanvas, canvasContext: inkCtx, viewport }).promise;
    page.cleanup();

    if (this.isDisposed) {
      inkCanvas.width = 0;
      inkCanvas.height = 0;
      return null;
    }

    // Sharpen thin letterpress ink strokes cleanly before compositing onto paper
    enhancePrintInkContrast(inkCtx, pageW, pageH);

    // Step 2: Stamp authentic cotton-rag book paper texture onto the final canvas
    const finalCanvas = document.createElement('canvas');
    finalCanvas.width = pageW;
    finalCanvas.height = pageH;
    const ctx = finalCanvas.getContext('2d', { alpha: false });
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

    // Step 3: Subtle 2.5% reverse-side paper ink bleed-through
    await this.drawReverseBleedThrough(ctx, pageW, pageH, pageNum);

    if (this.isDisposed) {
      inkCanvas.width = 0;
      inkCanvas.height = 0;
      finalCanvas.width = 0;
      finalCanvas.height = 0;
      return null;
    }

    // Step 4: Multiply crisp black PDF ink directly INTO the real book paper texture!
    // White PDF backgrounds vanish cleanly into our tactile cotton-rag paper!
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

    // Disable blurry auto box-mipmaps — paired with our 4-tap RGSS supersampling shader
    // on full-resolution Mip 0 for 100% uniform print sharpness across the entire page!
    const texture = new THREE.CanvasTexture(finalCanvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = this.maxAnisotropy;
    texture.generateMipmaps = false;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.needsUpdate = true;

    this.cache.set(key, {
      texture,
      lastUsed: ++this.tickCounter,
    });
    this.evictOldEntries();

    return texture;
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

  public async dispose(): Promise<void> {
    this.isDisposed = true;
    for (const entry of this.cache.values()) {
      entry.texture.dispose();
    }
    this.cache.clear();
    this.inFlight.clear();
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
