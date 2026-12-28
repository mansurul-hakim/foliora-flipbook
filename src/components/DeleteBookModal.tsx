import { Trash2, X } from 'lucide-react';
import { useEffect } from 'react';
import type { BookRecord } from '../types/book';

interface DeleteBookModalProps {
  book: BookRecord;
  isDeleting: boolean;
  isDriveConnected: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function DeleteBookModal({
  book,
  isDeleting,
  isDriveConnected,
  onConfirm,
  onCancel,
}: DeleteBookModalProps) {
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !isDeleting) {
        onCancel();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isDeleting, onCancel]);

  return (
    <div
      id="delete-book-modal-backdrop"
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-book-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isDeleting) {
          onCancel();
        }
      }}
    >
      <div className="modal-panel delete-confirm-panel">
        <div className="modal-header">
          <div className="delete-modal-heading-group">
            <span className="delete-modal-icon" aria-hidden="true">
              <Trash2 size={18} />
            </span>
            <h2 id="delete-book-modal-title" className="modal-title">
              Remove Book
            </h2>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            aria-label="Close delete confirmation"
            disabled={isDeleting}
            onClick={onCancel}
          >
            <X size={18} />
          </button>
        </div>

        <div className="modal-body delete-confirm-body">
          <p className="delete-confirm-lead">
            Are you sure you want to remove{' '}
            <strong className="delete-confirm-book-name">
              &ldquo;{book.title}&rdquo;
            </strong>{' '}
            from your bookshelf?
          </p>
          <p className="delete-confirm-note">
            {isDriveConnected && book.driveFileId
              ? 'This will remove the book from your local library and delete its synced copy from Google Drive.'
              : 'This removes the PDF and its reading progress from your local browser storage. Your original file on your device is untouched.'}
          </p>
        </div>

        <div className="modal-footer">
          <button
            id="btn-cancel-delete-book"
            type="button"
            className="btn btn-secondary"
            disabled={isDeleting}
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            id="btn-confirm-delete-book"
            type="button"
            className="btn btn-danger"
            disabled={isDeleting}
            onClick={onConfirm}
          >
            <Trash2 size={15} />
            <span>{isDeleting ? 'Removing…' : 'Remove Book'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
