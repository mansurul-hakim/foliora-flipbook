/*!
 * Foliora Flipbook — 3D Flipbook Reader UI
 * Copyright (c) 2026 Mansurul Hakim Shakib <mansurulhakim@gmail.com>
 */
import {
  ArrowLeft,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Flame,
  LampDesk,
  LayoutGrid,
  Lightbulb,
  ListTree,
  Moon,
  Pencil,
  Plus,
  RectangleVertical,
  RotateCcw,
  Sun,
  Trash2,
  Trees,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { savePreferences, updateBookMeta } from '../db/database';
import {
  ambientAudio,
  getSoundscapeProfile,
} from '../services/ambientAudio';
import { googleDriveSync } from '../services/googleDriveSync';
import { PdfBookSession } from '../services/pdfPageRenderer';
import { AMBIENCE_PRESETS } from '../three/ambienceRig';
import {
  FlipbookScene,
  type FlipbookStateSnapshot,
  type ReaderLayoutMode,
} from '../three/FlipbookScene';
import type {
  BookRecord,
  LightingMode,
  ReadingDirection,
  ShelfTheme,
  TocItem,
} from '../types/book';
import { clamp, generateId, isMobileGpuDevice } from '../utils/format';

function parsePageInput(raw: string): number {
  const ascii = raw
    .trim()
    .replace(/[\u09E6-\u09EF]/g, (ch) => String(ch.charCodeAt(0) - 0x09e6))
    .replace(/[\u0966-\u096F]/g, (ch) => String(ch.charCodeAt(0) - 0x0966))
    .replace(/[\u0660-\u0669]/g, (ch) => String(ch.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (ch) => String(ch.charCodeAt(0) - 0x06f0));
  return parseInt(ascii, 10);
}

interface PageThumbnailTileProps {
  session: PdfBookSession | null;
  pageNum: number;
  isActive: boolean;
  hasChapter?: boolean;
  onSelect: (pageNum: number) => void;
}

function PageThumbnailTile({
  session,
  pageNum,
  isActive,
  hasChapter,
  onSelect,
}: PageThumbnailTileProps) {
  const [thumbUrl, setThumbUrl] = useState<string | null>(null);
  const cachedThumbUrl = session?.peekThumbnailUrl(pageNum) ?? null;
  const displayThumbUrl = thumbUrl ?? cachedThumbUrl;

  useEffect(() => {
    if (!session || cachedThumbUrl) return;
    let cancelled = false;

    const cancelPending = session.requestPageThumbnail(pageNum, 120, (url) => {
      if (!cancelled && url) setThumbUrl(url);
    });

    return () => {
      cancelled = true;
      cancelPending();
    };
  }, [session, pageNum, cachedThumbUrl]);

  return (
    <button
      type="button"
      className={`reader-page-tile ${isActive ? 'active' : ''}`}
      aria-label={`Go to page ${pageNum}`}
      aria-current={isActive ? 'page' : undefined}
      onClick={() => onSelect(pageNum)}
    >
      <span className="reader-page-thumb-frame">
        {displayThumbUrl ? (
          <img
            src={displayThumbUrl}
            alt={`Page ${pageNum}`}
            decoding="async"
          />
        ) : (
          <span className="reader-page-thumb-placeholder">{pageNum}</span>
        )}
        {hasChapter && (
          <span className="reader-page-tile-dot" aria-hidden="true" />
        )}
      </span>
      <span className="reader-page-tile-label">Page {pageNum}</span>
    </button>
  );
}

const VIRTUAL_ROW_HEIGHT = 204;

interface VirtualizedPagesGridProps {
  session: PdfBookSession | null;
  pageCount: number;
  currentPage: number;
  leftPage: number | null;
  rightPage: number | null;
  tocPageSet: Set<number>;
  onSelect: (pageNum: number) => void;
}

function VirtualizedPagesGrid({
  session,
  pageCount,
  currentPage,
  leftPage,
  rightPage,
  tocPageSet,
  onSelect,
}: VirtualizedPagesGridProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const pauseTimerRef = useRef<number | null>(null);
  const [scrollTop, setScrollTop] = useState(() =>
    Math.max(0, Math.floor((currentPage - 1) / 2) * VIRTUAL_ROW_HEIGHT - 80)
  );
  const [viewportH, setViewportH] = useState(540);

  const totalRows = Math.max(1, Math.ceil(pageCount / 2));
  const totalHeight = totalRows * VIRTUAL_ROW_HEIGHT;

  // Measure drawer scroll container height and scroll gently to the active page on open
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    const activeRow = Math.max(0, Math.floor((currentPage - 1) / 2));
    const desiredTop = Math.max(0, activeRow * VIRTUAL_ROW_HEIGHT - 80);
    el.scrollTop = desiredTop;

    const ro = new ResizeObserver((entries) => {
      const h = entries[0]?.contentRect.height ?? el.clientHeight;
      if (h > 0) setViewportH(h);
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      if (pauseTimerRef.current !== null) {
        window.clearTimeout(pauseTimerRef.current);
      }
      session?.setThumbnailsPaused(false);
    };
    // Run on drawer open / book pageCount change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageCount, session]);

  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    setScrollTop(el.scrollTop);

    // Pause background PDF thumbnail work while actively scrolling so 300-page drags stay 60fps
    session?.setThumbnailsPaused(true);
    if (pauseTimerRef.current !== null) {
      window.clearTimeout(pauseTimerRef.current);
    }
    pauseTimerRef.current = window.setTimeout(() => {
      pauseTimerRef.current = null;
      session?.setThumbnailsPaused(false);
    }, 110);
  }, [session]);

  const startRow = Math.max(0, Math.floor(scrollTop / VIRTUAL_ROW_HEIGHT) - 1);
  const endRow = Math.min(
    totalRows - 1,
    Math.ceil((scrollTop + viewportH) / VIRTUAL_ROW_HEIGHT) + 1
  );

  const visiblePages: number[] = [];
  for (let r = startRow; r <= endRow; r++) {
    const p1 = r * 2 + 1;
    const p2 = r * 2 + 2;
    if (p1 <= pageCount) visiblePages.push(p1);
    if (p2 <= pageCount) visiblePages.push(p2);
  }

  return (
    <div
      ref={scrollRef}
      className="reader-pages-scroll"
      onScroll={handleScroll}
    >
      <div
        className="reader-pages-virtual-track"
        style={{ height: `${totalHeight}px` }}
      >
        <nav
          className="reader-pages-grid reader-pages-virtual-window"
          aria-label="All book pages"
          style={{
            transform: `translateY(${startRow * VIRTUAL_ROW_HEIGHT}px)`,
          }}
        >
          {visiblePages.map((pageNum) => {
            const isActive =
              pageNum === currentPage ||
              pageNum === leftPage ||
              pageNum === rightPage;
            return (
              <PageThumbnailTile
                key={pageNum}
                session={session}
                pageNum={pageNum}
                isActive={isActive}
                hasChapter={tocPageSet.has(pageNum)}
                onSelect={onSelect}
              />
            );
          })}
        </nav>
      </div>
    </div>
  );
}

interface FlipbookReaderProps {
  book: BookRecord;
  theme: ShelfTheme;
  ownerName?: string;
  hasSeenAmbienceTip?: boolean;
  onAmbienceTipSeen?: () => void;
  initialLightingMode: LightingMode;
  initialPaperWarmth: number;
  initialRoomLight: number;
  onLightingModeChange?: (mode: LightingMode) => void;
  onPaperWarmthChange?: (warmth: number) => void;
  onRoomLightChange?: (light: number) => void;
  onClose: () => void;
  onBookUpdated: (book: BookRecord) => void;
}

function getLightingIcon(mode: LightingMode) {
  switch (mode) {
    case 'room':
      return <Lightbulb size={16} />;
    case 'candle':
      return <Flame size={16} />;
    case 'window':
      return <Sun size={16} />;
    case 'dark':
      return <Moon size={16} />;
    default:
      return <LampDesk size={16} />;
  }
}

export function FlipbookReader({
  book,
  theme,
  ownerName = '',
  hasSeenAmbienceTip = true,
  onAmbienceTipSeen,
  initialLightingMode,
  initialPaperWarmth,
  initialRoomLight,
  onLightingModeChange,
  onPaperWarmthChange,
  onRoomLightChange,
  onClose,
  onBookUpdated,
}: FlipbookReaderProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<FlipbookScene | null>(null);
  const sessionRef = useRef<PdfBookSession | null>(null);
  const idleTimerRef = useRef<number | null>(null);
  const ambienceTipTriggeredRef = useRef(false);

  const [pdfSession, setPdfSession] = useState<PdfBookSession | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showAmbienceTip, setShowAmbienceTip] = useState(false);

  const [readerState, setReaderState] = useState<FlipbookStateSnapshot>({
    currentPage: clamp(book.lastPage || 1, 1, book.pageCount),
    leftPage: null,
    rightPage: clamp(book.lastPage || 1, 1, book.pageCount),
    pageCount: book.pageCount,
    layoutMode:
      typeof window !== 'undefined' && window.innerWidth < 760
        ? 'single'
        : 'spread',
    readingDirection: book.readingDirection ?? 'ltr',
    zoom: 1,
    isFlipping: false,
  });

  // Focus Mode auto-hide chrome state (hides all controls after 1.5s of mouse inactivity)
  const [isChromeIdle, setIsChromeIdle] = useState(false);
  const [isTocOpen, setIsTocOpen] = useState(false);
  const [isPagesOpen, setIsPagesOpen] = useState(false);
  const [isAmbienceOpen, setIsAmbienceOpen] = useState(false);
  const [pageJumpInput, setPageJumpInput] = useState('');

  // Real-time 3D Environment, Lighting & Audio state
  const [lightingMode, setLightingMode] =
    useState<LightingMode>(initialLightingMode);
  const [paperWarmth, setPaperWarmth] = useState(initialPaperWarmth);
  const [roomLight, setRoomLight] = useState(initialRoomLight);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [natureEnabled, setNatureEnabled] = useState(false);
  const [natureVolume, setNatureVolume] = useState(0.45);

  // Inline TOC / Info Editor inside TOC drawer
  const [isEditingToc, setIsEditingToc] = useState(false);
  const [draftTitle, setDraftTitle] = useState(book.title);
  const [draftAuthor, setDraftAuthor] = useState(book.author);
  const [draftDirection, setDraftDirection] = useState<ReadingDirection>(
    book.readingDirection ?? 'ltr'
  );
  const [draftToc, setDraftToc] = useState<TocItem[]>(book.toc);
  const [isSavingMeta, setIsSavingMeta] = useState(false);

  const isRtl = readerState.readingDirection === 'rtl';

  const tocPageSet = useMemo(() => {
    const set = new Set<number>();
    for (const item of book.toc) {
      set.add(item.page);
    }
    return set;
  }, [book.toc]);

  const callbacksRef = useRef({
    onBookUpdated,
    onClose,
    onAmbienceTipSeen,
  });
  useEffect(() => {
    callbacksRef.current.onBookUpdated = onBookUpdated;
    callbacksRef.current.onClose = onClose;
    callbacksRef.current.onAmbienceTipSeen = onAmbienceTipSeen;
  }, [onBookUpdated, onClose, onAmbienceTipSeen]);

  const wakeChrome = useCallback(() => {
    setIsChromeIdle(false);
    if (idleTimerRef.current !== null) {
      window.clearTimeout(idleTimerRef.current);
    }
    idleTimerRef.current = window.setTimeout(() => {
      setIsChromeIdle(true);
    }, 1500);
  }, []);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    idleTimerRef.current = window.setTimeout(() => {
      setIsChromeIdle(true);
    }, 1500);
    return () => {
      document.body.style.overflow = prevOverflow;
      if (idleTimerRef.current !== null) {
        window.clearTimeout(idleTimerRef.current);
      }
    };
  }, []);

  // First-time user onboarding tip: triggers once when the first book finishes opening
  useEffect(() => {
    if (
      isLoading ||
      loadError ||
      hasSeenAmbienceTip ||
      ambienceTipTriggeredRef.current
    ) {
      return;
    }
    ambienceTipTriggeredRef.current = true;
    setShowAmbienceTip(true);
    callbacksRef.current.onAmbienceTipSeen?.();
  }, [isLoading, loadError, hasSeenAmbienceTip]);

  // Auto-hide the first-time Environment tip cleanly after 3 seconds
  useEffect(() => {
    if (!showAmbienceTip) return;
    const timer = window.setTimeout(() => {
      setShowAmbienceTip(false);
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [showAmbienceTip]);

  // Keep chrome visible while any drawer is open (and keep right FAB visible during the 3s onboarding tip)
  const chromeDimmed =
    isChromeIdle && !isTocOpen && !isPagesOpen && !isAmbienceOpen;

  // Initialize PDF Session + Three.js 3D Flipbook Scene
  useEffect(() => {
    let cancelled = false;

    async function mountReader() {
      try {
        const { getOrConsumePreloadedPdfBlob } = await import('../db/database');
        const blob =
          (await getOrConsumePreloadedPdfBlob(book.id)) ??
          (await googleDriveSync.ensureLocalPdfBlob(book));
        if (cancelled) return;
        if (!blob) {
          setLoadError('PDF file was not found in local browser storage.');
          setIsLoading(false);
          return;
        }

        const isMobile = isMobileGpuDevice();
        const session = new PdfBookSession({
          maxCacheEntries: isMobile ? 5 : 8,
          maxAnisotropy: isMobile ? 8 : 16,
          targetWidth: isMobile ? 1560 : 1640,
        });
        sessionRef.current = session;
        await session.load(blob);

        if (cancelled || !stageRef.current) {
          await session.dispose();
          return;
        }

        const scene = new FlipbookScene(
          stageRef.current,
          book,
          session,
          theme,
          clamp(book.lastPage || 1, 1, session.pageCount || book.pageCount),
          {
            onStateChange: (snapshot) => {
              if (!cancelled) setReaderState(snapshot);
            },
            onUserActivity: wakeChrome,
          },
          ownerName
        );

        scene.setLightingMode(initialLightingMode);
        ambientAudio.setEnvironmentMode(initialLightingMode);
        scene.applyReadingComfort(initialPaperWarmth, initialRoomLight);
        sceneRef.current = scene;
        setPdfSession(session);
        // Wait until the initial visible page(s) finish rendering so the curtain dissolves directly onto painted pages
        await scene.waitForInitialPages();
        if (!cancelled) {
          setIsLoading(false);
        }
      } catch (err) {
        console.error('Failed to open 3D flipbook reader:', err);
        if (!cancelled) {
          setLoadError('Could not open this PDF in the 3D reader.');
          setIsLoading(false);
        }
      }
    }

    void mountReader();

    return () => {
      cancelled = true;
      ambientAudio.stopAll();
      sceneRef.current?.dispose();
      sceneRef.current = null;
      setPdfSession(null);
      const oldSession = sessionRef.current;
      sessionRef.current = null;
      if (oldSession) {
        void oldSession.dispose();
      }
    };
    // Re-initialize only if switching to a different book
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book.id]);

  // Pause idle 3D ambience loop while the Pages drawer is open so thumbnail scrolling has zero GPU contention
  useEffect(() => {
    sceneRef.current?.setAnimationPaused(isPagesOpen);
  }, [isPagesOpen, isLoading]);

  // Persist reading progress (`lastPage`) to IndexedDB cleanly on page change
  useEffect(() => {
    if (isLoading || readerState.currentPage === book.lastPage) return;
    const timer = window.setTimeout(() => {
      void updateBookMeta(book.id, {
        lastPage: readerState.currentPage,
      }).then((updated) => {
        if (updated) callbacksRef.current.onBookUpdated(updated);
      });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [readerState.currentPage, book.id, book.lastPage, isLoading]);

  // Keyboard navigation (Arrow keys, Space, Escape) — automatically respects LTR & RTL reading direction!
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')
      ) {
        return;
      }

      if (e.key === 'Escape') {
        if (isTocOpen) {
          setIsTocOpen(false);
          return;
        }
        if (isPagesOpen) {
          setIsPagesOpen(false);
          return;
        }
        if (isAmbienceOpen) {
          setIsAmbienceOpen(false);
          return;
        }
        callbacksRef.current.onClose();
        return;
      }

      if (e.key === ' ') {
        e.preventDefault();
        wakeChrome();
        sceneRef.current?.turnNext();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        wakeChrome();
        if (isRtl) {
          sceneRef.current?.turnPrev();
        } else {
          sceneRef.current?.turnNext();
        }
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        wakeChrome();
        if (isRtl) {
          sceneRef.current?.turnNext();
        } else {
          sceneRef.current?.turnPrev();
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isTocOpen, isPagesOpen, isAmbienceOpen, wakeChrome, isRtl]);

  function handleSelectLightingMode(mode: LightingMode) {
    const preset = AMBIENCE_PRESETS.find((p) => p.id === mode);
    setLightingMode(mode);
    sceneRef.current?.setLightingMode(mode);
    ambientAudio.setEnvironmentMode(mode);
    onLightingModeChange?.(mode);

    if (preset) {
      setPaperWarmth(preset.recommendedWarmth);
      sceneRef.current?.applyReadingComfort(
        preset.recommendedWarmth,
        roomLight
      );
      onPaperWarmthChange?.(preset.recommendedWarmth);
      void savePreferences({
        lightingMode: mode,
        paperWarmth: preset.recommendedWarmth,
      });
    } else {
      void savePreferences({ lightingMode: mode });
    }
  }

  function handlePaperWarmthChange(nextWarmth: number) {
    setPaperWarmth(nextWarmth);
    sceneRef.current?.applyReadingComfort(nextWarmth, roomLight);
    onPaperWarmthChange?.(nextWarmth);
    void savePreferences({ paperWarmth: nextWarmth });
  }

  function handleRoomLightChange(nextLight: number) {
    setRoomLight(nextLight);
    sceneRef.current?.applyReadingComfort(paperWarmth, nextLight);
    onRoomLightChange?.(nextLight);
    void savePreferences({ roomLight: nextLight });
  }

  function handleToggleSound() {
    const next = !soundEnabled;
    setSoundEnabled(next);
    ambientAudio.setEnabled(next);
  }

  function handleToggleNatureSound() {
    const next = !natureEnabled;
    setNatureEnabled(next);
    ambientAudio.setEnvironmentMode(lightingMode);
    ambientAudio.setNatureVolume(natureVolume);
    ambientAudio.setNatureEnabled(next);
  }

  function handleNatureVolumeChange(nextVol: number) {
    setNatureVolume(nextVol);
    ambientAudio.setNatureVolume(nextVol);
  }

  function handleToggleLayout() {
    const next: ReaderLayoutMode =
      readerState.layoutMode === 'spread' ? 'single' : 'spread';
    sceneRef.current?.setLayoutMode(next);
  }

  function handleAddTocChapter() {
    setDraftToc((prev) => [
      ...prev,
      {
        id: generateId(),
        title: `Chapter ${prev.length + 1}`,
        page: readerState.currentPage,
        level: 0,
      },
    ]);
  }

  async function handleSaveTocEdits() {
    setIsSavingMeta(true);
    const cleanedToc = draftToc
      .map((item) => ({
        ...item,
        title: item.title.trim(),
        page: clamp(item.page, 1, readerState.pageCount),
      }))
      .filter((item) => item.title.length > 0);

    const updated = await updateBookMeta(book.id, {
      title: draftTitle.trim() || book.title,
      author: draftAuthor.trim(),
      readingDirection: draftDirection,
      toc: cleanedToc,
      tocSource: cleanedToc.length > 0 ? 'manual' : 'none',
    });

    sceneRef.current?.setReadingDirection(draftDirection);
    setIsSavingMeta(false);
    setIsEditingToc(false);
    if (updated) onBookUpdated(updated);
  }

  // Format crisp spread page label (always ascending e.g. "Pages 2–3 of 6" for both LTR and RTL)
  const pageLabel =
    readerState.layoutMode === 'spread' &&
    readerState.leftPage !== null &&
    readerState.rightPage !== null
      ? `Pages ${Math.min(readerState.leftPage, readerState.rightPage)}–${Math.max(readerState.leftPage, readerState.rightPage)} of ${readerState.pageCount}`
      : `Page ${readerState.currentPage} of ${readerState.pageCount}`;

  const canGoPrev =
    readerState.layoutMode === 'single'
      ? readerState.currentPage > 1
      : isRtl
        ? readerState.rightPage !== null
        : readerState.leftPage !== null;

  const canGoNext =
    readerState.layoutMode === 'single'
      ? readerState.currentPage < readerState.pageCount
      : isRtl
        ? readerState.leftPage !== null &&
          readerState.leftPage < readerState.pageCount
        : readerState.rightPage !== null &&
          readerState.rightPage < readerState.pageCount;

  return (
    <div
      id="flipbook-reader-overlay"
      className="reader-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={`Reading ${book.title}`}
      onPointerMove={wakeChrome}
    >
      {/* Full-Viewport 3D Flipbook Canvas Stage */}
      <div
        ref={stageRef}
        id="flipbook-3d-stage"
        className="reader-canvas-stage"
      />

      {!loadError && (
        <div
          className={`reader-status-center reader-curtain ${!isLoading ? 'is-ready' : ''}`}
          aria-hidden={!isLoading}
        >
          <BookOpen size={26} />
          <span>Opening &ldquo;{book.title}&rdquo;…</span>
        </div>
      )}

      {loadError && (
        <div className="reader-status-center">
          <div className="error-banner">{loadError}</div>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onClose}
          >
            Return to Bookshelf
          </button>
        </div>
      )}

      {/* Focus Mode Top Minimal Edge Chrome */}
      <header
        className={`reader-top-chrome ${chromeDimmed ? 'chrome-dimmed' : ''}`}
      >
        <div className="reader-pill-group">
          <button
            id="btn-reader-back"
            type="button"
            className="reader-mini-btn"
            title="Back to 3D Bookshelf (Esc)"
            onClick={onClose}
          >
            <ArrowLeft size={15} />
            <span className="reader-mini-label">Shelf</span>
          </button>

          <button
            id="btn-reader-toc"
            type="button"
            className={`reader-mini-btn ${isTocOpen ? 'active' : ''}`}
            title="Table of Contents"
            onClick={() => {
              setIsPagesOpen(false);
              setIsAmbienceOpen(false);
              setIsTocOpen((open) => !open);
            }}
          >
            <ListTree size={15} />
            <span className="reader-mini-label">Contents</span>
          </button>

          <button
            id="btn-reader-pages"
            type="button"
            className={`reader-mini-btn ${isPagesOpen ? 'active' : ''}`}
            title="Browse & Jump to Pages"
            onClick={() => {
              setIsTocOpen(false);
              setIsAmbienceOpen(false);
              setIsPagesOpen((open) => !open);
            }}
          >
            <LayoutGrid size={14} />
            <span className="reader-mini-label">Pages</span>
          </button>
        </div>

        <div className="reader-pill-group">
          <button
            id="btn-reader-layout"
            type="button"
            className="reader-mini-btn"
            title={
              readerState.layoutMode === 'spread'
                ? 'Switch to 1-page mobile view'
                : 'Switch to 2-page spread view'
            }
            onClick={handleToggleLayout}
          >
            {readerState.layoutMode === 'spread' ? (
              <RectangleVertical size={14} />
            ) : (
              <Columns2 size={14} />
            )}
            <span className="reader-mini-label">
              {readerState.layoutMode === 'spread' ? '1-Page' : '2-Page'}
            </span>
          </button>

          <div className="reader-zoom-group" role="group" aria-label="Zoom">
            <button
              id="btn-zoom-out"
              type="button"
              className="reader-mini-btn"
              title="Zoom out"
              aria-label="Zoom out"
              disabled={readerState.zoom <= 1.01}
              onClick={() => sceneRef.current?.setZoom(readerState.zoom - 0.25)}
            >
              <ZoomOut size={14} />
            </button>
            {readerState.zoom > 1.02 && (
              <button
                id="btn-zoom-reset"
                type="button"
                className="reader-mini-btn"
                title="Reset zoom"
                aria-label="Reset zoom"
                onClick={() => sceneRef.current?.resetZoom()}
              >
                <RotateCcw size={13} />
              </button>
            )}
            <button
              id="btn-zoom-in"
              type="button"
              className="reader-mini-btn"
              title="Zoom in"
              aria-label="Zoom in"
              disabled={readerState.zoom >= 2.15}
              onClick={() => sceneRef.current?.setZoom(readerState.zoom + 0.25)}
            >
              <ZoomIn size={14} />
            </button>
          </div>
        </div>
      </header>

      {/* First-time 3-second Reading Environment Onboarding Tip */}
      {showAmbienceTip && !isAmbienceOpen && (
        <div
          id="reader-ambience-tip"
          className="reader-ambience-tip"
          role="status"
          aria-live="polite"
        >
          <span className="reader-ambience-tip-title">
            Reading Environments
          </span>
          <span className="reader-ambience-tip-desc">
            Switch Window Daylight, Candlelight, Lamp &amp; nature sounds here
          </span>
        </div>
      )}

      {/* Right-Side Floating Ambience / Modes Icon */}
      <button
        id="btn-ambience-toggle"
        type="button"
        className={`reader-right-fab ${chromeDimmed && !showAmbienceTip ? 'chrome-dimmed' : ''} ${isAmbienceOpen ? 'active' : ''} ${showAmbienceTip ? 'tip-highlight' : ''}`}
        title="Reading Ambience & Environment Modes"
        aria-label="Open Reading Ambience Modes"
        onClick={() => {
          setShowAmbienceTip(false);
          setIsTocOpen(false);
          setIsPagesOpen(false);
          setIsAmbienceOpen((open) => !open);
        }}
      >
        {getLightingIcon(lightingMode)}
      </button>

      {/* Focus Mode Bottom Minimal Page Navigation & Scrubber */}
      <footer
        className={`reader-bottom-chrome ${chromeDimmed ? 'chrome-dimmed' : ''}`}
      >
        <button
          id={isRtl ? 'btn-flip-next' : 'btn-flip-prev'}
          type="button"
          className="reader-mini-btn"
          aria-label={isRtl ? 'Next page' : 'Previous page'}
          title={isRtl ? 'Next page' : 'Previous page'}
          disabled={(isRtl ? !canGoNext : !canGoPrev) || readerState.isFlipping}
          onClick={() =>
            isRtl
              ? sceneRef.current?.turnNext()
              : sceneRef.current?.turnPrev()
          }
        >
          <ChevronLeft size={16} />
        </button>

        <div className="reader-scrubber-wrap">
          <input
            id="reader-page-scrubber"
            type="range"
            dir={isRtl ? 'rtl' : 'ltr'}
            min={1}
            max={Math.max(1, readerState.pageCount)}
            value={readerState.currentPage}
            aria-label="Jump to page"
            className="reader-scrubber"
            onChange={(e) => {
              const target = parseInt(e.target.value, 10);
              if (!Number.isNaN(target)) {
                sceneRef.current?.goToPage(target, false);
              }
            }}
          />
          <span id="reader-page-indicator" className="reader-page-label">
            {pageLabel}
          </span>
        </div>

        <button
          id={isRtl ? 'btn-flip-prev' : 'btn-flip-next'}
          type="button"
          className="reader-mini-btn"
          aria-label={isRtl ? 'Previous page' : 'Next page'}
          title={isRtl ? 'Previous page' : 'Next page'}
          disabled={(isRtl ? !canGoPrev : !canGoNext) || readerState.isFlipping}
          onClick={() =>
            isRtl
              ? sceneRef.current?.turnPrev()
              : sceneRef.current?.turnNext()
          }
        >
          <ChevronRight size={16} />
        </button>
      </footer>

      {/* Left Slide-Out Table of Contents Drawer */}
      {isTocOpen && (
        <aside
          id="reader-toc-drawer"
          className="reader-drawer reader-drawer-left"
          aria-label="Table of Contents"
        >
          <div className="reader-drawer-header">
            <div className="reader-drawer-header-copy">
              <h2 id="reader-toc-book-title" className="reader-drawer-title">
                {book.title}
              </h2>
              <span className="brand-meta">
                Table of Contents · {book.toc.length}{' '}
                {book.toc.length === 1 ? 'chapter' : 'chapters'}
              </span>
            </div>
            <div style={{ display: 'flex', gap: '0.35rem' }}>
              {!isEditingToc ? (
                <button
                  id="btn-drawer-edit-toc"
                  type="button"
                  className="reader-mini-btn"
                  title="Edit title & Table of Contents"
                  onClick={() => {
                    setDraftTitle(book.title);
                    setDraftAuthor(book.author);
                    setDraftDirection(book.readingDirection ?? 'ltr');
                    setDraftToc(book.toc);
                    setIsEditingToc(true);
                  }}
                >
                  <Pencil size={13} />
                </button>
              ) : (
                <button
                  id="btn-drawer-save-toc"
                  type="button"
                  className="btn btn-primary"
                  style={{ padding: '0.3rem 0.65rem', fontSize: '0.76rem' }}
                  disabled={isSavingMeta}
                  onClick={() => void handleSaveTocEdits()}
                >
                  <Check size={13} />
                  <span>{isSavingMeta ? 'Saving…' : 'Save'}</span>
                </button>
              )}
              <button
                type="button"
                className="reader-mini-btn"
                aria-label="Close Table of Contents"
                onClick={() => {
                  setIsEditingToc(false);
                  setIsTocOpen(false);
                }}
              >
                <X size={15} />
              </button>
            </div>
          </div>

          <div className="reader-drawer-body">
            {isEditingToc ? (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.8rem',
                }}
              >
                <div className="field-group">
                  <label className="field-label" htmlFor="drawer-book-title">
                    Book Name
                  </label>
                  <input
                    id="drawer-book-title"
                    type="text"
                    className="text-input"
                    value={draftTitle}
                    onChange={(e) => setDraftTitle(e.target.value)}
                  />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="drawer-book-author">
                    Author
                  </label>
                  <input
                    id="drawer-book-author"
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

                <div className="toc-section-header">
                  <span className="field-label">Chapters</span>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ padding: '0.25rem 0.55rem', fontSize: '0.74rem' }}
                    onClick={handleAddTocChapter}
                  >
                    <Plus size={13} />
                    <span>Add p.{readerState.currentPage}</span>
                  </button>
                </div>

                <div className="toc-list" style={{ maxHeight: '340px' }}>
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
                        max={readerState.pageCount}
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
                                      : clamp(n, 1, readerState.pageCount),
                                  }
                                : t
                            )
                          );
                        }}
                      />
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        aria-label="Remove entry"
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
            ) : book.toc.length === 0 ? (
              <p className="empty-desc" style={{ fontSize: '0.84rem' }}>
                No Table of Contents entries yet. Tap the edit icon above to
                bookmark chapters as you read.
              </p>
            ) : (
              <nav className="reader-toc-nav" aria-label="Chapters">
                {book.toc.map((item) => {
                  const isActive =
                    item.page === readerState.currentPage ||
                    item.page === readerState.leftPage ||
                    item.page === readerState.rightPage;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`toc-nav-item ${isActive ? 'active' : ''}`}
                      style={{ paddingLeft: `${0.65 + item.level * 0.85}rem` }}
                      onClick={() => {
                        sceneRef.current?.goToPage(item.page, true);
                        if (window.innerWidth < 860) {
                          setIsTocOpen(false);
                        }
                      }}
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
                  );
                })}
              </nav>
            )}
          </div>
        </aside>
      )}

      {/* Left Slide-Out Pages Navigation Drawer */}
      {isPagesOpen && (
        <aside
          id="reader-pages-drawer"
          className="reader-drawer reader-drawer-left"
          aria-label="Pages Navigation"
        >
          <div className="reader-drawer-header">
            <div className="reader-drawer-header-copy">
              <h2 className="reader-drawer-title">Pages</h2>
              <span className="brand-meta">
                {readerState.pageCount}{' '}
                {readerState.pageCount === 1 ? 'page' : 'pages'} · {pageLabel}
              </span>
            </div>
            <button
              type="button"
              className="reader-mini-btn"
              aria-label="Close Pages panel"
              onClick={() => setIsPagesOpen(false)}
            >
              <X size={15} />
            </button>
          </div>

          <div className="reader-drawer-body reader-pages-body">
            <form
              className="reader-pages-jump"
              onSubmit={(e) => {
                e.preventDefault();
                const parsed = parsePageInput(pageJumpInput);
                if (!Number.isNaN(parsed)) {
                  const target = clamp(parsed, 1, readerState.pageCount);
                  sceneRef.current?.goToPage(target, true);
                  setPageJumpInput('');
                  if (window.innerWidth < 860) {
                    setIsPagesOpen(false);
                  }
                }
              }}
            >
              <input
                id="input-jump-page"
                type="text"
                inputMode="numeric"
                className="text-input"
                placeholder={`Go to page (1–${readerState.pageCount})`}
                aria-label="Go to page number"
                value={pageJumpInput}
                onChange={(e) => setPageJumpInput(e.target.value)}
              />
              <button
                id="btn-jump-page"
                type="submit"
                className="btn btn-primary"
                style={{ padding: '0.45rem 0.78rem', fontSize: '0.8rem' }}
              >
                Go
              </button>
            </form>

            <VirtualizedPagesGrid
              session={pdfSession}
              pageCount={readerState.pageCount}
              currentPage={readerState.currentPage}
              leftPage={readerState.leftPage}
              rightPage={readerState.rightPage}
              tocPageSet={tocPageSet}
              onSelect={(targetPage) => {
                sceneRef.current?.goToPage(targetPage, true);
                if (window.innerWidth < 860) {
                  setIsPagesOpen(false);
                }
              }}
            />
          </div>
        </aside>
      )}

      {/* Right-Side Slide-Out Environment & Lighting Modes Drawer */}
      {isAmbienceOpen && (
        <aside
          id="reader-ambience-drawer"
          className="reader-drawer reader-drawer-right"
          aria-label="Reading Ambience Controls"
        >
          <div className="reader-drawer-header">
            <div>
              <h2 className="reader-drawer-title">Environment Modes</h2>
              <span className="brand-meta">Real-time 3D lighting</span>
            </div>
            <button
              type="button"
              className="reader-mini-btn"
              aria-label="Close Ambience panel"
              onClick={() => setIsAmbienceOpen(false)}
            >
              <X size={15} />
            </button>
          </div>

          <div className="reader-drawer-body">
            <div
              className="ambience-mode-grid"
              role="radiogroup"
              aria-label="Lighting environment"
            >
              {AMBIENCE_PRESETS.map((preset) => {
                const active = lightingMode === preset.id;
                return (
                  <button
                    key={preset.id}
                    id={`btn-mode-${preset.id}`}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={`ambience-mode-card ${active ? 'active' : ''}`}
                    onClick={() => handleSelectLightingMode(preset.id)}
                  >
                    <span className="ambience-mode-icon">
                      {getLightingIcon(preset.id)}
                    </span>
                    <span className="ambience-mode-copy">
                      <strong>{preset.label}</strong>
                      <small>{preset.tagline}</small>
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="slider-paper-warmth">
                Paper Warmth ({Math.round(paperWarmth * 100)}%)
              </label>
              <input
                id="slider-paper-warmth"
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={paperWarmth}
                className="reader-scrubber"
                onChange={(e) =>
                  handlePaperWarmthChange(parseFloat(e.target.value))
                }
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="slider-room-light">
                Room Light ({Math.round(roomLight * 100)}%)
              </label>
              <input
                id="slider-room-light"
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={roomLight}
                className="reader-scrubber"
                onChange={(e) =>
                  handleRoomLightChange(parseFloat(e.target.value))
                }
              />
            </div>

            <button
              id="btn-toggle-flip-sound"
              type="button"
              className={`ambience-sound-toggle ${soundEnabled ? 'active' : ''}`}
              aria-pressed={soundEnabled}
              onClick={handleToggleSound}
            >
              {soundEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
              <span>
                Page-Flip Sound: <strong>{soundEnabled ? 'On' : 'Off'}</strong>
              </span>
            </button>

            <button
              id="btn-toggle-nature-sound"
              type="button"
              className={`ambience-sound-toggle ${natureEnabled ? 'active' : ''}`}
              aria-pressed={natureEnabled}
              onClick={handleToggleNatureSound}
            >
              <Trees size={15} />
              <span>
                Nature ({getSoundscapeProfile(lightingMode) === 'night'
                  ? 'Night'
                  : getSoundscapeProfile(lightingMode) === 'evening'
                    ? 'Dusk'
                    : 'Day'}
                ): <strong>{natureEnabled ? 'On' : 'Off'}</strong>
              </span>
            </button>

            <div className="nature-volume-box">
              <label className="field-label" htmlFor="slider-nature-volume">
                Nature Volume ({Math.round(natureVolume * 100)}%)
              </label>
              <input
                id="slider-nature-volume"
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={natureVolume}
                className="reader-scrubber"
                onChange={(e) =>
                  handleNatureVolumeChange(parseFloat(e.target.value))
                }
              />
            </div>
          </div>
        </aside>
      )}
    </div>
  );
}
