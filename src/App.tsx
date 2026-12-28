import { Box, FileUp, LayoutGrid, Search } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { BookshelfView } from './components/BookshelfView';
import { Header } from './components/Header';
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
  const [shelfMode, setShelfMode] = useState<'3d' | 'grid'>('3d');
  const [searchQuery, setSearchQuery] = useState('');

  // Active reader, upload modal, drive sync, and quick details inspector states
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [isDriveSyncOpen, setIsDriveSyncOpen] = useState(false);
  const [driveUser, setDriveUser] = useState<GoogleDriveUser | null>(null);
  const [droppedFile, setDroppedFile] = useState<File | null>(null);
  const [readingBook, setReadingBook] = useState<BookRecord | null>(null);
  const [inspectingBook, setInspectingBook] = useState<BookRecord | null>(null);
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

  async function handleDeleteBook(book: BookRecord) {
    const confirmed = window.confirm(
      `Remove "${book.title}" from your local bookshelf?`
    );
    if (!confirmed) return;

    await deleteBook(book.id);
    if (googleDriveSync.isSignedIn() && book.driveFileId) {
      void googleDriveSync.deleteBookFromDrive(book);
    }
    setBooks((prev) => prev.filter((b) => b.id !== book.id));
    setReadingBook((curr) => (curr?.id === book.id ? null : curr));
    setInspectingBook((curr) => (curr?.id === book.id ? null : curr));
    setShelfResetSignal((n) => n + 1);
  }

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
        onAddBookClick={() => {
          setDroppedFile(null);
          setIsUploadOpen(true);
        }}
      />

      <main className="library-main">
        <div className="library-toolbar">
          <div>
            <h1 className="library-heading">Personal Library</h1>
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
                onDeleteBook={(book) => void handleDeleteBook(book)}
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
            onDeleteBook={(book) => void handleDeleteBook(book)}
            onUploadClick={() => {
              setDroppedFile(null);
              setIsUploadOpen(true);
            }}
          />
        )}
      </main>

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
            onDeleteBook={(book) => void handleDeleteBook(book)}
          />
        )}
      </Suspense>
    </div>
  );
}

export default App;
