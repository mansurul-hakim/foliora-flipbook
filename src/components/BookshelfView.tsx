import { BookOpen, FileUp, ListTree, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useObjectUrl } from '../hooks/useObjectUrl';
import type { BookRecord } from '../types/book';
import { clamp } from '../utils/format';

interface BookshelfViewProps {
  books: BookRecord[];
  searchQuery: string;
  onSelectBook: (book: BookRecord) => void;
  onDeleteBook: (book: BookRecord) => void;
  onUploadClick: () => void;
}

function getBooksPerRow(width: number): number {
  if (width < 640) return 2;
  if (width < 880) return 3;
  if (width < 1140) return 4;
  return 5;
}

interface BookShelfCardProps {
  book: BookRecord;
  onSelect: () => void;
  onDelete: () => void;
}

function BookShelfCard({ book, onSelect, onDelete }: BookShelfCardProps) {
  const coverUrl = useObjectUrl(book.coverBlob);
  // Subtle visual page-stack thickness proportional to page count (4px to 10px)
  const edgeThickness = clamp(Math.round(3 + Math.log10(book.pageCount + 1) * 2.5), 4, 10);

  return (
    <article className="book-slot" data-book-id={book.id}>
      <button
        type="button"
        className="book-object"
        onClick={onSelect}
        aria-label={`Open ${book.title}`}
      >
        <div
          className="book-page-edge"
          style={{ right: `-${edgeThickness}px`, width: `${edgeThickness}px` }}
          aria-hidden="true"
        />
        <div className="book-cover-wrap">
          {coverUrl ? (
            <img
              className="book-cover-img"
              src={coverUrl}
              alt={`Cover of ${book.title}`}
              loading="lazy"
            />
          ) : (
            <div className="book-cover-fallback">
              <span className="book-cover-fallback-title">{book.title}</span>
              <span style={{ fontSize: '0.72rem', opacity: 0.75 }}>
                {book.author || 'PDF Book'}
              </span>
            </div>
          )}
          <div
            className={`book-spine-groove ${book.readingDirection === 'rtl' ? 'rtl' : ''}`}
            aria-hidden="true"
          />
          <span className="book-page-badge">
            {book.lastPage > 1
              ? `p.${book.lastPage}/${book.pageCount}`
              : `${book.pageCount}p`}
          </span>
        </div>
      </button>

      <div className="book-meta-row">
        <h2 className="book-title-text" title={book.title}>
          {book.title}
        </h2>
        <div className="book-sub-row">
          <span>
            {book.toc.length > 0
              ? `${book.toc.length} ${book.toc.length === 1 ? 'chapter' : 'chapters'}`
              : `${book.pageCount} pages`}
          </span>
        </div>
        <div className="book-quick-actions">
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            title="Inspect Book & Table of Contents"
            aria-label={`Inspect ${book.title}`}
            onClick={onSelect}
          >
            <ListTree size={14} />
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            title="Remove from bookshelf"
            aria-label={`Remove ${book.title}`}
            onClick={onDelete}
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>
    </article>
  );
}

export function BookshelfView({
  books,
  searchQuery,
  onSelectBook,
  onDeleteBook,
  onUploadClick,
}: BookshelfViewProps) {
  const [booksPerRow, setBooksPerRow] = useState(() =>
    typeof window !== 'undefined' ? getBooksPerRow(window.innerWidth) : 4
  );

  useEffect(() => {
    function handleResize() {
      setBooksPerRow(getBooksPerRow(window.innerWidth));
    }
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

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
                <h2 className="empty-title">Your wooden shelf is ready</h2>
                <p className="empty-desc">
                  Upload any PDF book—Foliora scans its cover and builds a Table
                  of Contents automatically, stored privately in your browser.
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

  // Group books into wooden shelf rows
  const rows: BookRecord[][] = [];
  for (let i = 0; i < books.length; i += booksPerRow) {
    rows.push(books.slice(i, i + booksPerRow));
  }

  return (
    <section className="bookcase-frame" aria-label="Personal Bookshelf">
      {rows.map((rowBooks, rowIndex) => (
        <div key={rowIndex} className="shelf-row">
          <div
            className="shelf-books-grid"
            style={{
              gridTemplateColumns: `repeat(${booksPerRow}, minmax(0, 1fr))`,
            }}
          >
            {rowBooks.map((book) => (
              <BookShelfCard
                key={book.id}
                book={book}
                onSelect={() => onSelectBook(book)}
                onDelete={() => onDeleteBook(book)}
              />
            ))}
          </div>
          <div className="shelf-plank" aria-hidden="true" />
        </div>
      ))}
    </section>
  );
}
