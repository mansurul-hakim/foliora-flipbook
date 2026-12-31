/*!
 * Foliora Flipbook — Personal 3D Library & Flipbook Reader
 * Copyright (c) 2026 Mansurul Hakim Shakib <mansurulhakim@gmail.com>
 * All rights reserved.
 */
import {
  Box,
  Check,
  FileUp,
  LayoutGrid,
  Pencil,
  Search,
  UserRound,
  X,
} from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { AboutModal } from './components/AboutModal';
import { BookshelfView } from './components/BookshelfView';
import { DeleteBookModal } from './components/DeleteBookModal';
import { Header } from './components/Header';
import { FOLIORA_COPYRIGHT } from './constants/copyright';
import {
  DEFAULT_PREFERENCES,
  deleteBook,
  getAllBooks,
  getPreferences,
  savePreferences,
} from './db/database';
import {
  googleDriveSync,
  type GoogleDriveUser,
} from './services/googleDriveSync';
import type { BookRecord, LightingMode, ShelfTheme } from './types/book';

const Bookshelf3D = lazy(() =>
  import('./components/Bookshelf3D').then((m) => ({
    default: m.Bookshelf3D,
  }))
);
const FlipbookReader = lazy(() =>
  import('./components/FlipbookReader').then((m) => ({
    default: m.FlipbookReader,
  }))
);
const BookUploadModal = lazy(() =>
  import('./components/BookUploadModal').then((m) => ({
    default: m.BookUploadModal,
  }))
);
const BookDetailsModal = lazy(() =>
  import('./components/BookDetailsModal').then((m) => ({
    default: m.BookDetailsModal,
  }))
);
const DriveSyncModal = lazy(() =>
  import('./components/DriveSyncModal').then((m) => ({
    default: m.DriveSyncModal,
  }))
);

