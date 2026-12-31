/*! Foliora Flipbook — Copyright (c) 2026 Mansurul Hakim Shakib <mansurulhakim@gmail.com> */
import {
  getAllBooks,
  getPdfBlob,
  saveDriveSyncConfig,
  savePdfBlob,
  updateBookMeta,
  upsertBookRecord,
} from '../db/database';
import type {
  BookRecord,
  ReadingDirection,
  TocItem,
  TocSource,
} from '../types/book';

export const DRIVE_FILE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const FOLIORA_FOLDER_NAME = 'Foliora Books';
const MANIFEST_FILE_NAME = 'foliora-index.json';
const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';

export interface GoogleDriveUser {
  displayName: string;
  emailAddress: string;
  photoLink?: string;
}

export interface DriveManifestBook {
  id: string;
  title: string;
  author: string;
  fileName: string;
  fileSize: number;
  pageCount: number;
  coverAspectRatio: number;
  toc: TocItem[];
  tocSource: TocSource;
  readingDirection?: ReadingDirection;
  lastPage: number;
  createdAt: number;
  updatedAt: number;
  driveFileId: string;
  driveCoverId?: string;
}

export interface DriveLibraryManifest {
  version: 1;
  updatedAt: number;
  books: DriveManifestBook[];
}

export interface SyncProgressUpdate {
  message: string;
  percent: number;
}

export interface SyncSummary {
  uploaded: number;
  downloadedMeta: number;
  updated: number;
  totalSynced: number;
  syncedAt: number;
}

interface GisTokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

interface GisTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
}

interface GoogleGisWindow extends Window {
  google?: {
    accounts?: {
      oauth2?: {
        initTokenClient: (config: {
          client_id: string;
          scope: string;
          callback: (resp: GisTokenResponse) => void;
          error_callback?: (err: { type?: string; message?: string }) => void;
        }) => GisTokenClient;
        revoke: (token: string, done?: () => void) => void;
      };
    };
  };
}

class GoogleDriveSyncService {
  private accessToken: string | null = null;
  private tokenExpiresAt = 0;
  private user: GoogleDriveUser | null = null;
  private gisLoadPromise: Promise<void> | null = null;

  public getUser(): GoogleDriveUser | null {
    return this.isSignedIn() ? this.user : null;
  }

  public isSignedIn(): boolean {
    return Boolean(this.accessToken && Date.now() < this.tokenExpiresAt - 15000);
  }

