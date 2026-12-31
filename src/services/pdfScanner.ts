/*! Foliora Flipbook — Copyright (c) 2026 Mansurul Hakim Shakib <mansurulhakim@gmail.com> */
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
import {
  convertBijoyToUnicode,
  isBijoyFontName,
  looksLikeBijoyText,
  repairBengaliUnicodeOrder,
} from './bijoyConverter';
import { generateModernCoverBlob } from './coverGenerator';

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

/**
 * Converts Bengali (০-৯), Devanagari (०-९), Arabic-Indic (٠-٩), Persian (۰-۹),
 * and fullwidth numerals into standard ASCII digits for universal page number parsing.
 */
function toAsciiDigits(input: string): string {
  return input
    .replace(/[\u09E6-\u09EF]/g, (c) => String(c.charCodeAt(0) - 0x09e6))
    .replace(/[\u0966-\u096F]/g, (c) => String(c.charCodeAt(0) - 0x0966))
    .replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (c) => String(c.charCodeAt(0) - 0x06f0))
    .replace(/[\uFF10-\uFF19]/g, (c) => String(c.charCodeAt(0) - 0xff10));
}

function stripControlChars(input: string): string {
  let out = '';
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    if (
      code === 0x09 ||
      code === 0x0a ||
      code === 0x0d ||
      (code >= 0x20 && code !== 0x7f && code !== 0xfeff)
    ) {
      out += input[i];
    }
  }
  return out;
}

/**
 * Normalizes extracted PDF Unicode text cleanly for Bengali, Indic, Arabic/Urdu, CJK, and Latin:
 * - Converts legacy Bijoy ANSI Bengali when detected
 * - Normalizes Arabic Presentation Forms-A/B (\uFB50-\uFEFF) into standard Arabic letters
 * - Preserves ZWNJ/ZWJ required by Bengali/Indic conjuncts
 * - Repairs split two-part Bengali vowels & orphaned pre-base matras without disturbing valid Unicode
 */
export function normalizeExtractedText(raw: string, forceBijoy = false): string {
  if (!raw) return '';

  let text = stripControlChars(raw);

  // Convert legacy Bijoy ANSI Bengali into Unicode before Unicode normalization
  if (forceBijoy || looksLikeBijoyText(text)) {
    text = convertBijoyToUnicode(text);
  }

  // Normalize ONLY Arabic Presentation Forms-A/B (common in Arabic/Quran/Urdu PDFs) into standard letters
  text = text.replace(/[\uFB50-\uFDFF\uFE70-\uFEFF]+/g, (m) =>
    m.normalize('NFKC')
  );

  // Repair Bengali/Indic nukta composition, combining spacing, split vowels, and orphaned pre-base matras
  text = repairBengaliUnicodeOrder(text, false);

  return text.replace(/[ \t\u00A0]+/g, ' ').trim();
}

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
 * Renders any 1-based page of a PDF document into a crisp cover thumbnail Blob.
 */
async function renderCoverThumbnail(
  pdf: PDFDocumentProxy,
  pageNumber = 1,
  targetWidth = 760
): Promise<{ coverBlob: Blob | null; coverAspectRatio: number }> {
  const safePage = clamp(Math.round(pageNumber), 1, pdf.numPages);
  const page = await pdf.getPage(safePage);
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

  // Natural matte book-paper ground so PDF-page covers never look blown-out bright on the 3D shelf
  ctx.fillStyle = '#f0ebe0';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({ canvas, canvasContext: ctx, viewport }).promise;

  // Subtle matte paper print-albedo tone down so pure-white PDF pages look like real printed covers
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = '#f2ede3';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.restore();

  const coverBlob = await canvasToCompressedBlob(canvas);

  page.cleanup();
  canvas.width = 0;
  canvas.height = 0;

  return { coverBlob, coverAspectRatio: aspectRatio };
}

/**
 * Extracts a specific PDF page (Page 1 or any chosen page) as a book cover Blob
 * when the user explicitly selects a PDF page cover during upload.
 */
