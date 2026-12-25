import {
  AlertCircle,
  BookMarked,
  Check,
  FileUp,
  ListTree,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { saveBookWithPdf } from '../db/database';
import { useObjectUrl } from '../hooks/useObjectUrl';
import { scanPdfFile } from '../services/pdfScanner';
import type {
  BookRecord,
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
  const [toc, setToc] = useState<TocItem[]>([]);
  const [isSaving, setIsSaving] = useState(false);

  const coverUrl = useObjectUrl(scanned?.coverBlob ?? null);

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
        title: title.trim() || scanned.title,
        author: author.trim(),
        fileName: scanned.fileName,
        fileSize: scanned.fileSize,
        pageCount: scanned.pageCount,
        coverBlob: scanned.coverBlob,
        coverAspectRatio: scanned.coverAspectRatio,
        toc: cleanedToc,
        tocSource:
          cleanedToc.length === 0
            ? 'none'
            : scanned.tocSource === 'none'
              ? 'manual'
              : scanned.tocSource,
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
                <div className="cover-preview-frame">
                  {coverUrl ? (
                    <img src={coverUrl} alt={`Cover of ${title}`} />
                  ) : (
                    <div className="book-cover-fallback">
                      <span className="book-cover-fallback-title">{title}</span>
                    </div>
                  )}
                  <div className="book-spine-groove" />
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
