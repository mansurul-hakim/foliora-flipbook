import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookMarked,
  Check,
  FileImage,
  FileUp,
  ListTree,
  Plus,
  Shuffle,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { saveBookWithPdf } from '../db/database';
import { useObjectUrl } from '../hooks/useObjectUrl';
import { generateModernCoverBlob } from '../services/coverGenerator';
import { renderPdfPageAsCover, scanPdfFile } from '../services/pdfScanner';
import type {
  BookRecord,
  ReadingDirection,
  ScannedPdfResult,
  ScanProgress,
  TocItem,
} from '../types/book';
import { clamp, formatFileSize, generateId } from '../utils/format';

interface BookUploadModalProps {
  initialFile?: File | null;
  onClose: () => void;
  onBookSaved: (book: BookRecord) => void;
}

export function BookUploadModal({
  initialFile,
  onClose,
  onBookSaved,
}: BookUploadModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(
    initialFile ?? null
  );
  const [isDragging, setIsDragging] = useState(false);
  const [progress, setProgress] = useState<ScanProgress | null>(() =>
    initialFile
      ? { stage: 'loading', percent: 8, message: 'Starting PDF scan…' }
      : null
  );
  const [scanned, setScanned] = useState<ScannedPdfResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Editable review state
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [readingDirection, setReadingDirection] =
    useState<ReadingDirection>('ltr');
  const [toc, setToc] = useState<TocItem[]>([]);
  const [isSaving, setIsSaving] = useState(false);

  // Cover customization: defaults to modern readable designer cover; user may optionally pick any PDF page
  const [coverMode, setCoverMode] = useState<'modern' | 'pdf-page'>('modern');
  const [coverSeed, setCoverSeed] = useState<number>(() =>
    Math.floor(Math.random() * 100000)
  );
  const [coverPageNum, setCoverPageNum] = useState<number>(1);
  const [activeCoverBlob, setActiveCoverBlob] = useState<Blob | null>(null);
  const [isUpdatingCover, setIsUpdatingCover] = useState(false);

  const coverUrl = useObjectUrl(activeCoverBlob ?? scanned?.coverBlob ?? null);

  async function processFile(file: File) {
    if (
      file.type !== 'application/pdf' &&
      !file.name.toLowerCase().endsWith('.pdf')
    ) {
      setError('Please select a valid PDF (.pdf) file.');
      return;
    }

    setError(null);
    setSelectedFile(file);
    setScanned(null);
    setCoverMode('modern');
    setCoverPageNum(1);
    setReadingDirection('ltr');
    setActiveCoverBlob(null);
    setProgress({
      stage: 'loading',
      percent: 8,
      message: 'Starting PDF scan…',
    });

    try {
      const result = await scanPdfFile(file, setProgress);
      setScanned(result);
      setTitle(result.title);
      setAuthor(result.author);
      setToc(result.toc);
      setActiveCoverBlob(result.coverBlob);
      setProgress(null);
    } catch (err) {
      console.error('PDF scan failed:', err);
      setError(
        'Could not read this PDF. Make sure it is not corrupted or password-locked.'
      );
      setProgress(null);
      setSelectedFile(null);
    }
  }

  useEffect(() => {
    if (!initialFile) return;
    let cancelled = false;

    scanPdfFile(initialFile, (p) => {
      if (!cancelled) setProgress(p);
    })
      .then((result) => {
        if (cancelled) return;
        setScanned(result);
        setTitle(result.title);
        setAuthor(result.author);
        setToc(result.toc);
        setActiveCoverBlob(result.coverBlob);
        setProgress(null);
      })
      .catch((err) => {
        console.error('PDF scan failed:', err);
        if (cancelled) return;
        setError(
          'Could not read this PDF. Make sure it is not corrupted or password-locked.'
        );
        setProgress(null);
        setSelectedFile(null);
      });

    return () => {
      cancelled = true;
    };
  }, [initialFile]);

  // Live-update modern cover whenever title, author, or design seed changes
  useEffect(() => {
    if (!scanned || coverMode !== 'modern') return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void generateModernCoverBlob(
        title.trim() || scanned.title,
        author.trim(),
        coverSeed
      ).then((blob) => {
        if (!cancelled && blob) {
          setActiveCoverBlob(blob);
        }
      });
    }, 120);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [scanned, coverMode, title, author, coverSeed]);

  async function handleSelectPdfPageCover(pageNum: number) {
    if (!selectedFile || !scanned) return;
    const safePage = clamp(Math.round(pageNum), 1, scanned.pageCount);
    setCoverPageNum(safePage);
    setCoverMode('pdf-page');
    setIsUpdatingCover(true);
    try {
      const { coverBlob } = await renderPdfPageAsCover(selectedFile, safePage);
      if (coverBlob) {
        setActiveCoverBlob(coverBlob);
      }
    } catch (err) {
      console.error('Failed to extract PDF page cover:', err);
    } finally {
      setIsUpdatingCover(false);
    }
  }

  function handleAddTocRow() {
    if (!scanned) return;
    const lastPage = toc.length > 0 ? toc[toc.length - 1].page : 1;
    setToc((prev) => [
      ...prev,
      {
        id: generateId(),
        title: `Chapter ${prev.length + 1}`,
        page: clamp(lastPage, 1, scanned.pageCount),
        level: 0,
      },
    ]);
  }

  function handleUpdateTocRow(
    id: string,
    field: 'title' | 'page',
    rawValue: string
  ) {
    if (!scanned) return;
    setToc((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        if (field === 'title') return { ...item, title: rawValue };
        const parsed = parseInt(rawValue, 10);
        return {
          ...item,
          page: Number.isNaN(parsed)
            ? 1
            : clamp(parsed, 1, scanned.pageCount),
        };
      })
    );
  }

  function handleRemoveTocRow(id: string) {
    setToc((prev) => prev.filter((item) => item.id !== id));
  }

  async function handleConfirmSave() {
    if (!scanned || !selectedFile) return;
    setIsSaving(true);
    setError(null);

    try {
      const finalTitle = title.trim() || scanned.title;
      const finalAuthor = author.trim();

      // Guarantee the saved cover matches the final chosen cover mode and title
      let finalCoverBlob = activeCoverBlob ?? scanned.coverBlob;
      if (coverMode === 'modern') {
        const fresh = await generateModernCoverBlob(
          finalTitle,
          finalAuthor,
          coverSeed
        );
        if (fresh) finalCoverBlob = fresh;
      }

      const cleanedToc = toc
        .map((item) => ({
          ...item,
          title: item.title.trim(),
          page: clamp(item.page, 1, scanned.pageCount),
        }))
        .filter((item) => item.title.length > 0);

      const now = Date.now();
      const newBook: BookRecord = {
        id: generateId(),
        title: finalTitle,
        author: finalAuthor,
        fileName: scanned.fileName,
        fileSize: scanned.fileSize,
        pageCount: scanned.pageCount,
        coverBlob: finalCoverBlob,
        coverAspectRatio: scanned.coverAspectRatio,
        toc: cleanedToc,
        tocSource:
          cleanedToc.length === 0
            ? 'none'
            : scanned.tocSource === 'none'
              ? 'manual'
              : scanned.tocSource,
        readingDirection,
        lastPage: 1,
        createdAt: now,
        updatedAt: now,
        syncStatus: 'local',
      };

      await saveBookWithPdf(newBook, selectedFile);
      onBookSaved(newBook);
    } catch (err) {
      console.error('Failed to save book to IndexedDB:', err);
      setError(
        'Could not save the PDF locally. Your browser storage may be full.'
      );
      setIsSaving(false);
    }
  }

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !progress && !isSaving) {
          onClose();
        }
      }}
    >
      <div className="modal-panel">
        <div className="modal-header">
          <h2 id="upload-modal-title" className="modal-title">
            {scanned ? 'Review Book & Table of Contents' : 'Add PDF Book'}
          </h2>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            aria-label="Close upload dialog"
            disabled={Boolean(progress) || isSaving}
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {error && (
            <div className="error-banner" role="alert">
              <AlertCircle size={16} />
              <span>{error}</span>
            </div>
          )}

          {/* Stage 1: Pick or Drop PDF */}
          {!progress && !scanned && (
            <div
              className={`upload-dropzone ${isDragging ? 'active' : ''}`}
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                const dropped = e.dataTransfer.files?.[0];
                if (dropped) void processFile(dropped);
              }}
            >
              <div className="empty-icon-circle">
                <FileUp size={26} />
              </div>
              <div>
                <strong>Drop your PDF here</strong> or click to browse
              </div>
              <p className="empty-desc">
                Foliora scans your PDF locally in your browser to extract the
                book cover, title, and Table of Contents—saved offline on this
                device.
              </p>
              <input
                ref={fileInputRef}
                id="pdf-file-input"
                type="file"
                accept="application/pdf,.pdf"
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void processFile(file);
                }}
              />
            </div>
          )}

          {/* Stage 2: Scanning Progress */}
          {progress && (
            <div className="scan-progress-box">
              <div className="empty-icon-circle">
                <BookMarked size={26} />
              </div>
              <div>
                <strong>{progress.message}</strong>
                {selectedFile && (
                  <p className="empty-desc" style={{ marginTop: '0.25rem' }}>
                    {selectedFile.name} ({formatFileSize(selectedFile.size)})
                  </p>
                )}
              </div>
              <div className="progress-track" aria-label="Scan progress">
                <div
                  className="progress-fill"
                  style={{ width: `${progress.percent}%` }}
                />
              </div>
            </div>
          )}

          {/* Stage 3: Review Cover, Book Name & Extracted TOC */}
          {scanned && !progress && (
            <>
              <div className="review-grid">
                <div className="cover-preview-col">
                  <div
                    className={`cover-preview-frame ${readingDirection === 'rtl' ? 'rtl' : ''}`}
                    style={{
                      opacity: isUpdatingCover ? 0.68 : 1,
                      transition: 'opacity 150ms ease',
                    }}
                  >
                    {coverUrl ? (
                      <img src={coverUrl} alt={`Cover of ${title}`} />
                    ) : (
                      <div className="book-cover-fallback">
                        <span className="book-cover-fallback-title">
                          {title}
                        </span>
                      </div>
                    )}
                    <div
                      className={`book-spine-groove ${readingDirection === 'rtl' ? 'rtl' : ''}`}
                    />
                  </div>

                  <div
                    className="cover-mode-bar"
                    role="group"
                    aria-label="Cover source"
                  >
                    <button
                      id="btn-cover-modern"
                      type="button"
                      aria-pressed={coverMode === 'modern'}
                      className={`cover-mode-chip ${coverMode === 'modern' ? 'active' : ''}`}
                      onClick={() => setCoverMode('modern')}
                    >
                      <Sparkles size={12} />
                      <span>Modern</span>
                    </button>
                    <button
                      id="btn-cover-pdf-page"
                      type="button"
                      aria-pressed={coverMode === 'pdf-page'}
                      className={`cover-mode-chip ${coverMode === 'pdf-page' ? 'active' : ''}`}
                      onClick={() => void handleSelectPdfPageCover(coverPageNum)}
                    >
                      <FileImage size={12} />
                      <span>PDF Page</span>
                    </button>
                  </div>

                  {coverMode === 'modern' ? (
                    <button
                      id="btn-shuffle-cover"
                      type="button"
                      className="btn btn-secondary"
                      style={{
                        width: '100%',
                        padding: '0.35rem 0.55rem',
                        fontSize: '0.75rem',
                      }}
                      onClick={() =>
                        setCoverSeed(
                          (s) => s + 1 + Math.floor(Math.random() * 997)
                        )
                      }
                    >
                      <Shuffle size={12} />
                      <span>New Design</span>
                    </button>
                  ) : (
                    <div className="cover-page-picker">
                      <label htmlFor="input-cover-page">Page</label>
                      <input
                        id="input-cover-page"
                        type="number"
                        min={1}
                        max={scanned.pageCount}
                        value={coverPageNum}
                        disabled={isSaving}
                        className="text-input"
                        onChange={(e) => {
                          const p = parseInt(e.target.value, 10);
                          if (!Number.isNaN(p)) {
                            void handleSelectPdfPageCover(p);
                          }
                        }}
                      />
                    </div>
                  )}
                </div>

                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.85rem',
                  }}
                >
                  <div className="field-group">
                    <label className="field-label" htmlFor="input-book-title">
                      Book Name
                    </label>
                    <input
                      id="input-book-title"
                      type="text"
                      className="text-input"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="Enter book title"
                    />
                  </div>

                  <div className="field-group">
                    <label className="field-label" htmlFor="input-book-author">
                      Author (optional)
                    </label>
                    <input
                      id="input-book-author"
                      type="text"
                      className="text-input"
                      value={author}
                      onChange={(e) => setAuthor(e.target.value)}
                      placeholder="e.g. Humayun Ahmed"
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
                        id="btn-dir-ltr"
                        type="button"
                        aria-pressed={readingDirection === 'ltr'}
                        className={`direction-option-btn ${readingDirection === 'ltr' ? 'active' : ''}`}
                        onClick={() => setReadingDirection('ltr')}
                      >
                        <span className="direction-option-head">
                          <ArrowLeft size={13} />
                          <span>Left (Default)</span>
                        </span>
                        <span className="direction-option-sub">
                          English, Bangla
                        </span>
                      </button>
                      <button
                        id="btn-dir-rtl"
                        type="button"
                        aria-pressed={readingDirection === 'rtl'}
                        className={`direction-option-btn ${readingDirection === 'rtl' ? 'active' : ''}`}
                        onClick={() => setReadingDirection('rtl')}
                      >
                        <span className="direction-option-head">
                          <span>Right</span>
                          <ArrowRight size={13} />
                        </span>
                        <span className="direction-option-sub">
                          Arabic, Quran Majeed
                        </span>
                      </button>
                    </div>
                  </div>

                  <div className="brand-meta">
                    <span>{scanned.pageCount} pages</span>
                    <span>·</span>
                    <span>{formatFileSize(scanned.fileSize)}</span>
                    <span>·</span>
                    <span>{scanned.fileName}</span>
                  </div>
                </div>
              </div>

              <div className="toc-section">
                <div className="toc-section-header">
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.5rem',
                    }}
                  >
                    <ListTree size={16} />
                    <span className="field-label">
                      Table of Contents ({toc.length})
                    </span>
                    <span className="toc-badge">
                      {scanned.tocSource === 'outline'
                        ? 'Embedded Outline'
                        : scanned.tocSource === 'heuristic'
                          ? 'Auto-Scanned'
                          : 'Manual'}
                    </span>
                  </div>

                  <button
                    id="btn-add-toc-row"
                    type="button"
                    className="btn btn-secondary"
                    style={{ padding: '0.32rem 0.65rem', fontSize: '0.78rem' }}
                    onClick={handleAddTocRow}
                  >
                    <Plus size={14} />
                    <span>Add Entry</span>
                  </button>
                </div>

                {toc.length === 0 ? (
                  <p className="empty-desc" style={{ maxWidth: 'none' }}>
                    No chapters were auto-detected in this PDF. You can add
                    bookmarks now or anytime later from the bookshelf.
                  </p>
                ) : (
                  <div className="toc-list">
                    {toc.map((item) => (
                      <div key={item.id} className="toc-edit-row">
                        <input
                          type="text"
                          className="text-input"
                          value={item.title}
                          aria-label="Chapter title"
                          onChange={(e) =>
                            handleUpdateTocRow(item.id, 'title', e.target.value)
                          }
                        />
                        <input
                          type="number"
                          min={1}
                          max={scanned.pageCount}
                          className="text-input"
                          value={item.page}
                          aria-label="Page number"
                          onChange={(e) =>
                            handleUpdateTocRow(item.id, 'page', e.target.value)
                          }
                        />
                        <button
                          type="button"
                          className="btn btn-ghost btn-icon"
                          aria-label="Remove TOC entry"
                          onClick={() => handleRemoveTocRow(item.id)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        <div className="modal-footer">
          {scanned ? (
            <>
              <button
                type="button"
                className="btn btn-ghost"
                disabled={isSaving}
                onClick={() => {
                  setScanned(null);
                  setSelectedFile(null);
                  setToc([]);
                }}
              >
                Choose another PDF
              </button>
              <button
                id="btn-save-book"
                type="button"
                className="btn btn-primary"
                disabled={isSaving}
                onClick={() => void handleConfirmSave()}
              >
                <Check size={16} />
                <span>{isSaving ? 'Saving…' : 'Place on Bookshelf'}</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              className="btn btn-ghost"
              style={{ marginLeft: 'auto' }}
              disabled={Boolean(progress)}
              onClick={onClose}
            >
              Cancel
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
