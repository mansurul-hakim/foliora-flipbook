import Dexie, { type Table } from 'dexie';
import type {
  AppPreferences,
  BookRecord,
  LightingMode,
  PdfBlobRecord,
  PreferenceRecord,
  ShelfTheme,
} from '../types/book';

export const DEFAULT_PREFERENCES: AppPreferences = {
  theme: 'warm-wooden',
  lightingMode: 'window',
  paperWarmth: 0.06,
};

/**
 * Local-first IndexedDB database using Dexie.
 * Book metadata (`books`) and raw PDF binaries (`pdfBlobs`) are intentionally
 * separated so opening the bookshelf never loads heavy PDF payloads into RAM.
 */
class FolioraDatabase extends Dexie {
  books!: Table<BookRecord, string>;
  pdfBlobs!: Table<PdfBlobRecord, string>;
  preferences!: Table<PreferenceRecord, string>;

  constructor() {
    super('FolioraFlipbookDB');

    this.version(1).stores({
      books: 'id, title, updatedAt, createdAt, syncStatus, driveFileId',
      pdfBlobs: 'bookId',
      preferences: 'key',
    });
  }
}

export const db = new FolioraDatabase();

export async function getAllBooks(): Promise<BookRecord[]> {
  return db.books.orderBy('updatedAt').reverse().toArray();
}

export async function getBookById(id: string): Promise<BookRecord | undefined> {
  return db.books.get(id);
}

export async function getPdfBlob(bookId: string): Promise<Blob | undefined> {
  const record = await db.pdfBlobs.get(bookId);
  return record?.blob;
}

export async function saveBookWithPdf(
  book: BookRecord,
  pdfBlob: Blob
): Promise<void> {
  await db.transaction('rw', db.books, db.pdfBlobs, async () => {
    await db.books.put(book);
    await db.pdfBlobs.put({ bookId: book.id, blob: pdfBlob });
  });
}

export type BookMetaPatch = Partial<
  Pick<
    BookRecord,
    | 'title'
    | 'author'
    | 'toc'
    | 'tocSource'
    | 'lastPage'
    | 'coverBlob'
    | 'coverAspectRatio'
    | 'driveFileId'
    | 'driveCoverId'
    | 'syncStatus'
  >
>;

export async function updateBookMeta(
  id: string,
  patch: BookMetaPatch
): Promise<BookRecord | undefined> {
  const existing = await db.books.get(id);
  if (!existing) return undefined;

  const nextSyncStatus =
    patch.syncStatus ??
    (existing.syncStatus === 'synced' ? 'pending' : existing.syncStatus);

  const updated: BookRecord = {
    ...existing,
    ...patch,
    syncStatus: nextSyncStatus,
    updatedAt: Date.now(),
  };

  await db.books.put(updated);
  return updated;
}

export async function deleteBook(id: string): Promise<void> {
  await db.transaction('rw', db.books, db.pdfBlobs, async () => {
    await db.books.delete(id);
    await db.pdfBlobs.delete(id);
  });
}

export async function getPreferences(): Promise<AppPreferences> {
  const rows = await db.preferences.toArray();
  const map = new Map(rows.map((r) => [r.key, r.value]));

  const theme = map.get('theme');
  const lightingMode = map.get('lightingMode');
  const paperWarmth = map.get('paperWarmth');

  return {
    theme:
      theme === 'warm-wooden' ||
      theme === 'modern-minimal' ||
      theme === 'dark-walnut'
        ? (theme as ShelfTheme)
        : DEFAULT_PREFERENCES.theme,
    lightingMode:
      lightingMode === 'candle' ||
      lightingMode === 'window' ||
      lightingMode === 'lamp' ||
      lightingMode === 'dark'
        ? (lightingMode as LightingMode)
        : DEFAULT_PREFERENCES.lightingMode,
    paperWarmth:
      typeof paperWarmth === 'number'
        ? paperWarmth
        : DEFAULT_PREFERENCES.paperWarmth,
  };
}

export async function savePreferences(
  patch: Partial<AppPreferences>
): Promise<AppPreferences> {
  const entries: PreferenceRecord[] = [];
  if (patch.theme !== undefined) {
    entries.push({ key: 'theme', value: patch.theme });
  }
  if (patch.lightingMode !== undefined) {
    entries.push({ key: 'lightingMode', value: patch.lightingMode });
  }
  if (patch.paperWarmth !== undefined) {
    entries.push({ key: 'paperWarmth', value: patch.paperWarmth });
  }

  if (entries.length > 0) {
    await db.preferences.bulkPut(entries);
  }

  return getPreferences();
}

export async function getLocalLibraryStats(): Promise<{
  bookCount: number;
  totalBytes: number;
}> {
  const books = await db.books.toArray();
  const totalBytes = books.reduce((sum, b) => sum + (b.fileSize || 0), 0);
  return { bookCount: books.length, totalBytes };
}

export async function savePdfBlob(bookId: string, blob: Blob): Promise<void> {
  await db.pdfBlobs.put({ bookId, blob });
}

export async function upsertBookRecord(book: BookRecord): Promise<void> {
  await db.books.put(book);
}

export interface DriveSyncConfig {
  customClientId: string;
  lastSyncAt: number | null;
}

export async function getDriveSyncConfig(): Promise<DriveSyncConfig> {
  const [clientRow, syncRow] = await Promise.all([
    db.preferences.get('googleClientId'),
    db.preferences.get('lastDriveSyncAt'),
  ]);
  return {
    customClientId:
      typeof clientRow?.value === 'string' ? clientRow.value.trim() : '',
    lastSyncAt: typeof syncRow?.value === 'number' ? syncRow.value : null,
  };
}

export async function saveDriveSyncConfig(
  patch: Partial<DriveSyncConfig>
): Promise<void> {
  const entries: PreferenceRecord[] = [];
  if (patch.customClientId !== undefined) {
    entries.push({
      key: 'googleClientId',
      value: patch.customClientId.trim(),
    });
  }
  if (patch.lastSyncAt !== undefined && patch.lastSyncAt !== null) {
    entries.push({ key: 'lastDriveSyncAt', value: patch.lastSyncAt });
  }
  if (entries.length > 0) {
    await db.preferences.bulkPut(entries);
  }
}
