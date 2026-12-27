/**
 * Modern Editorial Book Cover Generator.
 * Produces crisp, bookstore-grade, highly readable 768x1080 covers across curated
 * contemporary design styles (supporting English, Bengali, and all Unicode scripts).
 */

interface ModernCoverTheme {
  name: string;
  bg: string;
  bg2: string;
  panel: string;
  accent: string;
  accentSoft: string;
  inkOnBg: string;
  inkOnPanel: string;
}

const MODERN_THEMES: ModernCoverTheme[] = [
  {
    name: 'Nordic Pine',
    bg: '#1c3b36',
    bg2: '#132a26',
    panel: '#f6f1e6',
    accent: '#d9a45b',
    accentSoft: 'rgba(217, 164, 91, 0.28)',
    inkOnBg: '#f8f3e8',
    inkOnPanel: '#162824',
  },
  {
    name: 'Terracotta Clay',
    bg: '#9e4730',
    bg2: '#7a3320',
    panel: '#faf4ea',
    accent: '#f0c47a',
    accentSoft: 'rgba(240, 196, 122, 0.28)',
    inkOnBg: '#fdf7ee',
    inkOnPanel: '#2b1812',
  },
  {
    name: 'Midnight Folio',
    bg: '#1b2845',
    bg2: '#111a2e',
    panel: '#f5f2eb',
    accent: '#e0b263',
    accentSoft: 'rgba(224, 178, 99, 0.26)',
    inkOnBg: '#f7f4ec',
    inkOnPanel: '#161f36',
  },
  {
    name: 'Sage Editorial',
    bg: '#4b6352',
    bg2: '#374b3d',
    panel: '#f7f4ec',
    accent: '#e2b872',
    accentSoft: 'rgba(226, 184, 114, 0.30)',
    inkOnBg: '#f8f5ed',
    inkOnPanel: '#1f2b22',
  },
  {
    name: 'Bordeaux Velvet',
    bg: '#5e2130',
    bg2: '#421520',
    panel: '#faf4ec',
    accent: '#dfb06d',
    accentSoft: 'rgba(223, 176, 109, 0.28)',
    inkOnBg: '#fcf6ee',
    inkOnPanel: '#2d1118',
  },
  {
    name: 'Cobalt Modern',
    bg: '#244b7a',
    bg2: '#183559',
    panel: '#f6f8fb',
    accent: '#f0b868',
    accentSoft: 'rgba(240, 184, 104, 0.28)',
    inkOnBg: '#f7f9fc',
    inkOnPanel: '#14263e',
  },
  {
    name: 'Warm Espresso',
    bg: '#3f2a1d',
    bg2: '#2a1b12',
    panel: '#f7f0e4',
    accent: '#d89f54',
    accentSoft: 'rgba(216, 159, 84, 0.28)',
    inkOnBg: '#faf3e6',
    inkOnPanel: '#25170e',
  },
  {
    name: 'Ochre Sun',
    bg: '#b57b2e',
    bg2: '#8d5d1e',
    panel: '#fcf8f0',
    accent: '#233447',
    accentSoft: 'rgba(35, 52, 71, 0.22)',
    inkOnBg: '#fffaf0',
    inkOnPanel: '#1e1914',
  },
];

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function wrapCoverLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const cleaned = text.trim() || 'Untitled Book';
  const words = cleaned.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width > maxWidth && current) {
      lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);

  // Add ellipsis if any words remain unplaced
  const usedWords = lines.join(' ').split(/\s+/).length;
  if (usedWords < words.length && lines.length > 0) {
    const lastIdx = lines.length - 1;
    let tail = lines[lastIdx];
    while (tail.length > 2 && ctx.measureText(`${tail}…`).width > maxWidth) {
      tail = tail.slice(0, -1).trim();
    }
    lines[lastIdx] = `${tail}…`;
  }

  return lines.slice(0, maxLines);
}

function drawSmartTitle(
  ctx: CanvasRenderingContext2D,
  title: string,
  x: number,
  centerY: number,
  maxWidth: number,
  color: string,
  align: CanvasTextAlign = 'center',
  maxLines = 4
): { bottomY: number } {
  const len = title.trim().length;
  let fontSize = len <= 14 ? 86 : len <= 26 ? 72 : len <= 44 ? 60 : 50;

  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;

  let lines: string[] = [];
  while (fontSize >= 38) {
    ctx.font = `700 ${fontSize}px "Cormorant Garamond", "Noto Serif Bengali", Georgia, serif`;
    lines = wrapCoverLines(ctx, title, maxWidth, maxLines);
    const widest = Math.max(...lines.map((l) => ctx.measureText(l).width), 0);
    if (widest <= maxWidth + 6) break;
    fontSize -= 4;
  }

  const lineHeight = Math.round(fontSize * 1.18);
  const totalHeight = lines.length * lineHeight;
  const startY = centerY - totalHeight / 2 + lineHeight / 2;

  lines.forEach((line, i) => {
    ctx.fillText(line, x, startY + i * lineHeight, maxWidth);
  });

  return { bottomY: startY + (lines.length - 1) * lineHeight + lineHeight * 0.55 };
}

