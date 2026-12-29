import {
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  ListTree,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { getPdfBlob, updateBookMeta } from '../db/database';
import { renderPdfPageToCanvas } from '../services/pdfScanner';
import type { BookRecord, ReadingDirection, TocItem } from '../types/book';
import { clamp, formatFileSize, generateId } from '../utils/format';

interface BookDetailsModalProps {
  book: BookRecord;
  onClose: () => void;
  onBookUpdated: (book: BookRecord) => void;
  onDeleteBook: (book: BookRecord) => void;
}

export function BookDetailsModal({
  book,
  onClose,
  onBookUpdated,
  onDeleteBook,
}: BookDetailsModalProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [pdfBlob, setPdfBlob] = useState<Blob | null>(null);
  const [currentPage, setCurrentPage] = useState(
    clamp(book.lastPage || 1, 1, book.pageCount)
  );
  const [renderedKey, setRenderedKey] = useState<string | null>(null);
  const [renderError, setRenderError] = useState<string | null>(null);

  const activeRenderKey = pdfBlob ? `${book.id}:${currentPage}` : null;
  const isRendering = !renderError && renderedKey !== activeRenderKey;

  // Editing mode for book metadata & TOC
  const [isEditing, setIsEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState(book.title);
  const [draftAuthor, setDraftAuthor] = useState(book.author);
  const [draftDirection, setDraftDirection] = useState<ReadingDirection>(
    book.readingDirection ?? 'ltr'
  );
  const [draftToc, setDraftToc] = useState<TocItem[]>(book.toc);
  const [isSaving, setIsSaving] = useState(false);

  // Load PDF binary lazily from IndexedDB only when a book is opened
  useEffect(() => {
    let cancelled = false;

    getPdfBlob(book.id)
      .then((blob) => {
        if (cancelled) return;
        if (!blob) {
          setRenderError('PDF binary not found in local storage.');
          return;
        }
        setRenderError(null);
        setPdfBlob(blob);
      })
      .catch(() => {
        if (!cancelled) {
          setRenderError('Failed to load PDF from local IndexedDB.');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [book.id]);

  // Render active page whenever page number or blob changes
  useEffect(() => {
    if (!pdfBlob || !canvasRef.current) return;
    let cancelled = false;
    const targetKey = `${book.id}:${currentPage}`;

    renderPdfPageToCanvas(pdfBlob, currentPage, canvasRef.current, 680)
      .then(() => {
        if (!cancelled) {
          setRenderError(null);
          setRenderedKey(targetKey);
        }
      })
      .catch((err) => {
        console.error('Page render error:', err);
        if (!cancelled) {
          setRenderError('Could not render this page.');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [pdfBlob, currentPage, book.id]);

  // Persist last-read page locally in IndexedDB
  useEffect(() => {
    if (currentPage === book.lastPage) return;
    const timer = setTimeout(() => {
      void updateBookMeta(book.id, { lastPage: currentPage }).then((updated) => {
        if (updated) onBookUpdated(updated);
      });
    }, 250);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentPage, book.id]);

  function jumpToPage(page: number) {
    setCurrentPage(clamp(page, 1, book.pageCount));
  }

  function handleAddTocEntry() {
    setDraftToc((prev) => [
      ...prev,
      {
        id: generateId(),
        title: `Chapter ${prev.length + 1}`,
        page: currentPage,
        level: 0,
      },
    ]);
  }

  async function handleSaveEdits() {
    setIsSaving(true);
    const cleanedToc = draftToc
      .map((item) => ({
        ...item,
        title: item.title.trim(),
        page: clamp(item.page, 1, book.pageCount),
      }))
      .filter((item) => item.title.length > 0);

    const updated = await updateBookMeta(book.id, {
      title: draftTitle.trim() || book.title,
      author: draftAuthor.trim(),
      readingDirection: draftDirection,
      toc: cleanedToc,
      tocSource: cleanedToc.length > 0 ? 'manual' : 'none',
    });

    setIsSaving(false);
    setIsEditing(false);
    if (updated) onBookUpdated(updated);
  }

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="inspector-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-panel modal-panel-wide">
        <div className="modal-header">
          <div>
            <h2 id="inspector-modal-title" className="modal-title">
              {book.title}
            </h2>
            <div className="brand-meta">
              {book.author && (
                <>
                  <span>{book.author}</span>
                  <span>·</span>
                </>
              )}
              <span>{book.pageCount} pages</span>
              <span>·</span>
              <span>{formatFileSize(book.fileSize)}</span>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            {!isEditing ? (
              <button
                id="btn-edit-book"
                type="button"
                className="btn btn-secondary"
                style={{ padding: '0.42rem 0.78rem', fontSize: '0.8rem' }}
                onClick={() => {
                  setDraftTitle(book.title);
                  setDraftAuthor(book.author);
                  setDraftDirection(book.readingDirection ?? 'ltr');
                  setDraftToc(book.toc);
                  setIsEditing(true);
                }}
              >
                <Pencil size={14} />
                <span>Edit Info & TOC</span>
              </button>
            ) : (
              <button
                id="btn-save-edits"
                type="button"
                className="btn btn-primary"
                style={{ padding: '0.42rem 0.78rem', fontSize: '0.8rem' }}
                disabled={isSaving}
                onClick={() => void handleSaveEdits()}
              >
                <Check size={14} />
                <span>{isSaving ? 'Saving…' : 'Save Changes'}</span>
              </button>
            )}

            <button
              type="button"
              className="btn btn-ghost btn-icon"
              aria-label="Close book inspector"
              onClick={onClose}
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="modal-body">
          <div className="inspector-grid">
            {/* Left Sidebar: Book Info & Interactive Table of Contents */}
            <aside className="inspector-sidebar">
              {isEditing ? (
                <>
                  <div className="field-group">
                    <label className="field-label" htmlFor="edit-book-title">
                      Book Name
                    </label>
                    <input
                      id="edit-book-title"
                      type="text"
                      className="text-input"
                      value={draftTitle}
                      onChange={(e) => setDraftTitle(e.target.value)}
                    />
                  </div>
                  <div className="field-group">
                    <label className="field-label" htmlFor="edit-book-author">
                      Author
                    </label>
                    <input
                      id="edit-book-author"
                      type="text"
                      className="text-input"
                      value={draftAuthor}
                      onChange={(e) => setDraftAuthor(e.target.value)}
                    />
                  </div>
                  <div className="field-group">
                    <span className="field-label">Page Flip Direction</span>
                    <div
                      className="direction-toggle-grid"
                      role="group"
                      aria-label="Page flip direction"
                    >
                      <button
                        type="button"
                        aria-pressed={draftDirection === 'ltr'}
                        className={`direction-option-btn ${draftDirection === 'ltr' ? 'active' : ''}`}
                        onClick={() => setDraftDirection('ltr')}
                      >
                        <span className="direction-option-head">
                          <span>← Left</span>
                        </span>
                      </button>
                      <button
                        type="button"
                        aria-pressed={draftDirection === 'rtl'}
                        className={`direction-option-btn ${draftDirection === 'rtl' ? 'active' : ''}`}
                        onClick={() => setDraftDirection('rtl')}
                      >
                        <span className="direction-option-head">
                          <span>Right →</span>
                        </span>
                      </button>
                    </div>
                  </div>

                  <div className="toc-section">
                    <div className="toc-section-header">
                      <span className="field-label">
                        Table of Contents ({draftToc.length})
                      </span>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ padding: '0.28rem 0.58rem', fontSize: '0.75rem' }}
                        onClick={handleAddTocEntry}
                      >
                        <Plus size={13} />
                        <span>Add at p.{currentPage}</span>
                      </button>
                    </div>
                    <div className="toc-list">
                      {draftToc.map((item) => (
                        <div key={item.id} className="toc-edit-row">
                          <input
                            type="text"
                            className="text-input"
                            value={item.title}
                            onChange={(e) =>
                              setDraftToc((prev) =>
                                prev.map((t) =>
                                  t.id === item.id
                                    ? { ...t, title: e.target.value }
                                    : t
                                )
                              )
                            }
                          />
                          <input
                            type="number"
                            min={1}
                            max={book.pageCount}
                            className="text-input"
                            value={item.page}
                            onChange={(e) => {
                              const n = parseInt(e.target.value, 10);
                              setDraftToc((prev) =>
                                prev.map((t) =>
                                  t.id === item.id
                                    ? {
                                        ...t,
                                        page: Number.isNaN(n)
                                          ? 1
                                          : clamp(n, 1, book.pageCount),
                                      }
                                    : t
                                )
                              );
                            }}
                          />
                          <button
                            type="button"
                            className="btn btn-ghost btn-icon"
                            aria-label="Delete chapter"
                            onClick={() =>
                              setDraftToc((prev) =>
                                prev.filter((t) => t.id !== item.id)
                              )
                            }
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              ) : (
                <div className="toc-section" style={{ flex: 1 }}>
                  <div className="toc-section-header">
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.45rem',
                      }}
                    >
                      <ListTree size={16} />
                      <span className="field-label">
                        Table of Contents ({book.toc.length})
                      </span>
                    </div>
                    {book.tocSource !== 'none' && (
                      <span className="toc-badge">
                        {book.tocSource === 'outline'
                          ? 'Outline'
                          : book.tocSource === 'heuristic'
                            ? 'Auto-Scanned'
                            : 'Custom'}
                      </span>
                    )}
                  </div>

                  {book.toc.length === 0 ? (
                    <p className="empty-desc" style={{ fontSize: '0.84rem' }}>
                      No Table of Contents entries yet. Click{' '}
                      <strong>Edit Info &amp; TOC</strong> above to add chapters
                      or bookmarks.
                    </p>
                  ) : (
                    <nav
                      className="toc-list"
                      style={{ maxHeight: '420px' }}
                      aria-label="Book Table of Contents"
                    >
                      {book.toc.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          className={`toc-nav-item ${currentPage === item.page ? 'active' : ''}`}
                          style={{
                            paddingLeft: `${0.65 + item.level * 0.85}rem`,
                          }}
                          onClick={() => jumpToPage(item.page)}
                        >
                          <span
                            style={{
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {item.title}
                          </span>
                          <span className="toc-nav-page">p.{item.page}</span>
                        </button>
                      ))}
                    </nav>
                  )}
                </div>
              )}

              <div
                style={{
                  marginTop: 'auto',
                  paddingTop: '0.5rem',
                  borderTop: '1px solid var(--border-subtle)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <button
                  type="button"
                  className="btn btn-danger"
                  style={{ padding: '0.38rem 0.72rem', fontSize: '0.78rem' }}
                  onClick={() => onDeleteBook(book)}
                >
                  <Trash2 size={14} />
                  <span>Delete Book</span>
                </button>
              </div>
            </aside>

            {/* Right Stage: Live PDF Page Verification Preview */}
            <div className="inspector-stage">
              <div className="phase-note-banner">
                <Sparkles size={14} />
                <span>
                  Phase 1 Quick Inspector · 3D Flipbook &amp; Candle/Window
                  Ambience Modes coming in Phases 2–4
                </span>
              </div>

              <div className="page-canvas-frame">
                {renderError ? (
                  <div className="error-banner">{renderError}</div>
                ) : (
                  <div style={{ position: 'relative' }}>
                    <canvas ref={canvasRef} />
                    {isRendering && (
                      <div
                        style={{
                          position: 'absolute',
                          inset: 0,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          background: 'rgba(20, 12, 8, 0.32)',
                          borderRadius: '4px',
                          fontSize: '0.84rem',
                        }}
                      >
                        Rendering page {currentPage}…
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="page-controls-bar">
                <button
                  id="btn-prev-page"
                  type="button"
                  className="btn btn-secondary"
                  disabled={currentPage <= 1}
                  onClick={() => jumpToPage(currentPage - 1)}
                >
                  <ChevronLeft size={16} />
                  <span>Prev</span>
                </button>

                <span
                  style={{
                    fontSize: '0.86rem',
                    color: 'var(--text-secondary)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                  }}
                >
                  <BookOpen size={14} />
                  Page <strong>{currentPage}</strong> of {book.pageCount}
                </span>

                <button
                  id="btn-next-page"
                  type="button"
                  className="btn btn-secondary"
                  disabled={currentPage >= book.pageCount}
                  onClick={() => jumpToPage(currentPage + 1)}
                >
                  <span>Next</span>
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
