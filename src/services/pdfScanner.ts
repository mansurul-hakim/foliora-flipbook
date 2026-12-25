import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type {
  ScannedPdfResult,
  ScanProgress,
  TocItem,
  TocSource,
} from '../types/book';
import { clamp, cleanFileNameToTitle, generateId } from '../utils/format';

// Bundle the worker locally via Vite `?url` so scanning works 100% offline.
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface RawOutlineNode {
  title: string;
  dest: string | unknown[] | null;
  items?: RawOutlineNode[];
}

interface TextLine {
  text: string;
  fontSize: number;
  y: number;
}

const yieldToMain = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 0));

async function canvasToCompressedBlob(
  canvas: HTMLCanvasElement
): Promise<Blob | null> {
  const tryEncode = (type: string, quality: number) =>
    new Promise<Blob | null>((resolve) => {
      canvas.toBlob((blob) => resolve(blob), type, quality);
    });

  const webp = await tryEncode('image/webp', 0.85);
  if (webp && webp.size > 0) return webp;
  return tryEncode('image/jpeg', 0.86);
}

/**
 * Renders page 1 of a PDF document into a crisp, lightweight cover thumbnail.
 */
async function renderCoverThumbnail(
  pdf: PDFDocumentProxy,
  targetWidth = 420
): Promise<{ coverBlob: Blob | null; coverAspectRatio: number }> {
  const page = await pdf.getPage(1);
  const baseViewport = page.getViewport({ scale: 1 });
  const aspectRatio =
    baseViewport.height > 0 ? baseViewport.width / baseViewport.height : 0.707;
  const scale = clamp(targetWidth / Math.max(baseViewport.width, 1), 0.25, 2.5);
  const viewport = page.getViewport({ scale });

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    page.cleanup();
    return { coverBlob: null, coverAspectRatio: aspectRatio };
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({ canvas, canvasContext: ctx, viewport }).promise;
  const coverBlob = await canvasToCompressedBlob(canvas);

  page.cleanup();
  canvas.width = 0;
  canvas.height = 0;

  return { coverBlob, coverAspectRatio: aspectRatio };
}

/**
 * Resolves a PDF outline destination into a 1-based page number.
 */
async function resolveDestToPage(
  pdf: PDFDocumentProxy,
  dest: string | unknown[] | null
): Promise<number | null> {
  if (!dest) return null;
  try {
    const explicitDest =
      typeof dest === 'string' ? await pdf.getDestination(dest) : dest;
    if (!Array.isArray(explicitDest) || explicitDest.length === 0) return null;

    const ref = explicitDest[0];
    if (typeof ref === 'number') {
      return clamp(ref + 1, 1, pdf.numPages);
    }
    if (ref && typeof ref === 'object') {
      const pageIdx = await pdf.getPageIndex(ref as never);
      return clamp(pageIdx + 1, 1, pdf.numPages);
    }
  } catch {
    // Ignore malformed destinations
  }
  return null;
}

/**
 * Extracts the native embedded PDF outline (bookmarks) recursively.
 */
async function extractNativeOutline(pdf: PDFDocumentProxy): Promise<TocItem[]> {
  const rawOutline = (await pdf.getOutline()) as RawOutlineNode[] | null;
  if (!rawOutline || rawOutline.length === 0) return [];

  const result: TocItem[] = [];

  async function walk(nodes: RawOutlineNode[], level: number): Promise<void> {
    for (const node of nodes) {
      if (result.length >= 200) return;
      const title = (node.title || '').replace(/\s+/g, ' ').trim();
      const page = await resolveDestToPage(pdf, node.dest);
      if (title && page !== null) {
        result.push({
          id: generateId(),
          title,
          page,
          level: Math.min(level, 3),
        });
      }
      if (node.items && node.items.length > 0) {
        await walk(node.items, level + 1);
      }
    }
  }

  await walk(rawOutline, 0);
  return result;
}

/**
 * Groups PDF.js text items on a page into visual lines ordered top-to-bottom.
 */
async function extractPageLines(
  pdf: PDFDocumentProxy,
  pageNum: number
): Promise<TextLine[]> {
  const page = await pdf.getPage(pageNum);
  const textContent = await page.getTextContent();
  page.cleanup();

  interface Fragment {
    str: string;
    x: number;
    y: number;
    fontSize: number;
  }

  const fragments: Fragment[] = [];
  for (const rawItem of textContent.items) {
    if (!('str' in rawItem)) continue;
    const str = rawItem.str;
    if (!str || !str.trim()) continue;
    const tx = rawItem.transform;
    const fontSize = Math.hypot(tx[0], tx[1]) || Math.abs(tx[3]) || 10;
    fragments.push({
      str,
      x: tx[4],
      y: tx[5],
      fontSize,
    });
  }

  // Sort top-to-bottom (higher Y first in PDF coordinates), then left-to-right
  fragments.sort((a, b) => {
    if (Math.abs(b.y - a.y) > 3.5) return b.y - a.y;
    return a.x - b.x;
  });

  const lines: TextLine[] = [];
  for (const frag of fragments) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(last.y - frag.y) <= Math.max(4, frag.fontSize * 0.45)) {
      last.text = `${last.text} ${frag.str}`.replace(/\s+/g, ' ').trim();
      last.fontSize = Math.max(last.fontSize, frag.fontSize);
    } else {
      lines.push({
        text: frag.str.trim(),
        fontSize: frag.fontSize,
        y: frag.y,
      });
    }
  }

  return lines;
}

