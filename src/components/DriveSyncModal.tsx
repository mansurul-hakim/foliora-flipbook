import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  CloudOff,
  FolderSync,
  LogOut,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { getAllBooks, getDriveSyncConfig } from '../db/database';
import {
  googleDriveSync,
  type GoogleDriveUser,
  type SyncProgressUpdate,
  type SyncSummary,
} from '../services/googleDriveSync';
import type { BookRecord } from '../types/book';
import { formatRelativeDate } from '../utils/format';

interface DriveSyncModalProps {
  books: BookRecord[];
  driveUser: GoogleDriveUser | null;
  onUserChange: (user: GoogleDriveUser | null) => void;
  onBooksRefreshed: (books: BookRecord[]) => void;
  onClose: () => void;
}

export function DriveSyncModal({
  books,
  driveUser,
  onUserChange,
  onBooksRefreshed,
  onClose,
}: DriveSyncModalProps) {
  const [savedClientId, setSavedClientId] = useState('');
  const [lastSyncAt, setLastSyncAt] = useState<number | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [progress, setProgress] = useState<SyncProgressUpdate | null>(null);
  const [summary, setSummary] = useState<SyncSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void getDriveSyncConfig().then((cfg) => {
      setSavedClientId(cfg.customClientId);
      setLastSyncAt(cfg.lastSyncAt);
    });
  }, []);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !isBusy) onClose();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isBusy, onClose]);

  const activeClientId = googleDriveSync.getConfiguredClientId(savedClientId);
  const syncedCount = books.filter((b) => b.syncStatus === 'synced').length;
  const localOnlyCount = books.filter(
    (b) => b.syncStatus === 'local' || b.syncStatus === 'pending'
  ).length;
  const cloudOnlyCount = books.filter(
    (b) => b.syncStatus === 'cloud-only'
  ).length;

  async function runSync() {
    setIsBusy(true);
    setError(null);
    setSummary(null);
    try {
      const result = await googleDriveSync.syncLibrary(setProgress);
      const updatedBooks = await getAllBooks();
      onBooksRefreshed(updatedBooks);
      setLastSyncAt(result.syncedAt);
      setSummary(result);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Google Drive sync failed.'
      );
    } finally {
      setIsBusy(false);
      setProgress(null);
    }
  }

  async function handleSignInAndSync() {
    setError(null);
    if (!activeClientId) {
      setError(
        'Google Drive cloud sync is not enabled on this server yet. Your books remain safely stored on this device.'
      );
      return;
    }

    setIsBusy(true);
    try {
      const user = await googleDriveSync.signIn(activeClientId);
      onUserChange(user);
      await runSync();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not sign in with Google.'
      );
      setIsBusy(false);
      setProgress(null);
    }
  }

  function handleSignOut() {
    googleDriveSync.signOut();
    onUserChange(null);
    setSummary(null);
    setError(null);
  }

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="drive-sync-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isBusy) onClose();
      }}
    >
      <div className="modal-panel" id="drive-sync-modal">
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <FolderSync size={20} style={{ color: 'var(--accent)' }} />
            <div>
              <h2 id="drive-sync-modal-title" className="modal-title">
                Google Drive Sync
              </h2>
              <span className="brand-meta">
                Sync your bookshelf &amp; reading progress across devices
              </span>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-ghost btn-icon"
            aria-label="Close Google Drive Sync modal"
            disabled={isBusy}
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {/* End-User Privacy Assurance */}
          <div className="drive-privacy-card">
            <ShieldCheck
              size={18}
              style={{ color: 'var(--success)', flexShrink: 0, marginTop: 2 }}
            />
            <div>
              <strong style={{ fontSize: '0.86rem' }}>
                Private &amp; Secure Library Backup
              </strong>
              <p className="empty-desc" style={{ fontSize: '0.8rem', marginTop: 2 }}>
                Foliora only accesses the books it saves inside its own{' '}
                <strong>Foliora Books</strong> folder in your Google Drive. It
                cannot see any of your other personal Drive files, and your
                library always stays available offline on this device.
              </p>
            </div>
          </div>

          {error && (
            <div className="error-banner" role="alert">
              <AlertCircle size={16} />
              <span>{error}</span>
            </div>
          )}

          {/* Account Card */}
          {driveUser ? (
            <div className="drive-account-card">
              <div
                style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}
              >
                {driveUser.photoLink ? (
                  <img
                    src={driveUser.photoLink}
                    alt={driveUser.displayName}
                    className="drive-avatar"
                  />
                ) : (
                  <div
                    className="empty-icon-circle"
                    style={{ width: 40, height: 40 }}
                  >
                    <Cloud size={18} />
                  </div>
                )}
                <div>
                  <strong style={{ display: 'block', fontSize: '0.92rem' }}>
                    {driveUser.displayName}
                  </strong>
                  <span className="brand-meta">
                    {driveUser.emailAddress || 'Connected to Google Drive'}
                  </span>
                </div>
              </div>

              <button
                id="btn-drive-signout"
                type="button"
                className="btn btn-ghost"
                style={{ fontSize: '0.8rem', padding: '0.4rem 0.7rem' }}
                disabled={isBusy}
                onClick={handleSignOut}
              >
                <LogOut size={14} />
                <span>Sign Out</span>
              </button>
            </div>
          ) : (
            <div className="drive-account-card">
              <div
                style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}
              >
                <div
                  className="empty-icon-circle"
                  style={{ width: 40, height: 40 }}
                >
                  <CloudOff size={18} />
                </div>
                <div>
                  <strong style={{ display: 'block', fontSize: '0.9rem' }}>
                    Not Connected
                  </strong>
                  <span className="brand-meta">
                    Sign in with your Google account to back up and sync books
                    across your phone, tablet, and desktop.
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Library Sync Breakdown */}
          <div className="drive-stats-row">
            <div className="drive-stat-box">
              <strong>{syncedCount}</strong>
              <span>Synced</span>
            </div>
            <div className="drive-stat-box">
              <strong>{localOnlyCount}</strong>
              <span>Saved Locally</span>
            </div>
            <div className="drive-stat-box">
              <strong>{cloudOnlyCount}</strong>
              <span>In Cloud</span>
            </div>
          </div>

          {lastSyncAt && (
            <p className="brand-meta" style={{ margin: 0 }}>
              Last synced: {formatRelativeDate(lastSyncAt)}
            </p>
          )}

          {/* Live Sync Progress */}
          {progress && (
            <div className="scan-progress-box" style={{ padding: '0.8rem 0' }}>
              <strong style={{ fontSize: '0.86rem' }}>{progress.message}</strong>
              <div className="progress-track">
                <div
                  className="progress-fill"
                  style={{ width: `${progress.percent}%` }}
                />
              </div>
            </div>
          )}

          {/* Sync Complete Feedback */}
          {summary && !progress && (
            <div className="drive-success-banner">
              <CheckCircle2 size={16} />
              <span>
                Sync complete — {summary.totalSynced} total books in Drive (
                {summary.uploaded} uploaded, {summary.downloadedMeta} pulled from
                other devices, {summary.updated} updated).
              </span>
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button
            type="button"
            className="btn btn-ghost"
            disabled={isBusy}
            onClick={onClose}
          >
            Close
          </button>

          {driveUser ? (
            <button
              id="btn-drive-sync-now"
              type="button"
              className="btn btn-primary"
              disabled={isBusy}
              onClick={() => void runSync()}
            >
              <RefreshCw size={15} className={isBusy ? 'spin-icon' : ''} />
              <span>{isBusy ? 'Syncing…' : 'Sync Library Now'}</span>
            </button>
          ) : (
            <button
              id="btn-drive-signin"
              type="button"
              className="btn btn-primary"
              disabled={isBusy}
              onClick={() => void handleSignInAndSync()}
            >
              <Cloud size={15} />
              <span>{isBusy ? 'Connecting…' : 'Continue with Google'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