function addSubtleBookFinish(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number
): void {
  // Subtle matte book-paper grain across cover so it looks printed rather than flat digital
  ctx.save();
  for (let i = 0; i < 1600; i++) {
    const x = (i * 9973) % w;
    const y = (i * 7919) % h;
    ctx.fillStyle =
      i % 2 === 0 ? 'rgba(255,255,255,0.032)' : 'rgba(0,0,0,0.032)';
    ctx.fillRect(x, y, 2, 2);
  }

  // Soft spine-edge shadow & top-light sheen
  const spineGrad = ctx.createLinearGradient(0, 0, 48, 0);
  spineGrad.addColorStop(0, 'rgba(0, 0, 0, 0.24)');
  spineGrad.addColorStop(0.45, 'rgba(255, 255, 255, 0.07)');
  spineGrad.addColorStop(0.7, 'rgba(0, 0, 0, 0.12)');
  spineGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = spineGrad;
  ctx.fillRect(0, 0, 48, h);

  const sheen = ctx.createLinearGradient(0, 0, w, h);
  sheen.addColorStop(0, 'rgba(255, 255, 255, 0.08)');
  sheen.addColorStop(0.45, 'rgba(255, 255, 255, 0)');
  sheen.addColorStop(1, 'rgba(0, 0, 0, 0.12)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

export async function generateModernCoverBlob(
  title: string,
  author: string,
  variantSeed?: number | string
): Promise<Blob | null> {
  const w = 768;
  const h = 1080;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const seed =
    typeof variantSeed === 'number'
      ? Math.abs(Math.floor(variantSeed))
      : hashSeed(`${title}|${author}|${variantSeed ?? 'modern'}`);
  const palette = MODERN_THEMES[seed % MODERN_THEMES.length];
  const layout = Math.floor(seed / MODERN_THEMES.length) % 6;

  const cleanTitle = title.trim() || 'Untitled Book';
  const cleanAuthor = author.trim();

  // Base vertical gradient
  const bgGrad = ctx.createLinearGradient(0, 0, w * 0.4, h);
  bgGrad.addColorStop(0, palette.bg);
  bgGrad.addColorStop(1, palette.bg2);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  if (layout === 0) {
    // Layout 0: Gallery Monograph Card (Penguin / Phaidon museum-edition crispness)
    ctx.fillStyle = palette.panel;
    ctx.fillRect(92, 118, w - 160, 560);

    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 3;
    ctx.strokeRect(108, 134, w - 192, 528);

    // Subtle geometric accent bar at top of card
    ctx.fillStyle = palette.bg;
    ctx.fillRect(w * 0.5 + 12 - 36, 178, 72, 5);

    const cx = w * 0.5 + 12;
    drawSmartTitle(ctx, cleanTitle, cx, 392, w - 250, palette.inkOnPanel, 'center', 4);

    // Lower minimalist architectural emblem
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, 845, 58, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = palette.accentSoft;
    ctx.beginPath();
    ctx.arc(cx, 845, 42, 0, Math.PI * 2);
    ctx.fill();

    if (cleanAuthor) {
      ctx.fillStyle = palette.inkOnBg;
      ctx.font = '600 30px "Inter", "Noto Sans Bengali", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(cleanAuthor, cx, 976, w - 180);
    }
  } else if (layout === 1) {
    // Layout 1: Contemporary Architectural Archway
    const cx = w * 0.5 + 14;
    ctx.fillStyle = palette.panel;
    ctx.beginPath();
    ctx.arc(cx, 390, 270, Math.PI, 0, false);
    ctx.lineTo(cx + 270, 920);
    ctx.lineTo(cx - 270, 920);
    ctx.closePath();
    ctx.fill();

    // Inner fine arch line
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, 390, 246, Math.PI, 0, false);
    ctx.lineTo(cx + 246, 896);
    ctx.lineTo(cx - 246, 896);
    ctx.closePath();
    ctx.stroke();

    // Small warm sun medallion at apex
    ctx.fillStyle = palette.accent;
    ctx.beginPath();
    ctx.arc(cx, 248, 22, 0, Math.PI * 2);
    ctx.fill();

    const { bottomY } = drawSmartTitle(
      ctx,
      cleanTitle,
      cx,
      510,
      430,
      palette.inkOnPanel,
      'center',
      4
    );

    ctx.fillStyle = palette.accent;
    ctx.fillRect(cx - 48, Math.min(bottomY + 34, 750), 96, 3);

    if (cleanAuthor) {
      ctx.fillStyle = palette.inkOnPanel;
      ctx.globalAlpha = 0.82;
      ctx.font = '600 28px "Inter", "Noto Sans Bengali", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(cleanAuthor, cx, 835, 420);
      ctx.globalAlpha = 1;
    }
  } else if (layout === 2) {
    // Layout 2: Modern Editorial Split Horizon (Light upper typography + rich lower art field)
    ctx.fillStyle = palette.panel;
    ctx.fillRect(0, 0, w, 635);

    // Bold left accent stripe along spine
    ctx.fillStyle = palette.accent;
    ctx.fillRect(68, 92, 10, 448);

    drawSmartTitle(
      ctx,
      cleanTitle,
      114,
      320,
      w - 175,
      palette.inkOnPanel,
      'left',
      4
    );

    // Lower modern geometric horizon
    ctx.fillStyle = palette.accentSoft;
    ctx.beginPath();
    ctx.arc(w * 0.72, 635, 220, 0, Math.PI, false);
    ctx.fill();

    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(w * 0.72, 635, 165, 0, Math.PI, false);
    ctx.stroke();

    ctx.fillStyle = palette.accent;
    ctx.fillRect(0, 632, w, 6);

    if (cleanAuthor) {
      ctx.fillStyle = palette.inkOnBg;
      ctx.font = '600 32px "Inter", "Noto Sans Bengali", sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(cleanAuthor, 114, 945, w - 180);
    }
  } else if (layout === 3) {
    // Layout 3: Swiss Minimalist Accent Band
    const cx = w * 0.5 + 12;

    // Soft layered editorial circles in background
    ctx.fillStyle = palette.accentSoft;
    ctx.beginPath();
    ctx.arc(w - 110, 210, 190, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(170, h - 180, 150, 0, Math.PI * 2);
    ctx.fill();

    // Crisp horizontal ribbon band across upper-center
    ctx.fillStyle = palette.panel;
    ctx.fillRect(58, 250, w - 58, 430);
    ctx.fillStyle = palette.accent;
    ctx.fillRect(58, 250, 18, 430);

    drawSmartTitle(ctx, cleanTitle, cx + 10, 462, w - 190, palette.inkOnPanel, 'center', 4);

    if (cleanAuthor) {
      ctx.fillStyle = palette.inkOnBg;
      ctx.font = '600 31px "Inter", "Noto Sans Bengali", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(cleanAuthor, cx, 920, w - 180);
    }
  } else if (layout === 4) {
    // Layout 4: Modern Concentric Rings & High-Contrast Literary Typography
    const cx = w * 0.5 + 12;

    ctx.strokeStyle = palette.accentSoft;
    ctx.lineWidth = 2.5;
    for (let r = 130; r <= 340; r += 70) {
      ctx.beginPath();
      ctx.arc(cx, 725, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Top thin editorial frame rule
    ctx.fillStyle = palette.accent;
    ctx.fillRect(108, 116, w - 190, 4);

    drawSmartTitle(ctx, cleanTitle, cx, 355, w - 185, palette.inkOnBg, 'center', 4);

    ctx.fillStyle = palette.accent;
    ctx.beginPath();
    ctx.arc(cx, 725, 34, 0, Math.PI * 2);
    ctx.fill();

    if (cleanAuthor) {
      ctx.fillStyle = palette.inkOnBg;
      ctx.globalAlpha = 0.92;
      ctx.font = '600 30px "Inter", "Noto Sans Bengali", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(cleanAuthor, cx, 955, w - 180);
      ctx.globalAlpha = 1;
    }
  } else {
    // Layout 5: Clean Warm Editorial Paperback (Light luminous canvas + bold color block)
    ctx.fillStyle = palette.panel;
    ctx.fillRect(0, 0, w, h);

    // Rich top graphic header block
    ctx.fillStyle = palette.bg;
    ctx.fillRect(0, 0, w, 250);
    ctx.fillStyle = palette.accent;
    ctx.fillRect(0, 246, w, 12);

    // Minimalist geometric motif in top block
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(w - 135, 125, 62, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = palette.accentSoft;
    ctx.beginPath();
    ctx.arc(w - 195, 125, 42, 0, Math.PI * 2);
    ctx.fill();

    const cx = w * 0.5 + 14;
    drawSmartTitle(ctx, cleanTitle, cx, 555, w - 190, palette.inkOnPanel, 'center', 4);

    ctx.fillStyle = palette.bg;
    ctx.fillRect(cx - 56, 825, 112, 4);

    if (cleanAuthor) {
      ctx.fillStyle = palette.inkOnPanel;
      ctx.globalAlpha = 0.85;
      ctx.font = '600 30px "Inter", "Noto Sans Bengali", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(cleanAuthor, cx, 915, w - 180);
      ctx.globalAlpha = 1;
    }
  }

  addSubtleBookFinish(ctx, w, h);

  const tryEncode = (type: string, quality: number) =>
    new Promise<Blob | null>((resolve) => {
      canvas.toBlob((blob) => resolve(blob), type, quality);
    });

  const webp = await tryEncode('image/webp', 0.88);
  const result = webp && webp.size > 0 ? webp : await tryEncode('image/jpeg', 0.9);
  canvas.width = 0;
  canvas.height = 0;
  return result;
}