const CONTENTS_HEADER_RE =
  /^(table\s+of\s+contents|contents|index|সূচীপত্র|সূচিপত্র)$/i;

const CHAPTER_HEADING_RE =
  /^(chapter|part|section|unit|lesson|module|appendix|prologue|epilogue|preface|foreword|introduction|conclusion|acknowledg(?:e)?ments|bibliography|references|অধ্যায়|অধ্যায়|পর্ব)\b/i;

const NUMBERED_HEADING_RE = /^(\d{1,2}(\.\d{1,2})?|[IVXLCM]{1,5})[.):\-\s]+\S+/;

/**
 * Fallback heuristic TOC scanner when a PDF has no embedded outline.
 * 1) Searches early pages for a printed "Contents" page.
 * 2) Otherwise scans page headings using chapter patterns and font-size outliers.
 */
async function extractHeuristicToc(
  pdf: PDFDocumentProxy,
  onProgress?: (p: ScanProgress) => void
): Promise<TocItem[]> {
  const numPages = pdf.numPages;

  // Step 1: Look for a printed Table of Contents in the first 12 pages
  const contentsLimit = Math.min(numPages, 12);
  const parsedContentsEntries: TocItem[] = [];
  let inContentsSection = false;

  for (let p = 1; p <= contentsLimit; p++) {
    const lines = await extractPageLines(pdf, p);
    const hasHeader = lines.some((l) => CONTENTS_HEADER_RE.test(l.text.trim()));
    if (hasHeader) {
      inContentsSection = true;
    }

    if (inContentsSection) {
      let pageMatches = 0;
      for (const line of lines) {
        if (CONTENTS_HEADER_RE.test(line.text.trim())) continue;
        // Match: "Chapter 1: Getting Started ........ 12" or "1. Intro 5"
        const match = line.text.match(/^(.{3,85}?)(?:[\s.·…_-]{2,}|\s+)(\d{1,4})$/);
        if (!match) continue;
        const rawTitle = match[1].replace(/[.\s·…_-]+$/, '').trim();
        const targetPage = parseInt(match[2], 10);
        if (
          rawTitle.length >= 2 &&
          !/^\d+$/.test(rawTitle) &&
          targetPage >= 1 &&
          targetPage <= numPages
        ) {
          parsedContentsEntries.push({
            id: generateId(),
            title: rawTitle,
            page: targetPage,
            level: /^\d+\.\d+/.test(rawTitle) ? 1 : 0,
          });
          pageMatches++;
        }
      }
      // Stop if we passed the contents pages without finding more entries
      if (!hasHeader && pageMatches === 0 && parsedContentsEntries.length >= 3) {
        break;
      }
    }

    if (p % 4 === 0) await yieldToMain();
  }

  if (parsedContentsEntries.length >= 3) {
    return deduplicateToc(parsedContentsEntries).slice(0, 80);
  }

  // Step 2: Scan pages for prominent chapter/section headings
  const maxPagesToScan = Math.min(numPages, 80);
  const allFontSizes: number[] = [];
  const pageTopLines: Array<{ page: number; lines: TextLine[] }> = [];

  for (let p = 1; p <= maxPagesToScan; p++) {
    onProgress?.({
      stage: 'scanning',
      percent: 45 + Math.round((p / maxPagesToScan) * 45),
      message: `Scanning headings (page ${p} of ${maxPagesToScan})…`,
    });

    const lines = await extractPageLines(pdf, p);
    for (const l of lines) {
      if (l.text.length >= 10) {
        allFontSizes.push(l.fontSize);
      }
    }
    pageTopLines.push({ page: p, lines: lines.slice(0, 8) });

    if (p % 5 === 0) await yieldToMain();
  }

  allFontSizes.sort((a, b) => a - b);
  const medianFont =
    allFontSizes.length > 0
      ? allFontSizes[Math.floor(allFontSizes.length * 0.5)]
      : 11;
  const headingThreshold = Math.max(medianFont * 1.32, medianFont + 3);

  const headings: TocItem[] = [];
  for (const { page, lines } of pageTopLines) {
    if (page === 1 && numPages > 3) continue; // Page 1 is usually the cover

    for (let i = 0; i < Math.min(lines.length, 5); i++) {
      const line = lines[i];
      const text = line.text.trim();
      if (text.length < 3 || text.length > 90) continue;
      if (/^\d+$/.test(text)) continue; // Page number only

      const isExplicitChapter = CHAPTER_HEADING_RE.test(text);
      const isLargeHeading =
        line.fontSize >= headingThreshold &&
        (i <= 2 || NUMBERED_HEADING_RE.test(text));

      if (isExplicitChapter || isLargeHeading) {
        // Combine if line is just "Chapter 1" and next line is the chapter title
        let combinedTitle = text;
        if (
          /^((chapter|part|section|unit|অধ্যায়|অধ্যায়)\s+[\w\d]+)$/i.test(text) &&
          lines[i + 1] &&
          lines[i + 1].text.length >= 2 &&
          lines[i + 1].text.length <= 70 &&
          lines[i + 1].fontSize >= medianFont * 1.1
        ) {
          combinedTitle = `${text}: ${lines[i + 1].text.trim()}`;
        }

        headings.push({
          id: generateId(),
          title: combinedTitle,
          page,
          level: /^\d+\.\d+/.test(combinedTitle) ? 1 : 0,
        });
        break; // At most one primary heading per page for a clean TOC
      }
    }
  }

  return deduplicateToc(headings).slice(0, 60);
}