  public getConfiguredClientId(customClientId?: string): string {
    const envId = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) ?? '';
    return (customClientId?.trim() || envId.trim());
  }

  /**
   * Dynamically injects Google Identity Services script only when the user invokes Drive Sync.
   */
  private loadGisScript(): Promise<void> {
    if (typeof window === 'undefined') {
      return Promise.reject(new Error('Google Sign-In requires a browser.'));
    }
    const gWin = window as GoogleGisWindow;
    if (gWin.google?.accounts?.oauth2) {
      return Promise.resolve();
    }
    if (this.gisLoadPromise) return this.gisLoadPromise;

    this.gisLoadPromise = new Promise<void>((resolve, reject) => {
      const existing = document.querySelector<HTMLScriptElement>(
        `script[src="${GIS_SCRIPT_URL}"]`
      );
      if (existing) {
        existing.addEventListener('load', () => resolve(), { once: true });
        existing.addEventListener(
          'error',
          () => reject(new Error('Failed to load Google Sign-In script.')),
          { once: true }
        );
        return;
      }

      const script = document.createElement('script');
      script.src = GIS_SCRIPT_URL;
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = () => {
        this.gisLoadPromise = null;
        reject(
          new Error(
            'Could not reach Google Sign-In. Check your internet connection.'
          )
        );
      };
      document.head.appendChild(script);
    });

    return this.gisLoadPromise;
  }

  /**
   * Requests a short-lived OAuth2 access token with ONLY the non-sensitive `drive.file` scope.
   */
  public async signIn(clientId: string): Promise<GoogleDriveUser> {
    const trimmedId = clientId.trim();
    if (!trimmedId) {
      throw new Error(
        'A Google OAuth Web Client ID is required to connect Google Drive.'
      );
    }

    await this.loadGisScript();
    const gWin = window as GoogleGisWindow;
    const oauth2 = gWin.google?.accounts?.oauth2;
    if (!oauth2) {
      throw new Error('Google Identity Services failed to initialize.');
    }

    const tokenResp = await new Promise<GisTokenResponse>((resolve, reject) => {
      const tokenClient = oauth2.initTokenClient({
        client_id: trimmedId,
        scope: DRIVE_FILE_SCOPE,
        callback: (resp) => {
          if (resp.error || !resp.access_token) {
            reject(
              new Error(
                resp.error_description ||
                  resp.error ||
                  'Google sign-in was cancelled.'
              )
            );
            return;
          }
          resolve(resp);
        },
        error_callback: (err) => {
          reject(
            new Error(
              err.message || err.type || 'Google sign-in popup was closed.'
            )
          );
        },
      });
      tokenClient.requestAccessToken({ prompt: 'consent' });
    });

    this.accessToken = tokenResp.access_token!;
    this.tokenExpiresAt =
      Date.now() + Math.max(300, tokenResp.expires_in ?? 3500) * 1000;

    // Fetch user name/email directly via Drive `about` endpoint (requires zero extra scopes!)
    const aboutRes = await this.driveFetch(
      `${DRIVE_API}/about?fields=user(displayName,emailAddress,photoLink)`
    );
    const aboutData = (await aboutRes.json()) as { user?: GoogleDriveUser };
    this.user = aboutData.user ?? {
      displayName: 'Google Drive User',
      emailAddress: '',
    };

    return this.user;
  }

  public signOut(): void {
    const token = this.accessToken;
    this.accessToken = null;
    this.tokenExpiresAt = 0;
    this.user = null;

    if (token && typeof window !== 'undefined') {
      const gWin = window as GoogleGisWindow;
      gWin.google?.accounts?.oauth2?.revoke(token);
    }
  }

  private async driveFetch(
    url: string,
    init: RequestInit = {}
  ): Promise<Response> {
    if (!this.isSignedIn() || !this.accessToken) {
      throw new Error('Not signed in to Google Drive.');
    }

    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${this.accessToken}`);

    const res = await fetch(url, { ...init, headers });
    if (res.status === 401) {
      this.accessToken = null;
      this.tokenExpiresAt = 0;
      throw new Error('Google Drive session expired. Please sign in again.');
    }
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(
        `Google Drive request failed (${res.status})${detail ? `: ${detail.slice(0, 140)}` : ''}`
      );
    }
    return res;
  }

  private async findOrCreateLibraryFolder(): Promise<string> {
    const q = encodeURIComponent(
      `name='${FOLIORA_FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`
    );
    const listRes = await this.driveFetch(
      `${DRIVE_API}/files?q=${q}&fields=files(id,name)&pageSize=5`
    );
    const data = (await listRes.json()) as {
      files?: Array<{ id: string; name: string }>;
    };
    if (data.files && data.files.length > 0) {
      return data.files[0].id;
    }

    const createRes = await this.driveFetch(`${DRIVE_API}/files?fields=id`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: FOLIORA_FOLDER_NAME,
        mimeType: 'application/vnd.google-apps.folder',
      }),
    });
    const created = (await createRes.json()) as { id: string };
    return created.id;
  }

  private async findFileInFolder(
    folderId: string,
    name: string
  ): Promise<string | null> {
    const escaped = name.replace(/'/g, "\\'");
    const q = encodeURIComponent(
      `name='${escaped}' and '${folderId}' in parents and trashed=false`
    );
    const res = await this.driveFetch(
      `${DRIVE_API}/files?q=${q}&fields=files(id)&pageSize=1`
    );
    const data = (await res.json()) as { files?: Array<{ id: string }> };
    return data.files?.[0]?.id ?? null;
  }

  private async uploadMultipartFile(options: {
    name: string;
    mimeType: string;
    blob: Blob;
    folderId: string;
    existingFileId?: string | null;
  }): Promise<string> {
    const metadata: Record<string, unknown> = {
      name: options.name,
      mimeType: options.mimeType,
    };
    if (!options.existingFileId) {
      metadata.parents = [options.folderId];
    }

    const boundary = `foliora_${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}`;
    const preamble =
      `--${boundary}\r\n` +
      `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
      `${JSON.stringify(metadata)}\r\n` +
      `--${boundary}\r\n` +
      `Content-Type: ${options.mimeType}\r\n\r\n`;
    const epilogue = `\r\n--${boundary}--`;

    const bodyBlob = new Blob([preamble, options.blob, epilogue], {
      type: `multipart/related; boundary=${boundary}`,
    });

    const url = options.existingFileId
      ? `${DRIVE_UPLOAD_API}/files/${options.existingFileId}?uploadType=multipart&fields=id`
      : `${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=id`;

    const res = await this.driveFetch(url, {
      method: options.existingFileId ? 'PATCH' : 'POST',
      headers: {
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: bodyBlob,
    });
    const parsed = (await res.json()) as { id: string };
    return parsed.id;
  }

  private async downloadFileBlob(fileId: string): Promise<Blob> {
    const res = await this.driveFetch(`${DRIVE_API}/files/${fileId}?alt=media`);
    return res.blob();
  }

  private async loadManifest(
    folderId: string
  ): Promise<{ manifestId: string | null; manifest: DriveLibraryManifest }> {
    const manifestId = await this.findFileInFolder(folderId, MANIFEST_FILE_NAME);
    if (!manifestId) {
      return {
        manifestId: null,
        manifest: { version: 1, updatedAt: Date.now(), books: [] },
      };
    }

    try {
      const res = await this.driveFetch(
        `${DRIVE_API}/files/${manifestId}?alt=media`
      );
      const parsed = (await res.json()) as Partial<DriveLibraryManifest>;
      return {
        manifestId,
        manifest: {
          version: 1,
          updatedAt: parsed.updatedAt ?? Date.now(),
          books: Array.isArray(parsed.books) ? parsed.books : [],
        },
      };
    } catch {
      return {
        manifestId,
        manifest: { version: 1, updatedAt: Date.now(), books: [] },
      };
    }
  }

  /**
   * Two-way incremental library sync with Google Drive (`Foliora Books/foliora-index.json`).
   * - Uploads unsynced local books (cover thumbnail + PDF)
   * - Pulls remote books onto the local 3D bookshelf immediately (cover + TOC metadata),
   *   lazy-downloading heavy PDF binaries only when the user opens a cloud-only book.
   * - Resolves title/TOC/lastPage edits using newest `updatedAt` timestamp.
   */
  public async syncLibrary(
    onProgress?: (update: SyncProgressUpdate) => void
  ): Promise<SyncSummary> {
    onProgress?.({ message: 'Opening Foliora Books folder…', percent: 10 });
    const folderId = await this.findOrCreateLibraryFolder();

    onProgress?.({ message: 'Reading library index from Drive…', percent: 22 });
    const { manifestId, manifest } = await this.loadManifest(folderId);
    const localBooks = await getAllBooks();

    const localMap = new Map(localBooks.map((b) => [b.id, b]));
    const remoteMap = new Map(manifest.books.map((b) => [b.id, b]));
    const mergedRemoteMap = new Map<string, DriveManifestBook>();

    let uploaded = 0;
    let downloadedMeta = 0;
    let updated = 0;

    // 1. Process all local books (upload new/pending, or merge newer remote edits)
    const totalLocal = Math.max(1, localBooks.length);
    for (let i = 0; i < localBooks.length; i++) {
      const local = localBooks[i];
      const remote = remoteMap.get(local.id);

      onProgress?.({
        message: `Syncing "${local.title}"…`,
        percent: 28 + Math.round(((i + 1) / totalLocal) * 40),
      });

      if (!remote) {
        // Upload local book (PDF + cover) to Drive
        const pdfBlob = await getPdfBlob(local.id);
        if (!pdfBlob) {
          // Local metadata without binary and no remote copy — skip uploading
          continue;
        }

        const driveFileId =
          local.driveFileId ||
          (await this.uploadMultipartFile({
            name: `${local.id}_${local.fileName}`,
            mimeType: 'application/pdf',
            blob: pdfBlob,
            folderId,
          }));

        let driveCoverId = local.driveCoverId;
        if (!driveCoverId && local.coverBlob) {
          driveCoverId = await this.uploadMultipartFile({
            name: `${local.id}_cover.webp`,
            mimeType: local.coverBlob.type || 'image/webp',
            blob: local.coverBlob,
            folderId,
          });
        }

        await updateBookMeta(local.id, {
          driveFileId,
          driveCoverId,
          syncStatus: 'synced',
        });

        mergedRemoteMap.set(local.id, {
          id: local.id,
          title: local.title,
          author: local.author,
          fileName: local.fileName,
          fileSize: local.fileSize,
          pageCount: local.pageCount,
          coverAspectRatio: local.coverAspectRatio,
          toc: local.toc,
          tocSource: local.tocSource,
          readingDirection: local.readingDirection ?? 'ltr',
          lastPage: local.lastPage,
          createdAt: local.createdAt,
          updatedAt: local.updatedAt,
          driveFileId,
          driveCoverId,
        });
        uploaded++;
      } else {
        // Book exists both locally and on Drive — resolve using newest `updatedAt`
        const winner = mergeBookEntry(local, remote);

        if (winner === 'local') {
          await updateBookMeta(local.id, {
            driveFileId: remote.driveFileId,
            driveCoverId: remote.driveCoverId,
            syncStatus: 'synced',
          });
          mergedRemoteMap.set(local.id, {
            id: local.id,
            title: local.title,
            author: local.author,
            fileName: local.fileName,
            fileSize: local.fileSize,
            pageCount: local.pageCount,
            coverAspectRatio: local.coverAspectRatio,
            toc: local.toc,
            tocSource: local.tocSource,
            readingDirection: local.readingDirection ?? 'ltr',
            lastPage: local.lastPage,
            createdAt: local.createdAt,
            updatedAt: local.updatedAt,
            driveFileId: remote.driveFileId,
            driveCoverId: remote.driveCoverId,
          });
          updated++;
        } else {
          const hasLocalPdf = Boolean(await getPdfBlob(local.id));
          await upsertBookRecord({
            ...local,
            title: remote.title,
            author: remote.author,
            toc: remote.toc,
            tocSource: remote.tocSource,
            readingDirection: remote.readingDirection ?? local.readingDirection ?? 'ltr',
            lastPage: remote.lastPage,
            updatedAt: remote.updatedAt,
            driveFileId: remote.driveFileId,
            driveCoverId: remote.driveCoverId,
            syncStatus: hasLocalPdf ? 'synced' : 'cloud-only',
          });
          mergedRemoteMap.set(local.id, remote);
          if (remote.updatedAt > local.updatedAt) updated++;
        }
      }
    }

    // 2. Pull remote-only books (from user's other devices) onto local 3D shelf immediately
    const remoteOnly = manifest.books.filter((r) => !localMap.has(r.id));
    for (let i = 0; i < remoteOnly.length; i++) {
      const remote = remoteOnly[i];
      onProgress?.({
        message: `Fetching "${remote.title}" cover…`,
        percent: 70 + Math.round(((i + 1) / Math.max(1, remoteOnly.length)) * 18),
      });

      let coverBlob: Blob | null = null;
      if (remote.driveCoverId) {
        try {
          coverBlob = await this.downloadFileBlob(remote.driveCoverId);
        } catch {
          coverBlob = null;
        }
      }

      const cloudBook: BookRecord = {
        id: remote.id,
        title: remote.title,
        author: remote.author,
        fileName: remote.fileName,
        fileSize: remote.fileSize,
        pageCount: remote.pageCount,
        coverBlob,
        coverAspectRatio: remote.coverAspectRatio,
        toc: remote.toc,
        tocSource: remote.tocSource,
        readingDirection: remote.readingDirection ?? 'ltr',
        lastPage: remote.lastPage,
        createdAt: remote.createdAt,
        updatedAt: remote.updatedAt,
        driveFileId: remote.driveFileId,
        driveCoverId: remote.driveCoverId,
        syncStatus: 'cloud-only',
      };

      await upsertBookRecord(cloudBook);
      mergedRemoteMap.set(remote.id, remote);
      downloadedMeta++;
    }

    // 3. Write updated `foliora-index.json` back to Drive
    onProgress?.({ message: 'Updating Drive library index…', percent: 92 });
    const nextManifest: DriveLibraryManifest = {
      version: 1,
      updatedAt: Date.now(),
      books: Array.from(mergedRemoteMap.values()),
    };

    await this.uploadMultipartFile({
      name: MANIFEST_FILE_NAME,
      mimeType: 'application/json',
      blob: new Blob([JSON.stringify(nextManifest, null, 2)], {
        type: 'application/json',
      }),
      folderId,
      existingFileId: manifestId,
    });

    const syncedAt = Date.now();
    await saveDriveSyncConfig({ lastSyncAt: syncedAt });
    onProgress?.({ message: 'Library synced with Google Drive!', percent: 100 });

    return {
      uploaded,
      downloadedMeta,
      updated,
      totalSynced: nextManifest.books.length,
      syncedAt,
    };
  }

  /**
   * Ensures a book's PDF binary is available locally in IndexedDB.
   * For cloud-only books synced from another device, downloads the PDF on demand
   * from Google Drive and caches it locally for offline reading.
   */
  public async ensureLocalPdfBlob(book: BookRecord): Promise<Blob | null> {
    const existing = await getPdfBlob(book.id);
    if (existing) return existing;

    if (!book.driveFileId) return null;
    if (!this.isSignedIn()) {
      throw new Error(
        'This book is stored in your Google Drive. Sign in to Google Drive to download and read it on this device.'
      );
    }

    const pdfBlob = await this.downloadFileBlob(book.driveFileId);
    await savePdfBlob(book.id, pdfBlob);
    await updateBookMeta(book.id, { syncStatus: 'synced' });
    return pdfBlob;
  }

  /**
   * Deletes a book's Drive files and updates `foliora-index.json` when signed in.
   */
  public async deleteBookFromDrive(book: BookRecord): Promise<void> {
    if (!this.isSignedIn() || !book.driveFileId) return;
    try {
      await this.driveFetch(`${DRIVE_API}/files/${book.driveFileId}`, {
        method: 'DELETE',
      }).catch(() => {});
      if (book.driveCoverId) {
        await this.driveFetch(`${DRIVE_API}/files/${book.driveCoverId}`, {
          method: 'DELETE',
        }).catch(() => {});
      }

      const folderId = await this.findOrCreateLibraryFolder();
      const { manifestId, manifest } = await this.loadManifest(folderId);
      if (manifestId) {
        const filtered: DriveLibraryManifest = {
          version: 1,
          updatedAt: Date.now(),
          books: manifest.books.filter((b) => b.id !== book.id),
        };
        await this.uploadMultipartFile({
          name: MANIFEST_FILE_NAME,
          mimeType: 'application/json',
          blob: new Blob([JSON.stringify(filtered, null, 2)], {
            type: 'application/json',
          }),
          folderId,
          existingFileId: manifestId,
        });
      }
    } catch (err) {
      console.warn('Could not clean up remote Drive book:', err);
    }
  }
}

/**
 * Pure conflict-resolution helper comparing local vs remote timestamps.
 */
export function mergeBookEntry(
  local: Pick<BookRecord, 'updatedAt' | 'syncStatus'>,
  remote: Pick<DriveManifestBook, 'updatedAt'>
): 'local' | 'remote' {
  if (local.syncStatus === 'pending' && local.updatedAt >= remote.updatedAt) {
    return 'local';
  }
  return local.updatedAt > remote.updatedAt ? 'local' : 'remote';
}

export const googleDriveSync = new GoogleDriveSyncService();
