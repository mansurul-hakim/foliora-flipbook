export type ShelfTheme = 'warm-wooden' | 'ivory-studio' | 'bright-paper';

export type LightingMode = 'room' | 'window' | 'lamp' | 'candle' | 'dark';

export type SyncStatus = 'local' | 'synced' | 'pending' | 'cloud-only';

export type TocSource = 'outline' | 'heuristic' | 'manual' | 'none';

export type ReadingDirection = 'ltr' | 'rtl';

export interface TocItem {
  id: string;
  title: string;
  page: number; // 1-based page number
  level: number; // 0 = top-level chapter, 1 = subsection, etc.
}

export interface BookRecord {
  id: string;
  title: string;
  author: string;
  fileName: string;
  fileSize: number;
  pageCount: number;
  coverBlob: Blob | null;
  coverAspectRatio: number; // width / height, e.g. ~0.707 for A4
  toc: TocItem[];
  tocSource: TocSource;
  readingDirection?: ReadingDirection; // 'ltr' (default: flip left) or 'rtl' (Quran/Arabic: flip right)
  lastPage: number;
  createdAt: number;
  updatedAt: number;
  driveFileId?: string;
  driveCoverId?: string;
  syncStatus: SyncStatus;
}

export interface PdfBlobRecord {
  bookId: string;
  blob: Blob;
}

export interface PreferenceRecord {
  key: string;
  value: string | number | boolean;
}

export interface AppPreferences {
  theme: ShelfTheme;
  lightingMode: LightingMode;
  paperWarmth: number; // 0 to 1
  roomLight: number; // 0 to 1 (fixed standard initial default: 0.72)
  ownerName: string; // Optional reader name shown as "<Name>'s Personal Library"
  hasSeenAmbienceTip: boolean; // Shows the 3-second Environment indicator once on first open
}

export interface ScanProgress {
  stage: 'loading' | 'cover' | 'outline' | 'scanning' | 'done';
  percent: number;
  message: string;
}

export interface ScannedPdfResult {
  title: string;
  author: string;
  fileName: string;
  fileSize: number;
  pageCount: number;
  coverBlob: Blob | null;
  coverAspectRatio: number;
  toc: TocItem[];
  tocSource: TocSource;
}
