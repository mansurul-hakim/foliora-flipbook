import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  FileUp,
  ListTree,
  Trash2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { preloadPdfBlob } from '../db/database';
import {
  BookshelfScene,
  type HoveredBookInfo,
} from '../three/BookshelfScene';
import { isWebGLAvailable } from '../three/textures';
import type { BookRecord, ShelfTheme } from '../types/book';
import { BookshelfView } from './BookshelfView';

interface Bookshelf3DProps {
  books: BookRecord[];
  theme: ShelfTheme;
  searchQuery: string;
  resetSignal: number;
  onBookOpened: (book: BookRecord) => void;
  onInspectBook: (book: BookRecord) => void;
  onDeleteBook: (book: BookRecord) => void;
  onUploadClick: () => void;
}

export function Bookshelf3D({
  books,
  theme,
  searchQuery,
  resetSignal,
  onBookOpened,
  onInspectBook,
  onDeleteBook,
  onUploadClick,
}: Bookshelf3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<BookshelfScene | null>(null);
  const callbacksRef = useRef({ onBookOpened });

  useEffect(() => {
    callbacksRef.current.onBookOpened = onBookOpened;
  }, [onBookOpened]);

  const [webglSupported, setWebglSupported] = useState(() =>
    typeof window !== 'undefined' ? isWebGLAvailable() : true
  );
  const [hovered, setHovered] = useState<HoveredBookInfo | null>(null);
  const [openingBook, setOpeningBook] = useState<BookRecord | null>(null);
  const [canScroll, setCanScroll] = useState(false);

  // Mount Three.js 3D Bookshelf scene once when books exist & WebGL is available
  useEffect(() => {
    if (!webglSupported || books.length === 0 || !containerRef.current) return;

    let scene: BookshelfScene;
    try {
      scene = new BookshelfScene(containerRef.current, theme, {
        onHoverChange: (info) => setHovered(info),
        onBookOpeningStart: (book) => {
          preloadPdfBlob(book.id);
          setOpeningBook(book);
        },
        onBookOpenComplete: (book) => {
          setOpeningBook(null);
          callbacksRef.current.onBookOpened(book);
        },
        onScrollChange: (_ratio, scrollable) => setCanScroll(scrollable),
      });
    } catch (err) {
      console.warn('3D Bookshelf WebGL initialization failed, falling back:', err);
      queueMicrotask(() => setWebglSupported(false));
      return;
    }

    sceneRef.current = scene;
    scene.setBooks(books);

    return () => {
      scene.dispose();
      sceneRef.current = null;
      setHovered(null);
      setOpeningBook(null);
    };
    // Only recreate if WebGL support or empty/non-empty shelf state flips
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [webglSupported, books.length === 0]);

  // Sync book list updates cleanly without tearing down WebGL context
  useEffect(() => {
    if (sceneRef.current && books.length > 0) {
      sceneRef.current.setBooks(books);
    }
  }, [books]);

  // Sync theme changes live into 3D wood materials & library lighting
  useEffect(() => {
    sceneRef.current?.setTheme(theme);
  }, [theme]);

  // Reset opened book smoothly back onto the shelf when returning from reader
  useEffect(() => {
    if (resetSignal > 0) {
      sceneRef.current?.resetOpenState();
    }
  }, [resetSignal]);

  // Graceful fallback to classic wooden grid if WebGL is unavailable
  if (!webglSupported) {
    return (
      <BookshelfView
        books={books}
        searchQuery={searchQuery}
        onSelectBook={onBookOpened}
        onDeleteBook={onDeleteBook}
        onUploadClick={onUploadClick}
      />
    );
  }

  // Welcoming empty bookcase state
  if (books.length === 0) {
    return (
      <section className="bookcase-frame" aria-label="Empty Bookshelf">
        <div className="shelf-row">
          <div className="empty-shelf">
            {searchQuery.trim() ? (
              <>
                <div className="empty-icon-circle">
                  <BookOpen size={26} />
                </div>
                <h2 className="empty-title">No matching books</h2>
                <p className="empty-desc">
                  No books in your library match &ldquo;{searchQuery}&rdquo;.
                </p>
              </>
            ) : (
              <div
                className="empty-shelf-dropzone"
                role="button"
                tabIndex={0}
                onClick={onUploadClick}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onUploadClick();
                  }
                }}
              >
                <div className="empty-icon-circle">
                  <FileUp size={26} />
                </div>
                <h2 className="empty-title">Your 3D wooden shelf is ready</h2>
                <p className="empty-desc">
                  Upload any PDF book—Foliora renders its cover onto a real 3D
                  hardcover book and builds a Table of Contents automatically.
                </p>
                <button
                  id="btn-empty-upload"
                  type="button"
                  className="btn btn-primary"
                  onClick={(e) => {
                    e.stopPropagation();
                    onUploadClick();
                  }}
                >
                  <FileUp size={16} />
                  <span>Upload your first PDF</span>
                </button>
              </div>
            )}
          </div>
          <div className="shelf-plank" aria-hidden="true" />
        </div>
      </section>
    );
  }

  return (
    <section className="shelf3d-wrapper" aria-label="Interactive 3D Bookshelf">
      <div
        className={`shelf3d-stage ${openingBook ? 'is-opening' : ''}`}
        id="bookshelf-3d-stage"
      >
        <div
          ref={containerRef}
          className="shelf3d-canvas-host"
          aria-label="3D Bookshelf Canvas"
        />

        {/* Floating hover tooltip */}
        {hovered && !openingBook && (
          <div
            className="shelf3d-tooltip"
            style={{
              left: `${Math.min(Math.max(hovered.screenX, 110), Math.max(hovered.stageWidth, 240) - 110)}px`,
              top: `${Math.max(hovered.screenY - 18, 56)}px`,
            }}
            aria-hidden="true"
          >
            <p className="shelf3d-tooltip-title">{hovered.book.title}</p>
            <p className="shelf3d-tooltip-meta">
              {hovered.book.lastPage > 1
                ? `Page ${hovered.book.lastPage} / ${hovered.book.pageCount}`
                : `${hovered.book.pageCount} pages`}
              {hovered.book.toc.length > 0 &&
                ` · ${hovered.book.toc.length} chapters`}
            </p>
            <span className="shelf3d-tooltip-cta">Click to open book</span>
          </div>
        )}

        {/* Opening status banner */}
        {openingBook && (
          <div className="shelf3d-opening-pill" aria-live="polite">
            <BookOpen size={15} />
            <span>Opening &ldquo;{openingBook.title}&rdquo;…</span>
          </div>
        )}

        {/* Subtle multi-row scroll controls */}
        {canScroll && !openingBook && (
          <div className="shelf3d-scroll-rail" aria-label="Scroll shelves">
            <button
              type="button"
              className="btn btn-secondary btn-icon"
              title="Scroll shelf up"
              aria-label="Scroll shelf up"
              onClick={() => sceneRef.current?.scrollByRows(-1)}
            >
              <ChevronUp size={16} />
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-icon"
              title="Scroll shelf down"
              aria-label="Scroll shelf down"
              onClick={() => sceneRef.current?.scrollByRows(1)}
            >
              <ChevronDown size={16} />
            </button>
          </div>
        )}

        <div className="shelf3d-hint-badge">
          Click any 3D book to open{canScroll ? ' · Scroll for more shelves' : ''}
        </div>
      </div>

      {/* Accessible quick library index strip for instant open, TOC editing, or deletion */}
      <div className="shelf3d-index-bar" aria-label="Library quick actions">
        {books.map((book) => (
          <div
            key={book.id}
            className="shelf3d-index-pill"
            data-book-id={book.id}
          >
            <button
              type="button"
              className="shelf3d-index-open"
              onClick={() => sceneRef.current?.triggerOpenBook(book.id)}
            >
              <BookOpen size={13} />
              <span className="shelf3d-index-title">{book.title}</span>
              <span className="shelf3d-index-meta">
                {book.lastPage > 1
                  ? `p.${book.lastPage}/${book.pageCount}`
                  : `${book.pageCount}p`}
              </span>
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              title="Edit info & Table of Contents"
              aria-label={`Edit TOC for ${book.title}`}
              onClick={() => onInspectBook(book)}
            >
              <ListTree size={13} />
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              title="Remove book"
              aria-label={`Remove ${book.title}`}
              onClick={() => onDeleteBook(book)}
            >
              <Trash2 size={13} />
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}
