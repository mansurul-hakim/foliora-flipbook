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

/**
 * Keeps a single PDFDocumentProxy open for the lifetime of a reading session
 * and renders pages to 2K print-sharp Three.js CanvasTextures backed by an LRU cache.
 * Includes authentic 2.8% reverse-page ink bleed-through and refined spine-gutter shading.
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

  /**
   * Renders a fast low-res mirrored copy of the physical reverse page to simulate
   * authentic ~2.8% thin-paper ink bleed-through (adds tactile physical realism).
   */
  private async drawReverseBleedThrough(
    targetCtx: CanvasRenderingContext2D,
    targetW: number,
    targetH: number,
    pageNum: number
  ): Promise<void> {
    if (!this.pdf || this.isDisposed || pageNum <= 1) return;
    // Physical reverse side of the same paper sheet
    const reversePageNum = pageNum % 2 === 0 ? pageNum - 1 : pageNum + 1;
    if (reversePageNum < 2 || reversePageNum > this.pageCount) return;

    try {
      const revPage = await this.pdf.getPage(reversePageNum);
      if (this.isDisposed) {
        revPage.cleanup();
        return;
      }
      const baseVp = revPage.getViewport({ scale: 1 });
      const lowScale = clamp(360 / Math.max(baseVp.width, 1), 0.25, 0.85);
      const vp = revPage.getViewport({ scale: lowScale });

      const scratch = document.createElement('canvas');
      scratch.width = Math.max(1, Math.round(vp.width));
      scratch.height = Math.max(1, Math.round(vp.height));
      const sCtx = scratch.getContext('2d');
      if (sCtx) {
        sCtx.fillStyle = '#ffffff';
        sCtx.fillRect(0, 0, scratch.width, scratch.height);
        await revPage.render({ canvas: scratch, canvasContext: sCtx, viewport: vp })
          .promise;

        targetCtx.save();
        targetCtx.globalAlpha = 0.028;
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
      // Bleed-through is purely cosmetic; ignore any failure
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
    // Crisp 2K print-sharp page rendering (up to 2048px width on desktop, 1500px on mobile)
    const maxCap = window.innerWidth < 760 ? 1500 : 2048;
    const effectiveWidth = Math.min(this.targetWidth * Math.min(dpr, 1.35), maxCap);
    const scale = clamp(effectiveWidth / Math.max(baseViewport.width, 1), 0.8, 3.6);
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));

    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) {
      page.cleanup();
      return null;
    }

    // Bright luminous archival book paper base for maximum editorial ink contrast
    ctx.fillStyle = '#faf8f2';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Render crisp front page content
    await page.render({ canvas, canvasContext: ctx, viewport }).promise;
    page.cleanup();

    if (this.isDisposed) {
      canvas.width = 0;
      canvas.height = 0;
      return null;
    }

    // Subtle 2.8% reverse-side paper bleed-through (multiplied gently into the paper)
    await this.drawReverseBleedThrough(ctx, canvas.width, canvas.height, pageNum);

    if (this.isDisposed) {
      canvas.width = 0;
      canvas.height = 0;
      return null;
    }

    // Refined exponential spine-gutter shadow tucked strictly along the inner binding crease
    const gutterWidth = Math.round(canvas.width * 0.095);
    if (side === 'left') {
      const grad = ctx.createLinearGradient(
        canvas.width - gutterWidth,
        0,
        canvas.width,
        0
      );
      grad.addColorStop(0, 'rgba(28, 20, 12, 0)');
      grad.addColorStop(0.55, 'rgba(28, 20, 12, 0.035)');
      grad.addColorStop(0.84, 'rgba(22, 15, 8, 0.13)');
      grad.addColorStop(1, 'rgba(16, 10, 5, 0.30)');
      ctx.fillStyle = grad;
      ctx.fillRect(canvas.width - gutterWidth, 0, gutterWidth, canvas.height);
    } else if (side === 'right') {
      const grad = ctx.createLinearGradient(0, 0, gutterWidth, 0);
      grad.addColorStop(0, 'rgba(16, 10, 5, 0.30)');
      grad.addColorStop(0.16, 'rgba(22, 15, 8, 0.13)');
      grad.addColorStop(0.45, 'rgba(28, 20, 12, 0.035)');
      grad.addColorStop(1, 'rgba(28, 20, 12, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, gutterWidth, canvas.height);
    } else {
      const singleGutter = Math.round(canvas.width * 0.055);
      const grad = ctx.createLinearGradient(0, 0, singleGutter, 0);
      grad.addColorStop(0, 'rgba(20, 14, 8, 0.16)');
      grad.addColorStop(0.5, 'rgba(24, 16, 8, 0.03)');
      grad.addColorStop(1, 'rgba(24, 16, 8, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, singleGutter, canvas.height);
    }

    const texture = new THREE.CanvasTexture(canvas);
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