export function App() {
  const [books, setBooks] = useState<BookRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [theme, setTheme] = useState<ShelfTheme>(DEFAULT_PREFERENCES.theme);
  const [lightingMode, setLightingMode] = useState<LightingMode>(
    DEFAULT_PREFERENCES.lightingMode
  );
  const [paperWarmth, setPaperWarmth] = useState(
    DEFAULT_PREFERENCES.paperWarmth
  );
  const [roomLight, setRoomLight] = useState(DEFAULT_PREFERENCES.roomLight);
  const [ownerName, setOwnerName] = useState(DEFAULT_PREFERENCES.ownerName);
  const [hasSeenAmbienceTip, setHasSeenAmbienceTip] = useState(
    DEFAULT_PREFERENCES.hasSeenAmbienceTip
  );
  const [isEditingName, setIsEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [shelfMode, setShelfMode] = useState<'3d' | 'grid'>('3d');
  const [searchQuery, setSearchQuery] = useState('');

  // Active reader, upload modal, drive sync, about modal, delete confirm, and quick details inspector states
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [isDriveSyncOpen, setIsDriveSyncOpen] = useState(false);
  const [isAboutOpen, setIsAboutOpen] = useState(false);
  const [driveUser, setDriveUser] = useState<GoogleDriveUser | null>(null);
  const [droppedFile, setDroppedFile] = useState<File | null>(null);
  const [readingBook, setReadingBook] = useState<BookRecord | null>(null);
  const [inspectingBook, setInspectingBook] = useState<BookRecord | null>(null);
  const [pendingDeleteBook, setPendingDeleteBook] = useState<BookRecord | null>(
    null
  );
  const [isDeletingBook, setIsDeletingBook] = useState(false);
  const [shelfResetSignal, setShelfResetSignal] = useState(0);
  const [isGlobalDragging, setIsGlobalDragging] = useState(false);

  // Hydrate library books & saved preferences from IndexedDB on startup
  useEffect(() => {
    let mounted = true;

    async function hydrate() {
      try {
        const [savedBooks, prefs] = await Promise.all([
          getAllBooks(),
          getPreferences(),
        ]);
        if (!mounted) return;
        setBooks(savedBooks);
        setTheme(prefs.theme);
        setLightingMode(prefs.lightingMode);
        setPaperWarmth(prefs.paperWarmth);
        setRoomLight(prefs.roomLight);
        setOwnerName(prefs.ownerName);
        setHasSeenAmbienceTip(prefs.hasSeenAmbienceTip);
        document.documentElement.setAttribute('data-theme', prefs.theme);
      } catch (err) {
        console.error('Failed to load local library:', err);
      } finally {
        if (mounted) setIsLoading(false);
      }
    }

    void hydrate();
    return () => {
      mounted = false;
    };
  }, []);

  // Sync theme attribute to <html> and persist in IndexedDB
  function handleThemeChange(nextTheme: ShelfTheme) {
    setTheme(nextTheme);
    document.documentElement.setAttribute('data-theme', nextTheme);
    void savePreferences({ theme: nextTheme });
  }

  function startEditingOwnerName() {
    setNameDraft(ownerName);
    setIsEditingName(true);
  }

  function saveOwnerName() {
    const cleaned = nameDraft.trim().slice(0, 32);
    setOwnerName(cleaned);
    setIsEditingName(false);
    void savePreferences({ ownerName: cleaned });
  }

  // Global drag-and-drop PDF support when on the bookshelf
  useEffect(() => {
    let dragCounter = 0;

    function onDragEnter(e: DragEvent) {
      if (readingBook || !e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      dragCounter++;
      setIsGlobalDragging(true);
    }

    function onDragOver(e: DragEvent) {
      if (readingBook || !e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
    }

    function onDragLeave(e: DragEvent) {
      e.preventDefault();
      dragCounter = Math.max(0, dragCounter - 1);
      if (dragCounter === 0) setIsGlobalDragging(false);
    }

    function onDrop(e: DragEvent) {
      e.preventDefault();
      dragCounter = 0;
      setIsGlobalDragging(false);
      if (readingBook) return;
      const file = e.dataTransfer?.files?.[0];
      if (
        file &&
        (file.type === 'application/pdf' ||
          file.name.toLowerCase().endsWith('.pdf'))
      ) {
        setDroppedFile(file);
        setIsUploadOpen(true);
      }
    }

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);

    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [readingBook]);

  const totalBytes = useMemo(
    () => books.reduce((sum, b) => sum + (b.fileSize || 0), 0),
    [books]
  );

  const pendingSyncCount = useMemo(
    () =>
      books.filter(
        (b) => b.syncStatus === 'local' || b.syncStatus === 'pending'
      ).length,
    [books]
  );

  const filteredBooks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return books;
    return books.filter(
      (b) =>
        b.title.toLowerCase().includes(q) ||
        b.author.toLowerCase().includes(q) ||
        b.fileName.toLowerCase().includes(q)
    );
  }, [books, searchQuery]);

  function handleBookSaved(newBook: BookRecord) {
    setBooks((prev) => [newBook, ...prev]);
    setIsUploadOpen(false);
    setDroppedFile(null);
  }

  function handleBookUpdated(updated: BookRecord) {
    setBooks((prev) =>
      prev.map((b) => (b.id === updated.id ? updated : b))
    );
    setReadingBook((curr) => (curr?.id === updated.id ? updated : curr));
    setInspectingBook((curr) => (curr?.id === updated.id ? updated : curr));
  }

  function handleCloseReader() {
    setReadingBook(null);
    setShelfResetSignal((n) => n + 1);
  }

  function requestDeleteBook(book: BookRecord) {
    setPendingDeleteBook(book);
  }

  async function confirmDeleteBook() {
    if (!pendingDeleteBook || isDeletingBook) return;
    const book = pendingDeleteBook;
    setIsDeletingBook(true);
    try {
      await deleteBook(book.id);
      if (googleDriveSync.isSignedIn() && book.driveFileId) {
        void googleDriveSync.deleteBookFromDrive(book);
      }
      setBooks((prev) => prev.filter((b) => b.id !== book.id));
      setReadingBook((curr) => (curr?.id === book.id ? null : curr));
      setInspectingBook((curr) => (curr?.id === book.id ? null : curr));
      setShelfResetSignal((n) => n + 1);
      setPendingDeleteBook(null);
    } finally {
      setIsDeletingBook(false);
    }
  }

  const libraryTitle = ownerName
    ? `${ownerName}'s Personal Library`
    : 'Personal Library';

  return (
    <div className="app-shell">
      <Header
        bookCount={books.length}
        totalBytes={totalBytes}
        theme={theme}
        driveUser={driveUser}
        pendingSyncCount={pendingSyncCount}
        onThemeChange={handleThemeChange}
        onDriveSyncClick={() => setIsDriveSyncOpen(true)}
        onAboutClick={() => setIsAboutOpen(true)}
        onAddBookClick={() => {
          setDroppedFile(null);
          setIsUploadOpen(true);
        }}
      />

      <main className="library-main">
        <div className="library-toolbar">
          <div className="library-heading-block">
            <div className="library-heading-row">
              <h1 className="library-heading">{libraryTitle}</h1>
              {!isEditingName ? (
                <button
                  id="btn-edit-owner-name"
                  type="button"
                  className="owner-name-chip"
                  title={
                    ownerName
                      ? 'Change your library owner name'
                      : 'Add your name to personalize your bookplates'
                  }
                  onClick={startEditingOwnerName}
                >
                  {ownerName ? <Pencil size={12} /> : <UserRound size={13} />}
                  <span>{ownerName ? 'Edit name' : 'Set your name'}</span>
                </button>
              ) : (
                <form
                  className="owner-name-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    saveOwnerName();
                  }}
                >
                  <input
                    id="input-owner-name"
                    type="text"
                    className="text-input owner-name-input"
                    placeholder="Your name (e.g. Mansurul Hakim)…"
                    maxLength={32}
                    autoFocus
                    value={nameDraft}
                    onChange={(e) => setNameDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        setIsEditingName(false);
                      }
                    }}
                    aria-label="Your name for your personal library"
                  />
                  <button
                    id="btn-save-owner-name"
                    type="submit"
                    className="btn btn-primary btn-icon owner-name-action"
                    title="Save name"
                    aria-label="Save name"
                  >
                    <Check size={14} />
                  </button>
                  <button
                    id="btn-cancel-owner-name"
                    type="button"
                    className="btn btn-secondary btn-icon owner-name-action"
                    title="Cancel"
                    aria-label="Cancel"
                    onClick={() => setIsEditingName(false)}
                  >
                    <X size={14} />
                  </button>
                </form>
              )}
            </div>
            <p className="library-subtitle">
              Drop any PDF to scan its cover and Table of Contents—click any 3D
              book to open it in Focus Mode.
            </p>
          </div>

          {books.length > 0 && (
            <div className="toolbar-controls">
              <div
                className="view-mode-switch"
                role="group"
                aria-label="Bookshelf view mode"
              >
                <button
                  id="btn-view-3d"
                  type="button"
                  className="theme-btn"
                  aria-pressed={shelfMode === '3d'}
                  onClick={() => setShelfMode('3d')}
                >
                  <Box size={14} />
                  <span>3D Shelf</span>
                </button>
                <button
                  id="btn-view-grid"
                  type="button"
                  className="theme-btn"
                  aria-pressed={shelfMode === 'grid'}
                  onClick={() => setShelfMode('grid')}
                >
                  <LayoutGrid size={14} />
                  <span>Classic Grid</span>
                </button>
              </div>

              <div className="search-box">
                <Search size={15} />
                <input
                  id="library-search-input"
                  type="search"
                  className="text-input search-input"
                  placeholder="Filter by book name or author…"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  aria-label="Filter library books"
                />
              </div>
            </div>
          )}
        </div>

        {isLoading ? (
          <section className="bookcase-frame" aria-busy="true">
            <div className="shelf-row">
              <div className="empty-shelf">
                <p className="empty-desc">Opening your personal library…</p>
              </div>
              <div className="shelf-plank" aria-hidden="true" />
            </div>
          </section>
        ) : shelfMode === '3d' ? (
          <Suspense
            fallback={
              <section className="bookcase-frame" aria-busy="true">
                <div className="shelf-row">
                  <div className="empty-shelf">
                    <p className="empty-desc">Preparing 3D wooden bookshelf…</p>
                  </div>
                  <div className="shelf-plank" aria-hidden="true" />
                </div>
              </section>
            }
          >
            {!readingBook && (
              <Bookshelf3D
                books={filteredBooks}
                theme={theme}
                searchQuery={searchQuery}
                resetSignal={shelfResetSignal}
                onBookOpened={(book) => setReadingBook(book)}
                onInspectBook={(book) => setInspectingBook(book)}
                onDeleteBook={requestDeleteBook}
                onUploadClick={() => {
                  setDroppedFile(null);
                  setIsUploadOpen(true);
                }}
              />
            )}
          </Suspense>
        ) : (
          <BookshelfView
            books={filteredBooks}
            searchQuery={searchQuery}
            onSelectBook={(book) => setReadingBook(book)}
            onDeleteBook={requestDeleteBook}
            onUploadClick={() => {
              setDroppedFile(null);
              setIsUploadOpen(true);
            }}
          />
        )}
      </main>

      <footer className="site-footer" aria-label="Application attribution">
        <div className="site-footer-inner">
          <span>
            {FOLIORA_COPYRIGHT.appName} · Crafted by{' '}
            <strong>{FOLIORA_COPYRIGHT.author}</strong>
          </span>
          <span className="site-footer-sep" aria-hidden="true">
            ·
          </span>
          <span>© {FOLIORA_COPYRIGHT.year}</span>
          <span className="site-footer-sep" aria-hidden="true">
            ·
          </span>
          <a
            href={`mailto:${FOLIORA_COPYRIGHT.email}`}
            className="site-footer-link"
          >
            {FOLIORA_COPYRIGHT.email}
          </a>
          <span className="site-footer-sep" aria-hidden="true">
            ·
          </span>
          <button
            type="button"
            className="site-footer-link site-footer-btn"
            onClick={() => setIsAboutOpen(true)}
          >
            About
          </button>
        </div>
      </footer>

      {isGlobalDragging && !isUploadOpen && !readingBook && (
        <div className="drag-overlay" aria-hidden="true">
          <div className="drag-overlay-card">
            <div className="empty-icon-circle">
              <FileUp size={28} />
            </div>
            <h2 className="empty-title">Drop PDF onto your bookshelf</h2>
            <p className="empty-desc">
              Release to scan cover &amp; Table of Contents automatically.
            </p>
          </div>
        </div>
      )}

      <Suspense fallback={null}>
        {readingBook && (
          <FlipbookReader
            book={readingBook}
            theme={theme}
            ownerName={ownerName}
            hasSeenAmbienceTip={hasSeenAmbienceTip}
            onAmbienceTipSeen={() => {
              setHasSeenAmbienceTip(true);
              void savePreferences({ hasSeenAmbienceTip: true });
            }}
            initialLightingMode={lightingMode}
            initialPaperWarmth={paperWarmth}
            initialRoomLight={roomLight}
            onLightingModeChange={setLightingMode}
            onPaperWarmthChange={setPaperWarmth}
            onRoomLightChange={setRoomLight}
            onClose={handleCloseReader}
            onBookUpdated={handleBookUpdated}
          />
        )}

        {isUploadOpen && (
          <BookUploadModal
            initialFile={droppedFile}
            onClose={() => {
              setIsUploadOpen(false);
              setDroppedFile(null);
            }}
            onBookSaved={handleBookSaved}
          />
        )}

        {isDriveSyncOpen && (
          <DriveSyncModal
            books={books}
            driveUser={driveUser}
            onUserChange={setDriveUser}
            onBooksRefreshed={setBooks}
            onClose={() => setIsDriveSyncOpen(false)}
          />
        )}

        {inspectingBook && (
          <BookDetailsModal
            book={inspectingBook}
            onClose={() => setInspectingBook(null)}
            onBookUpdated={handleBookUpdated}
            onDeleteBook={requestDeleteBook}
          />
        )}
      </Suspense>

      {isAboutOpen && <AboutModal onClose={() => setIsAboutOpen(false)} />}

      {pendingDeleteBook && (
        <DeleteBookModal
          book={pendingDeleteBook}
          isDeleting={isDeletingBook}
          isDriveConnected={Boolean(driveUser)}
          onConfirm={() => void confirmDeleteBook()}
          onCancel={() => setPendingDeleteBook(null)}
        />
      )}
    </div>
  );
}

export default App;
