/*!
 * Foliora Flipbook — Formatting & Device Utilities
 * Copyright (c) 2026 Mansurul Hakim Shakib <mansurulhakim@gmail.com>
 */

export function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function cleanFileNameToTitle(fileName: string): string {
  const withoutExt = fileName.replace(/\.pdf$/i, '');
  const spaced = withoutExt
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!spaced) return 'Untitled Book';

  // Preserve original casing if it already has mixed case, otherwise title-case
  const isAllLower = spaced === spaced.toLowerCase();
  const isAllUpper = spaced === spaced.toUpperCase();
  if (isAllLower || isAllUpper) {
    return spaced
      .toLowerCase()
      .replace(/\b([a-z])/g, (m) => m.toUpperCase());
  }
  return spaced;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let unitIdx = 0;
  while (value >= 1024 && unitIdx < units.length - 1) {
    value /= 1024;
    unitIdx++;
  }
  return `${value < 10 && unitIdx > 0 ? value.toFixed(1) : Math.round(value)} ${units[unitIdx]}`;
}

export function formatRelativeDate(timestamp: number): string {
  const diffMs = Date.now() - timestamp;
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(timestamp).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Detects mobile/tablet hardware even when the user enables "Desktop site" in a mobile browser
 * (which spoofs viewport width to ~980px and hides "Mobile" from navigator.userAgent).
 * Always returns `false` on desktop PCs and laptops with a fine mouse/trackpad pointer.
 */
export function isMobileGpuDevice(viewportWidth?: number): boolean {
  if (typeof window === 'undefined') return false;
  const w = viewportWidth ?? window.innerWidth;
  if (w < 760) return true;
  if (
    typeof navigator !== 'undefined' &&
    /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)
  ) {
    return true;
  }
  if (typeof window.matchMedia === 'function') {
    const hasCoarse = window.matchMedia('(pointer: coarse)').matches;
    const hasFine = window.matchMedia('(any-pointer: fine)').matches;
    if (hasCoarse && !hasFine) return true;
  }
  return false;
}
