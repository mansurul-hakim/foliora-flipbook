import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  CloudOff,
  FolderSync,
  KeyRound,
  LogOut,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  getAllBooks,
  getDriveSyncConfig,
  saveDriveSyncConfig,
} from '../db/database';
import {
  DRIVE_FILE_SCOPE,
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
  const envClientId = (
    (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) ?? ''
  ).trim();

  const [customClientId, setCustomClientId] = useState('');
  const [lastSyncAt, setLastSyncAt] = useState<number | null>(null);
  const [showSetup, setShowSetup] = useState(!envClientId);
  const [isBusy, setIsBusy] = useState(false);
  const [progress, setProgress] = useState<SyncProgressUpdate | null>(null);
  const [summary, setSummary] = useState<SyncSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void getDriveSyncConfig().then((cfg) => {
      setCustomClientId(cfg.customClientId);
      setLastSyncAt(cfg.lastSyncAt);
      if (envClientId || cfg.customClientId) {
        setShowSetup(false);
      }
    });
  }, [envClientId]);

  const activeClientId = googleDriveSync.getConfiguredClientId(customClientId);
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
      setShowSetup(true);
      setError(
        'Enter your Google OAuth Web Client ID below (or set VITE_GOOGLE_CLIENT_ID in .env) to enable Drive sync.'
      );
      return;
    }

    setIsBusy(true);
    try {
      if (customClientId.trim()) {
        await saveDriveSyncConfig({ customClientId: customClientId.trim() });
      }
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
                Optional cross-device bookshelf backup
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
          {/* Minimal Permission Privacy Notice */}
          <div className="drive-privacy-card">
            <ShieldCheck
              size={18}
              style={{ color: 'var(--success)', flexShrink: 0, marginTop: 2 }}
            />
            <div>
              <strong style={{ fontSize: '0.86rem' }}>
                Minimal Privacy Permission (<code>drive.file</code>)
              </strong>
              <p className="empty-desc" style={{ fontSize: '0.8rem', marginTop: 2 }}>
                Foliora only requests access to files it creates inside your{' '}
                <strong>Foliora Books</strong> folder (<code>{DRIVE_FILE_SCOPE}</code>
                ). It cannot see or read your other Drive documents, and your
                books always remain saved locally even if you never sign in.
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
                  <div className="empty-icon-circle" style={{ width: 40, height: 40 }}>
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
                <div className="empty-icon-circle" style={{ width: 40, height: 40 }}>
                  <CloudOff size={18} />
                </div>
                <div>
                  <strong style={{ display: 'block', fontSize: '0.9rem' }}>
                    Guest / Local-Only Mode
                  </strong>
                  <span className="brand-meta">
                    Books are saved in this browser&apos;s IndexedDB.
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
              <span>Local / Pending</span>
            </div>
            <div className="drive-stat-box">
              <strong>{cloudOnlyCount}</strong>
              <span>Cloud Ready</span>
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

          {/* Optional Self-Host OAuth Client ID Setup */}
          {!driveUser && (
            <div className="drive-setup-section">
              <button
                id="btn-toggle-oauth-setup"
                type="button"
                className="btn btn-ghost"
                style={{
                  padding: '0.35rem 0.5rem',
                  fontSize: '0.8rem',
                  alignSelf: 'flex-start',
                }}
                onClick={() => setShowSetup((s) => !s)}
              >
                <KeyRound size={14} />
                <span>
                  {showSetup
                    ? 'Hide OAuth Client ID Setup'
                    : activeClientId
                      ? 'OAuth Client ID Configured (Edit)'
                      : 'Configure Google OAuth Client ID'}
                </span>
              </button>

              {showSetup && (
                <div className="drive-setup-box">
                  <div className="field-group">
                    <label className="field-label" htmlFor="input-google-client-id">
                      Google OAuth 2.0 Web Client ID
                    </label>
                    <input
                      id="input-google-client-id"
                      type="text"
                      className="text-input"
                      value={customClientId}
                      onChange={(e) => setCustomClientId(e.target.value)}
                      placeholder="1234567890-abcdefg.apps.googleusercontent.com"
                    />
                  </div>
                  <ol className="drive-setup-steps">
                    <li>
                      Enable <strong>Google Drive API</strong> in Google Cloud
                      Console.
                    </li>
                    <li>
                      Create an <strong>OAuth 2.0 Client ID (Web)</strong> and
                      add your site URL to <em>Authorized JavaScript origins</em>
                      .
                    </li>
                    <li>
                      Add only the non-sensitive{' '}
                      <code>.../auth/drive.file</code> scope on the OAuth
                      consent screen.
                    </li>
                  </ol>
                </div>
              )}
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
              <span>{isBusy ? 'Connecting…' : 'Sign in with Google & Sync'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
