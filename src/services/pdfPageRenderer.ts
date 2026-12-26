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
 * and renders pages to crisp HiDPI Three.js CanvasTextures backed by an LRU cache.
 * Automatically pre-renders adjacent pages and disposes evicted textures to keep
 * mobile GPU/RAM usage low even on 500+ page PDFs.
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
    this.maxAnisotropy = options?.maxAnisotropy ?? 8;
    this.targetWidth = options?.targetWidth ?? 960;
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

    // Inspect page 1 (or page 2 if present) to lock accurate physical book proportions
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

  /**
   * Returns a cached texture immediately if available without triggering async work.
   */
  public peekTexture(
    pageNum: number,
    side: PageSide
  ): THREE.CanvasTexture | null {
    const entry = this.cache.get(this.cacheKey(pageNum, side));
    if (!entry) return null;
    entry.lastUsed = ++this.tickCounter;
    return entry.texture;
  }

  /**
   * Renders (or fetches from LRU cache) a crisp HiDPI page texture with subtle
   * real-paper warmth and spine-gutter shading baked onto the inner edge.
   */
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
    const effectiveWidth = Math.min(this.targetWidth * Math.min(dpr, 1.5), 1440);
    const scale = clamp(effectiveWidth / Math.max(baseViewport.width, 1), 0.5, 2.6);
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      page.cleanup();
      return null;
    }

    // Natural warm archival paper base
    ctx.fillStyle = '#fbf7ee';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvas, canvasContext: ctx, viewport }).promise;
    page.cleanup();

    if (this.isDisposed) {
      canvas.width = 0;
      canvas.height = 0;
      return null;
    }

    // Subtle organic spine-gutter ambient occlusion shadow for real-book depth
    const gutterWidth = Math.round(canvas.width * 0.11);
    if (side === 'left') {
      const grad = ctx.createLinearGradient(
        canvas.width - gutterWidth,
        0,
        canvas.width,
        0
      );
      grad.addColorStop(0, 'rgba(32, 20, 10, 0)');
      grad.addColorStop(0.55, 'rgba(32, 20, 10, 0.045)');
      grad.addColorStop(0.88, 'rgba(28, 17, 8, 0.14)');
      grad.addColorStop(1, 'rgba(20, 11, 5, 0.28)');
      ctx.fillStyle = grad;
      ctx.fillRect(canvas.width - gutterWidth, 0, gutterWidth, canvas.height);
    } else if (side === 'right') {
      const grad = ctx.createLinearGradient(0, 0, gutterWidth, 0);
      grad.addColorStop(0, 'rgba(20, 11, 5, 0.28)');
      grad.addColorStop(0.12, 'rgba(28, 17, 8, 0.14)');
      grad.addColorStop(0.45, 'rgba(32, 20, 10, 0.045)');
      grad.addColorStop(1, 'rgba(32, 20, 10, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, gutterWidth, canvas.height);
    } else {
      // Single-page mode: very gentle left-binding shade
      const singleGutter = Math.round(canvas.width * 0.065);
      const grad = ctx.createLinearGradient(0, 0, singleGutter, 0);
      grad.addColorStop(0, 'rgba(24, 14, 7, 0.18)');
      grad.addColorStop(0.45, 'rgba(28, 17, 8, 0.04)');
      grad.addColorStop(1, 'rgba(28, 17, 8, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, singleGutter, canvas.height);
    }

    // Subtle outer-edge paper vignette
    ctx.strokeStyle = 'rgba(72, 54, 34, 0.08)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, canvas.width - 2, canvas.height - 2);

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

  /**
   * Pre-renders neighbor pages cleanly in the background so page flips feel instant.
   */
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