export async function renderPdfPageAsCover(
  pdfBlob: Blob,
  pageNumber: number,
  targetWidth = 760
): Promise<{ coverBlob: Blob | null; coverAspectRatio: number }> {
  const buffer = await pdfBlob.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(buffer),
    isOffscreenCanvasSupported: false,
    isImageDecoderSupported: false,
  });
  const pdf = await loadingTask.promise;
  try {
    return await renderCoverThumbnail(pdf, pageNumber, targetWidth);
  } finally {
    await loadingTask.destroy();
  }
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
 * Extracts the native embedded PDF outline (bookmarks) recursively in any Unicode language.
 */
async function extractNativeOutline(pdf: PDFDocumentProxy): Promise<TocItem[]> {
  const rawOutline = (await pdf.getOutline()) as RawOutlineNode[] | null;
  if (!rawOutline || rawOutline.length === 0) return [];

  const result: TocItem[] = [];

  async function walk(nodes: RawOutlineNode[], level: number): Promise<void> {
    for (const node of nodes) {
      if (result.length >= 200) return;
      const title = normalizeExtractedText(node.title || '');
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

const COMBINING_START_RE = /^[\p{M}\u200C\u200D]/u;
const JOINER_END_RE = /[\u09CD\u094D\u0B4D\u0C4D\u0D4D\u200C\u200D]$/;
const RTL_SCRIPT_RE = /[\u0590-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;

/**
 * Groups PDF.js text items on a page into visual lines ordered top-to-bottom while
 * PRESERVING logical stream order inside words (critical so Bengali pre-base matras
 * `ি`, `ে`, `ৈ`, reph `র্`, Devanagari conjuncts, and Arabic RTL letters are never
 * scrambled by naive per-glyph X sorting!). Also detects & converts Bijoy ANSI fonts.
 */
async function extractPageLines(
  pdf: PDFDocumentProxy,
  pageNum: number
): Promise<TextLine[]> {
  const page = await pdf.getPage(pageNum);
  const textContent = await page.getTextContent();
  page.cleanup();

  const styles = (textContent.styles ?? {}) as Record<
    string,
    { fontFamily?: string } | undefined
  >;

  interface Fragment {
    str: string;
    x: number;
    endX: number;
    y: number;
    fontSize: number;
    order: number;
    isBijoy: boolean;
  }

  const fragments: Fragment[] = [];
  let order = 0;

  for (const rawItem of textContent.items) {
    if (!('str' in rawItem)) continue;
    const rawStr = rawItem.str;
    if (!rawStr) continue;
    if (!rawStr.trim() && (!rawItem.width || rawItem.width <= 0)) continue;

    const tx = rawItem.transform;
    const fontSize = Math.hypot(tx[0], tx[1]) || Math.abs(tx[3]) || 10;
    const x = tx[4];
    const y = tx[5];
    const width =
      typeof rawItem.width === 'number' && rawItem.width > 0
        ? rawItem.width
        : rawStr.length * fontSize * 0.42;

    const fontName = 'fontName' in rawItem ? String(rawItem.fontName ?? '') : '';
    const fontFamily = styles[fontName]?.fontFamily ?? '';
    const isBijoy = isBijoyFontName(fontName) || isBijoyFontName(fontFamily);

    fragments.push({
      str: rawStr,
      x,
      endX: x + width,
      y,
      fontSize,
      order: order++,
      isBijoy,
    });
  }

  if (fragments.length === 0) return [];

  // Step 1: Bucket fragments into horizontal lines by Y proximity while KEEPING stream order
  interface LineBucket {
    y: number;
    maxFontSize: number;
    frags: Fragment[];
  }
  const buckets: LineBucket[] = [];

  for (const frag of fragments) {
    let matched: LineBucket | null = null;
    let bestDy = Infinity;
    for (const b of buckets) {
      const yTol = Math.max(4, Math.min(frag.fontSize, b.maxFontSize) * 0.48);
      const dy = Math.abs(b.y - frag.y);
      if (dy <= yTol && dy < bestDy) {
        bestDy = dy;
        matched = b;
      }
    }
    if (matched) {
      matched.frags.push(frag);
      matched.maxFontSize = Math.max(matched.maxFontSize, frag.fontSize);
    } else {
      buckets.push({
        y: frag.y,
        maxFontSize: frag.fontSize,
        frags: [frag],
      });
    }
  }

  // Sort lines top-to-bottom on the page
  buckets.sort((a, b) => b.y - a.y);

  const outputLines: TextLine[] = [];

  for (const bucket of buckets) {
    // Keep original stream order first to stitch contiguous intra-word runs without scrambling matras
    bucket.frags.sort((a, b) => a.order - b.order);

    interface TextRun {
      text: string;
      minX: number;
      maxX: number;
      fontSize: number;
      lastFontSize: number;
      order: number;
      hasBijoy: boolean;
    }

    const runs: TextRun[] = [];
    for (const frag of bucket.frags) {
      const prev = runs[runs.length - 1];
      const fragText = frag.isBijoy
        ? convertBijoyToUnicode(frag.str)
        : frag.str;

      if (prev) {
        const gap = frag.x - prev.maxX;
        const backJump = prev.minX - frag.endX;
        const isCombiningOrConjunct =
          COMBINING_START_RE.test(fragText) || JOINER_END_RE.test(prev.text);
        const sameColumnFlow =
          isCombiningOrConjunct ||
          (gap >= -frag.fontSize * 0.85 && gap <= frag.fontSize * 1.15 && backJump <= frag.fontSize * 0.75);

        if (sameColumnFlow) {
          const spaceThreshold = Math.max(
            1.6,
            Math.min(prev.lastFontSize, frag.fontSize) * 0.24
          );
          const alreadySeparated =
            /\s$/.test(prev.text) || /^\s/.test(fragText);

          if (!alreadySeparated && !isCombiningOrConjunct && gap > spaceThreshold) {
            prev.text += ' ' + fragText;
          } else {
            prev.text += fragText;
          }
          prev.minX = Math.min(prev.minX, frag.x);
          prev.maxX = Math.max(prev.maxX, frag.endX);
          prev.fontSize = Math.max(prev.fontSize, frag.fontSize);
          prev.lastFontSize = frag.fontSize;
          prev.hasBijoy = prev.hasBijoy || frag.isBijoy;
          continue;
        }
      }

      runs.push({
        text: fragText,
        minX: frag.x,
        maxX: frag.endX,
        fontSize: frag.fontSize,
        lastFontSize: frag.fontSize,
        order: frag.order,
        hasBijoy: frag.isBijoy,
      });
    }

    // Order distinct separated runs on the line: Right-to-Left for Arabic/Urdu/Hebrew, Left-to-Right otherwise
    const combinedRaw = runs.map((r) => r.text).join(' ');
    const isRtlLine = RTL_SCRIPT_RE.test(combinedRaw);
    if (runs.length > 1) {
      runs.sort((a, b) =>
        isRtlLine ? b.minX - a.minX : a.minX - b.minX
      );
    }

    const joined = runs.map((r) => r.text.trim()).filter(Boolean).join(' ');
    const allBijoy = runs.length > 0 && runs.every((r) => r.hasBijoy);
    const normalized = normalizeExtractedText(joined, allBijoy);

    if (normalized.length > 0) {
      outputLines.push({
        text: normalized,
        fontSize: bucket.maxFontSize,
        y: bucket.y,
      });
    }
  }

  return outputLines;
}

// Universal multilingual Contents headers (English, Bengali, Hindi, Arabic/Urdu, CJK, European)
const CONTENTS_HEADER_RE =
  /^(table\s+of\s+contents|contents|index|সূচীপত্র|সূচিপত্র|বিষয়সূচি|বিষয়সূচী|বিষয়সূচি|বিষয়সূচী|অনুক্রমণিকা|विषय[\s-]?सूची|अनुक्रमणिका|فهرس|فهرست|المحتويات|محتويات|فهرس\s+المحتويات|فهرس\s+السور|目录|目錄|目次|목차|sommaire|table\s+des\s+matières|inhaltsverzeichnis|inhalt|índice|contenido|содержание|оглавление)$/i;

// Universal multilingual chapter/section/surah heading prefixes
const CHAPTER_HEADING_RE =
  /^(chapter|part|section|unit|lesson|module|appendix|prologue|epilogue|preface|foreword|introduction|conclusion|acknowledg(?:e)?ments|bibliography|references|অধ্যায়|অধ্যায়|প্রথম\s+অধ্যায়|দ্বিতীয়\s+অধ্যায়|তৃতীয়\s+অধ্যায়|পর্ব|খণ্ড|খন্ড|পরিচ্ছেদ|অনুচ্ছেদ|ভাগ|পাঠ|ভূমিকা|প্রস্তাবনা|মুখবন্ধ|প্রাককথন|উপসংহার|পরিশিষ্ট|উৎসর্গ|সূচনা|অবতরণিকা|अध्याय|भाग|खंड|प्रस्तावना|भूमिका|उपसंहार|سورة|سُورَة|الجزء|جُزْء|الفصل|الباب|القسم|المقدمة|الخاتمة|باب|فصل|مقدمہ|chapitre|kapitel|capítulo|capitolo|глава|часть|第[\d০-৯一二三四五六七八九十百]+[章节回部篇]|제\s*\d+\s*[장절편])/iu;

// Matches numbered headings in ASCII, Bengali (০-৯), Devanagari, Arabic-Indic, or Roman numerals
const NUMBERED_HEADING_RE =
  /^([\d\u09E6-\u09EF\u0966-\u096F\u0660-\u0669\u06F0-\u06F9]{1,2}(?:[.\u0964][\d\u09E6-\u09EF\u0966-\u096F\u0660-\u0669\u06F0-\u06F9]{1,2})?|[IVXLCM]{1,5})[.):\-\s\u0964]+\S+/u;

// Matches printed TOC rows ending with a page number in any numeral script (ASCII/Bengali/Arabic/Devanagari)
const TOC_LINE_WITH_PAGE_RE =
  /^(.{2,95}?)(?:[\s.·…_—–-]{2,}|\s+)([\d\u09E6-\u09EF\u0966-\u096F\u0660-\u0669\u06F0-\u06F9]{1,4})$/u;

const PURE_NUMBER_RE =
  /^[\d\u09E6-\u09EF\u0966-\u096F\u0660-\u0669\u06F0-\u06F9\s\-–—]+$/u;

/**
 * Detects garbled PDF headings caused by broken `ToUnicode` CMaps, Private Use Area glyphs,
 * corrupted Bengali/Indic vowel-sign soup, or unconverted legacy ASCII mojibake.
 */
function isGarbledLegacyHeading(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return true;

  // Reject Unicode replacement characters (\uFFFD) or Private Use Area glyphs (\uE000-\uF8FF)
  if (/[\uFFFD\uE000-\uF8FF]/.test(trimmed)) return true;

  const hasBengali = /[\u0980-\u09FF]/.test(trimmed);
  const hasIndic = /[\u0900-\u0DFF]/.test(trimmed);
  if (hasIndic) {
    // Reject impossible broken Bengali/Indic sequences from corrupted font ToUnicode tables:
    // e.g. double virama (্্), trailing standalone virama, or 3+ consecutive vowel/combining marks
    if (/(\u09CD\u09CD|\u094D\u094D)/.test(trimmed)) return true;
    if (/[\u09BE-\u09CC]{3,}|[\u093E-\u094C]{3,}/.test(trimmed)) return true;
    if (hasBengali) {
      const bnConsonants = (trimmed.match(/[\u0985-\u09B9\u09DC-\u09DF]/g) ?? []).length;
      const bnMarks = (trimmed.match(/[\u09BE-\u09CD\u0981-\u0983]/g) ?? []).length;
      // Healthy Bengali text always has more base letters than vowel/virama marks
      if (bnMarks >= 3 && bnConsonants === 0) return true;
      if (bnMarks >= 4 && bnMarks > bnConsonants * 1.45) return true;
    }
    return false;
  }

  // Valid Arabic, Cyrillic, CJK, Hangul, Greek are not ASCII mojibake
  if (/[\u0600-\u06FF\u0400-\u04FF\u4E00-\u9FFF\u3040-\u30FF\uAC00-\uD7AF\u0370-\u03FF]/.test(trimmed)) {
    return false;
  }

  // Legacy ASCII-encoded non-Unicode PDFs mix syntax punctuation (<, >, {, }, |, \, ?, ^, `, ~) inside words
  const mojibakeSymbols = (trimmed.match(/[<>{}|\\^`~]/g) ?? []).length;
  if (mojibakeSymbols >= 2) return true;
  const weirdInternalPunct = (trimmed.match(/[A-Za-z][?"'\\|<>{}][A-Za-z]/g) ?? []).length;
  if (weirdInternalPunct >= 1) return true;
  const nonSpace = trimmed.replace(/\s+/g, '');
  const symCount = (nonSpace.match(/[^A-Za-z0-9.,:;()'"&/\-–—]/g) ?? []).length;
  if (nonSpace.length >= 6 && symCount / nonSpace.length > 0.16) return true;

  const tokens = trimmed.split(/\s+/);
  let gibberishTokens = 0;
  for (const tok of tokens) {
    if (/[a-z][A-Z][a-z]/.test(tok) && !/^(Mc|Mac|iOS|iPhone|eBook|JavaScript|TypeScript|GitHub)/.test(tok)) {
      gibberishTokens++;
    } else if (/[A-Za-z]\d[A-Za-z]/.test(tok) || /\d[A-Za-z]{2,}\d/.test(tok)) {
      gibberishTokens++;
    }
  }
  return tokens.length >= 2 && gibberishTokens / tokens.length >= 0.4;
}

/**
 * Universal fallback heuristic TOC scanner for any language when a PDF lacks embedded bookmarks:
 * 1) Detects printed Contents pages in early pages (supports Bengali/Arabic/Devanagari/ASCII numerals).
 * 2) Scans page headings using multilingual chapter patterns + language-agnostic font-size outliers.
 */
async function extractHeuristicToc(
  pdf: PDFDocumentProxy,
  onProgress?: (p: ScanProgress) => void
): Promise<TocItem[]> {
  const numPages = pdf.numPages;

  // Step 1: Look for a printed Table of Contents in the first 14 pages
  const contentsLimit = Math.min(numPages, 14);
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
        const match = line.text.match(TOC_LINE_WITH_PAGE_RE);
        if (!match) continue;

        const rawTitle = match[1].replace(/[.\s·…_—–-]+$/, '').trim();
        const asciiNumStr = toAsciiDigits(match[2]);
        const targetPage = parseInt(asciiNumStr, 10);

        if (
          rawTitle.length >= 2 &&
          !PURE_NUMBER_RE.test(rawTitle) &&
          !isGarbledLegacyHeading(rawTitle) &&
          Number.isFinite(targetPage) &&
          targetPage >= 1 &&
          targetPage <= numPages
        ) {
          const asciiStart = toAsciiDigits(rawTitle);
          parsedContentsEntries.push({
            id: generateId(),
            title: rawTitle,
            page: targetPage,
            level: /^\d+\.\d+/.test(asciiStart) ? 1 : 0,
          });
          pageMatches++;
        }
      }
      if (!hasHeader && pageMatches === 0 && parsedContentsEntries.length >= 3) {
        break;
      }
    }

    if (p % 4 === 0) await yieldToMain();
  }

  if (parsedContentsEntries.length >= 2) {
    return deduplicateToc(parsedContentsEntries).slice(0, 80);
  }

  // Step 2: Language-agnostic typography & multilingual chapter heading scan
  const maxPagesToScan = Math.min(numPages, 90);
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
      if (l.text.length >= 8) {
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
  const headingThreshold = Math.max(medianFont * 1.28, medianFont + 2.6);

  const headings: TocItem[] = [];
  for (const { page, lines } of pageTopLines) {
    if (page === 1 && numPages > 3) continue; // Page 1 is normally the cover

    for (let i = 0; i < Math.min(lines.length, 5); i++) {
      const line = lines[i];
      const text = line.text.trim();
      if (text.length < 2 || text.length > 95) continue;
      if (PURE_NUMBER_RE.test(text)) continue;
      if (isGarbledLegacyHeading(text)) continue;

      const isExplicitChapter = CHAPTER_HEADING_RE.test(text);
      const isLargeHeading =
        line.fontSize >= headingThreshold &&
        (i <= 2 || NUMBERED_HEADING_RE.test(text));

      if (isExplicitChapter || isLargeHeading) {
        let combinedTitle = text;
        // Combine standalone labels like "অধ্যায় ১" / "Chapter 1" with their subtitle on the next line
        if (
          /^((chapter|part|section|unit|অধ্যায়|অধ্যায়|পর্ব|খণ্ড|খন্ড|পরিচ্ছেদ|अध्याय|الفصل|سورة|الباب)\s+[\d\u09E6-\u09EF\u0966-\u096F\u0660-\u0669IVXLCM]+)$/iu.test(
            text
          ) &&
          lines[i + 1] &&
          lines[i + 1].text.length >= 2 &&
          lines[i + 1].text.length <= 75 &&
          !PURE_NUMBER_RE.test(lines[i + 1].text) &&
          !isGarbledLegacyHeading(lines[i + 1].text) &&
          lines[i + 1].fontSize >= medianFont * 1.05
        ) {
          combinedTitle = `${text}: ${lines[i + 1].text.trim()}`;
        }

        const asciiStart = toAsciiDigits(combinedTitle);
        headings.push({
          id: generateId(),
          title: combinedTitle,
          page,
          level: /^\d+\.\d+/.test(asciiStart) ? 1 : 0,
        });
        break;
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
 * Extracts metadata title/author, Page 1 cover image, and multilingual Table of Contents.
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
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(buffer),
    isOffscreenCanvasSupported: false,
    isImageDecoderSupported: false,
  });
  const pdf = await loadingTask.promise;

  try {
    let metaTitle = '';
    let metaAuthor = '';
    try {
      const meta = await pdf.getMetadata();
      const info = meta.info as Record<string, unknown> | undefined;
      if (info && typeof info.Title === 'string' && info.Title.trim().length > 1) {
        const candidate = normalizeExtractedText(info.Title);
        if (
          candidate.length > 1 &&
          !isGarbledLegacyHeading(candidate) &&
          !/^(microsoft word|untitled|document\d*)$/i.test(candidate)
        ) {
          metaTitle = candidate;
        }
      }
      if (info && typeof info.Author === 'string') {
        const candidateAuthor = normalizeExtractedText(info.Author);
        if (candidateAuthor && !isGarbledLegacyHeading(candidateAuthor)) {
          metaAuthor = candidateAuthor;
        }
      }
    } catch {
      // Metadata optional
    }

    const title = metaTitle || cleanFileNameToTitle(file.name);

    onProgress?.({
      stage: 'cover',
      percent: 28,
      message: 'Designing crisp book cover…',
    });

    let coverAspectRatio = 0.71;
    try {
      const p1 = await pdf.getPage(1);
      const vp = p1.getViewport({ scale: 1 });
      if (vp.height > 0) {
        coverAspectRatio = clamp(vp.width / vp.height, 0.58, 0.88);
      }
      p1.cleanup();
    } catch {
      coverAspectRatio = 0.71;
    }

    const randomDesignSeed = Math.floor(Math.random() * 100000);
    const coverBlob = await generateModernCoverBlob(
      title,
      metaAuthor,
      randomDesignSeed
    );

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
 * Lightweight single-page PDF renderer used for quick page inspection.
 */
export async function renderPdfPageToCanvas(
  pdfBlob: Blob,
  pageNumber: number,
  canvas: HTMLCanvasElement,
  maxWidth = 760
): Promise<number> {
  const buffer = await pdfBlob.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(buffer),
    isOffscreenCanvasSupported: false,
    isImageDecoderSupported: false,
  });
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
