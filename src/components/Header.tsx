/*!
 * Foliora Flipbook — Copyright (c) 2026 Mansurul Hakim Shakib <mansurulhakim@gmail.com>
 */
import { BookOpen, Cloud, HardDrive, Info, Plus } from 'lucide-react';
import type { GoogleDriveUser } from '../services/googleDriveSync';
import type { ShelfTheme } from '../types/book';
import { formatFileSize } from '../utils/format';

interface HeaderProps {
  bookCount: number;
  totalBytes: number;
  theme: ShelfTheme;
  driveUser: GoogleDriveUser | null;
  pendingSyncCount: number;
  onThemeChange: (theme: ShelfTheme) => void;
  onDriveSyncClick: () => void;
  onAboutClick: () => void;
  onAddBookClick: () => void;
}

const THEME_OPTIONS: Array<{
  id: ShelfTheme;
  label: string;
  swatchClass: string;
}> = [
  { id: 'warm-wooden', label: 'Warm Wood', swatchClass: 'swatch-warm' },
  { id: 'ivory-studio', label: 'Ivory Studio', swatchClass: 'swatch-ivory' },
  { id: 'bright-paper', label: 'Bright Studio', swatchClass: 'swatch-bright' },
];

export function Header({
  bookCount,
  totalBytes,
  theme,
  driveUser,
  pendingSyncCount,
  onThemeChange,
  onDriveSyncClick,
  onAboutClick,
  onAddBookClick,
}: HeaderProps) {
  return (
    <header className="site-header">
      <div className="header-inner">
        <div className="brand-group">
          <div className="brand-crest" aria-hidden="true">
            <BookOpen size={20} strokeWidth={1.9} />
          </div>
          <div>
            <p className="brand-title">Foliora</p>
            <div className="brand-meta">
              <span>
                {bookCount} {bookCount === 1 ? 'Book' : 'Books'}
              </span>
              {totalBytes > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{formatFileSize(totalBytes)} local</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="header-actions">
          <div
            className="theme-switcher"
            role="group"
            aria-label="Bookshelf theme"
          >
            {THEME_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                id={`theme-btn-${opt.id}`}
                type="button"
                className="theme-btn"
                aria-pressed={theme === opt.id}
                title={`${opt.label} theme`}
                onClick={() => onThemeChange(opt.id)}
              >
                <span className={`theme-swatch ${opt.swatchClass}`} />
                <span className="theme-label">{opt.label}</span>
              </button>
            ))}
          </div>

          <button
            id="btn-drive-sync"
            type="button"
            className={`sync-status-btn ${driveUser ? 'connected' : ''}`}
            title={
              driveUser
                ? `Connected as ${driveUser.displayName} (Google Drive drive.file)`
                : 'Optional Google Drive Sync (drive.file)'
            }
            onClick={onDriveSyncClick}
          >
            {driveUser ? <Cloud size={14} /> : <HardDrive size={14} />}
            <span className="sync-btn-label">
              {driveUser
                ? pendingSyncCount > 0
                  ? `Sync (${pendingSyncCount})`
                  : 'Drive Synced'
                : 'Drive Sync'}
            </span>
          </button>

          <button
            id="btn-about-foliora"
            type="button"
            className="btn btn-ghost btn-icon header-info-btn"
            title="About Foliora & Developer Info"
            aria-label="About Foliora"
            onClick={onAboutClick}
          >
            <Info size={16} />
          </button>

          <button
            id="btn-add-pdf"
            type="button"
            className="btn btn-primary"
            onClick={onAddBookClick}
          >
            <Plus size={16} strokeWidth={2.4} />
            <span>Add PDF</span>
          </button>
        </div>
      </div>
    </header>
  );
}