function deduplicateToc(items: TocItem[]): TocItem[] {
  const seen = new Set<string>();
  const clean: TocItem[] = [];
  for (const item of items) {
    const key = `${item.page}::${item.title.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    clean.push(item);
  }
  return clean;
}

/**
 * Scans an uploaded PDF file in the browser using PDF.js Web Worker.
 * Extracts metadata title/author, Page 1 cover image, and Table of Contents.
 */
export async function scanPdfFile(
  file: File,
  onProgress?: (progress: ScanProgress) => void
): Promise<ScannedPdfResult> {
  onProgress?.({
    stage: 'loading',
    percent: 10,
    message: 'Reading PDF file…',
  });

  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;

  try {
    // 1. Metadata
    let metaTitle = '';
    let metaAuthor = '';
    try {
      const meta = await pdf.getMetadata();
      const info = meta.info as Record<string, unknown> | undefined;
      if (info && typeof info.Title === 'string' && info.Title.trim().length > 1) {
        const candidate = info.Title.trim();
        // Ignore generic boilerplate titles exported by Word/Acrobat
        if (!/^(microsoft word|untitled|document\d*)$/i.test(candidate)) {
          metaTitle = candidate;
        }
      }
      if (info && typeof info.Author === 'string') {
        metaAuthor = info.Author.trim();
      }
    } catch {
      // Metadata optional
    }

    const title = metaTitle || cleanFileNameToTitle(file.name);

    // 2. Render Cover (Page 1)
    onProgress?.({
      stage: 'cover',
      percent: 28,
      message: 'Rendering book cover…',
    });
    const { coverBlob, coverAspectRatio } = await renderCoverThumbnail(pdf);

    // 3. Extract Table of Contents
    onProgress?.({
      stage: 'outline',
      percent: 42,
      message: 'Checking embedded Table of Contents…',
    });

    let toc: TocItem[] = await extractNativeOutline(pdf);
    let tocSource: TocSource = toc.length > 0 ? 'outline' : 'none';

    if (toc.length === 0) {
      toc = await extractHeuristicToc(pdf, onProgress);
      tocSource = toc.length > 0 ? 'heuristic' : 'none';
    }

    onProgress?.({
      stage: 'done',
      percent: 100,
      message: 'Scan complete!',
    });

    return {
      title,
      author: metaAuthor,
      fileName: file.name,
      fileSize: file.size,
      pageCount: pdf.numPages,
      coverBlob,
      coverAspectRatio,
      toc,
      tocSource,
    };
  } finally {
    await loadingTask.destroy();
  }
}

/**
 * Lightweight single-page PDF renderer used for Phase 1 quick page inspection
 * (and foundation for the Phase 3 LRU 3D page texture renderer).
 */
export async function renderPdfPageToCanvas(
  pdfBlob: Blob,
  pageNumber: number,
  canvas: HTMLCanvasElement,
  maxWidth = 760
): Promise<number> {
  const buffer = await pdfBlob.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;
  try {
    const safePage = clamp(pageNumber, 1, pdf.numPages);
    const page = await pdf.getPage(safePage);
    const baseViewport = page.getViewport({ scale: 1 });
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssScale = clamp(maxWidth / Math.max(baseViewport.width, 1), 0.4, 2.5);
    const viewport = page.getViewport({ scale: cssScale * dpr });

    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    canvas.style.width = `${Math.round(viewport.width / dpr)}px`;
    canvas.style.height = `${Math.round(viewport.height / dpr)}px`;

    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#fdfaf3';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport }).promise;
    }
    page.cleanup();
    return pdf.numPages;
  } finally {
    await loadingTask.destroy();
  }
}
