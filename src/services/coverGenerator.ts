/**
 * International Publishing-Standard Book Cover Generator.
 * Produces lightweight (~20-35 KB WebP), unique, bookstore-grade 720x1020 covers
 * across 10 classic & contemporary international design archetypes with dynamic
 * procedural color variation per seed (supporting English, Bengali & all Unicode scripts).
 */

interface BasePalette {
  h: number; // Primary hue (0-360)
  s: number; // Primary saturation (0-100)
  l: number; // Primary lightness (0-100)
  accentH: number;
  accentS: number;
  accentL: number;
  lightPaper: string;
  darkInk: string;
}

const INTERNATIONAL_PALETTES: BasePalette[] = [
  // Penguin Orange & Charcoal
  { h: 20, s: 76, l: 46, accentH: 40, accentS: 38, accentL: 92, lightPaper: '#faf5eb', darkInk: '#1c1815' },
  // Nordic Pine & Antique Gold
  { h: 168, s: 40, l: 20, accentH: 36, accentS: 64, accentL: 62, lightPaper: '#f6f1e6', darkInk: '#142622' },
  // Midnight Oxford Navy & Warm Brass
  { h: 222, s: 46, l: 20, accentH: 38, accentS: 68, accentL: 64, lightPaper: '#f5f3ec', darkInk: '#151d33' },
  // Bordeaux Wine & Champagne
  { h: 345, s: 48, l: 26, accentH: 39, accentS: 62, accentL: 68, lightPaper: '#faf4ec', darkInk: '#2a1017' },
  // Fitzcarraldo Klein Cobalt & Cream
  { h: 215, s: 68, l: 38, accentH: 44, accentS: 78, accentL: 68, lightPaper: '#f7f8fb', darkInk: '#11223d' },
  // Tuscan Terracotta & Sand
  { h: 14, s: 54, l: 41, accentH: 38, accentS: 74, accentL: 72, lightPaper: '#faf3e8', darkInk: '#2c1711' },
  // Sage Botanical & Ochre
  { h: 142, s: 20, l: 34, accentH: 38, accentS: 62, accentL: 66, lightPaper: '#f7f4eb', darkInk: '#1e2b21' },
  // Prussian Teal & Coral
  { h: 194, s: 54, l: 26, accentH: 14, accentS: 74, accentL: 62, lightPaper: '#f4f7f8', darkInk: '#11242b' },
  // Royal Plum & Rose Gold
  { h: 288, s: 34, l: 24, accentH: 24, accentS: 62, accentL: 70, lightPaper: '#faf5f7', darkInk: '#241428' },
  // Espresso Leather & Amber
  { h: 24, s: 38, l: 20, accentH: 36, accentS: 68, accentL: 60, lightPaper: '#f7efe3', darkInk: '#24170e' },
  // Bauhaus Mustard Ochre & Slate
  { h: 36, s: 62, l: 44, accentH: 212, accentS: 36, accentL: 22, lightPaper: '#fcf8ef', darkInk: '#1c1a16' },
  // Forest Emerald & Soft Ivory
  { h: 152, s: 46, l: 22, accentH: 42, accentS: 56, accentL: 74, lightPaper: '#f5f4ec', darkInk: '#12261c' },
  // Dusty Slate Indigo & Copper
  { h: 234, s: 26, l: 30, accentH: 22, accentS: 64, accentL: 60, lightPaper: '#f5f5f9', darkInk: '#1b1d2b' },
  // Crimson Editorial & Ivory
  { h: 356, s: 62, l: 38, accentH: 42, accentS: 55, accentL: 80, lightPaper: '#fbf6f0', darkInk: '#291214' },
  // Olive Monograph & Burnt Sienna
  { h: 76, s: 24, l: 30, accentH: 18, accentS: 66, accentL: 58, lightPaper: '#f7f6ee', darkInk: '#212416' },
  // Charcoal Modernist & Vermilion
  { h: 218, s: 14, l: 18, accentH: 8, accentS: 78, accentL: 56, lightPaper: '#f6f5f2', darkInk: '#17191d' },
];

interface ResolvedPalette {
  bg: string;
  bg2: string;
  bgSoft: string;
  panel: string;
  accent: string;
  accentSoft: string;
  inkOnBg: string;
  inkOnPanel: string;
}

function hsl(h: number, s: number, l: number, alpha = 1): string {
  const hh = ((h % 360) + 360) % 360;
  const ss = Math.max(8, Math.min(92, Math.round(s)));
  const ll = Math.max(10, Math.min(92, Math.round(l)));
  return alpha < 1
    ? `hsla(${Math.round(hh)}, ${ss}%, ${ll}%, ${alpha})`
    : `hsl(${Math.round(hh)}, ${ss}%, ${ll}%)`;
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function makeRng(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Resolves a unique harmonized international color palette from any seed,
 * subtly drifting hue/saturation/lightness so no two covers look identical.
 */
function resolveUniquePalette(seed: number, rng: () => number): ResolvedPalette {
  const base =
    INTERNATIONAL_PALETTES[Math.abs(seed) % INTERNATIONAL_PALETTES.length];
  const hueShift = (rng() - 0.5) * 18;
  const satShift = (rng() - 0.5) * 10;
  const lightShift = (rng() - 0.5) * 7;

  const h = base.h + hueShift;
  const s = base.s + satShift;
  const l = base.l + lightShift;
  const ah = base.accentH + hueShift * 0.6;

  return {
    bg: hsl(h, s, l),
    bg2: hsl(h + 4, s + 4, Math.max(10, l - 9)),
    bgSoft: hsl(h, Math.max(10, s - 12), Math.min(86, l + 14), 0.24),
    panel: base.lightPaper,
    accent: hsl(ah, base.accentS, base.accentL),
    accentSoft: hsl(ah, base.accentS, base.accentL, 0.26),
    inkOnBg: '#f9f5ec',
    inkOnPanel: base.darkInk,
  };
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
    if (ctx.measureText(candidate).width <= maxWidth || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
      if (lines.length >= maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines;
}

function drawFittedTitle(
  ctx: CanvasRenderingContext2D,
  title: string,
  x: number,
  y: number,
  maxWidth: number,
  align: CanvasTextAlign,
  color: string,
  opts?: {
    maxFont?: number;
    minFont?: number;
    maxLines?: number;
    weight?: number;
    family?: 'serif' | 'sans';
  }
): number {
  const maxFont = opts?.maxFont ?? 64;
  const minFont = opts?.minFont ?? 32;
  const maxLines = opts?.maxLines ?? 4;
  const weight = opts?.weight ?? 700;
  const fontFamily =
    opts?.family === 'sans'
      ? '"Inter", "Noto Sans Bengali", system-ui, sans-serif'
      : '"Cormorant Garamond", "Noto Serif Bengali", Georgia, serif';

  let fontSize = maxFont;
  let lines: string[] = [];

  while (fontSize >= minFont) {
    ctx.font = `${weight} ${fontSize}px ${fontFamily}`;
    lines = wrapCoverLines(ctx, title, maxWidth, maxLines);
    const widest = Math.max(...lines.map((l) => ctx.measureText(l).width), 0);
    if (widest <= maxWidth + 6 && lines.length <= maxLines) break;
    fontSize -= 4;
  }

  const lineH = Math.round(fontSize * 1.18);
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'top';
  lines.forEach((line, idx) => {
    ctx.fillText(line, x, y + idx * lineH, maxWidth);
  });

  return y + lines.length * lineH;
}

function addMatteBookClothFinish(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  rng: () => number
): void {
  // Subtle matte paper-cloth grain (lightweight procedural dots, zero bloat)
  for (let i = 0; i < 1900; i++) {
    const x = rng() * w;
    const y = rng() * h;
    ctx.fillStyle =
      i % 2 === 0
        ? 'rgba(255, 255, 255, 0.032)'
        : 'rgba(0, 0, 0, 0.035)';
    ctx.fillRect(x, y, 2, 2);
  }

  // Authentic bookbinder's left hinge groove & subtle top-left directional depth
  const hinge = ctx.createLinearGradient(0, 0, 44, 0);
  hinge.addColorStop(0, 'rgba(0, 0, 0, 0.28)');
  hinge.addColorStop(0.28, 'rgba(255, 255, 255, 0.08)');
  hinge.addColorStop(0.42, 'rgba(0, 0, 0, 0.16)');
  hinge.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = hinge;
  ctx.fillRect(0, 0, 44, h);
}

/**
 * Generates a unique, international publishing-standard book cover Blob (720x1020 WebP).
 * Varying `seedOffset` guarantees a distinct layout archetype + color palette every time.
 */
export async function generateModernCoverBlob(
  title: string,
  author: string,
  seedOffset = 0
): Promise<Blob | null> {
  const w = 720;
  const h = 1020;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return null;

  const cleanTitle = title.trim() || 'Untitled Book';
  const cleanAuthor = author.trim();

  // Combine title hash + explicit seedOffset so every book and every shuffle is uniquely varied
  const baseSeed = hashSeed(`${cleanTitle}|${cleanAuthor}`) ^ Math.imul(seedOffset + 1, 2654435761);
  const rng = makeRng(baseSeed);

  // Pick palette & archetype independently so clicking "New Design" always changes BOTH color & layout
  const paletteIdx =
    Math.abs((baseSeed >>> 4) + seedOffset * 5) % INTERNATIONAL_PALETTES.length;
  const palette = resolveUniquePalette(paletteIdx, rng);
  const layout = Math.abs((baseSeed & 0xff) + seedOffset * 3) % 10;

  // Base matte editorial gradient
  const bgGrad = ctx.createLinearGradient(0, 0, w, h);
  bgGrad.addColorStop(0, palette.bg);
  bgGrad.addColorStop(1, palette.bg2);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  if (layout === 0) {
    // 1. Iconic Penguin Tri-Band Classic
    ctx.fillStyle = palette.panel;
    ctx.fillRect(0, 268, w, 430);

    // Thin double publisher rules bordering center white band
    ctx.fillStyle = palette.bg2;
    ctx.fillRect(62, 286, w - 124, 3);
    ctx.fillRect(62, 678, w - 124, 3);

    // Top small edition badge
    ctx.fillStyle = palette.inkOnBg;
    ctx.globalAlpha = 0.85;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '600 18px "Inter", sans-serif';
    ctx.fillText('F O L I O R A   C L A S S I C S', w / 2, 140);
    ctx.globalAlpha = 1;

    const endY = drawFittedTitle(
      ctx,
      cleanTitle,
      w / 2,
      344,
      w - 150,
      'center',
      palette.inkOnPanel,
      { maxFont: 62, minFont: 34, maxLines: 4 }
    );

    if (cleanAuthor) {
      ctx.fillStyle = palette.bg;
      ctx.font = '600 26px "Inter", "Noto Sans Bengali", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(cleanAuthor, w / 2, Math.min(endY + 34, 624), w - 150);
    }

    // Bottom minimalist emblem oval
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(w / 2, 860, 44, 28, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = palette.accent;
    ctx.beginPath();
    ctx.arc(w / 2, 860, 7, 0, Math.PI * 2);
    ctx.fill();
  } else if (layout === 1) {
    // 2. Swiss International Typographic Grid (Asymmetric Clean Modernism)
    ctx.fillStyle = palette.panel;
    ctx.fillRect(0, 0, w, h);

    // Bold top architectural color block + vertical accent bar
    ctx.fillStyle = palette.bg;
    ctx.fillRect(0, 0, w, 410);
    ctx.fillStyle = palette.accent;
    ctx.fillRect(68, 396, 150, 14);

    // Subtle geometric circles inside top block
    ctx.fillStyle = palette.bgSoft;
    ctx.beginPath();
    ctx.arc(w - 120, 200, 145, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = palette.accentSoft;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(w - 120, 200, 96, 0, Math.PI * 2);
    ctx.stroke();

    // Crisp left-aligned title in lower clean grid
    const endY = drawFittedTitle(
      ctx,
      cleanTitle,
      70,
      462,
      w - 134,
      'left',
      palette.inkOnPanel,
      { maxFont: 62, minFont: 34, maxLines: 4, family: 'sans', weight: 700 }
    );

    ctx.fillStyle = palette.bg;
    ctx.fillRect(70, Math.min(endY + 30, 818), w - 140, 2);

    if (cleanAuthor) {
      ctx.fillStyle = palette.inkOnPanel;
      ctx.globalAlpha = 0.78;
      ctx.font = '500 26px "Inter", "Noto Sans Bengali", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(cleanAuthor, 70, Math.min(endY + 56, 854), w - 140);
      ctx.globalAlpha = 1;
    }

    ctx.fillStyle = palette.inkOnBg;
    ctx.globalAlpha = 0.76;
    ctx.font = '600 17px "Inter", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('INTERNATIONAL EDITION', 70, 74);
    ctx.globalAlpha = 1;
  } else if (layout === 2) {
    // 3. Bauhaus Geometric Composition
    ctx.fillStyle = palette.panel;
    ctx.fillRect(0, 0, w, h);

    // Overlapping bold modernist shapes in lower half
    ctx.save();
    ctx.beginPath();
    ctx.rect(58, 490, w - 116, 468);
    ctx.clip();

    ctx.fillStyle = palette.bg;
    ctx.fillRect(58, 490, w - 116, 468);

    ctx.fillStyle = palette.accent;
    ctx.beginPath();
    ctx.arc(58, 958, 320, -Math.PI / 2, 0);
    ctx.lineTo(58, 958);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = palette.bg2;
    ctx.beginPath();
    ctx.arc(w - 58, 490, 250, Math.PI / 2, Math.PI);
    ctx.lineTo(w - 58, 490);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = palette.panel;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(w * 0.54, 730, 118, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    const endY = drawFittedTitle(
      ctx,
      cleanTitle,
      62,
      110,
      w - 124,
      'left',
      palette.inkOnPanel,
      { maxFont: 64, minFont: 34, maxLines: 4, family: 'sans', weight: 700 }
    );

    if (cleanAuthor) {
      ctx.fillStyle = palette.bg;
      ctx.font = '600 25px "Inter", "Noto Sans Bengali", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(cleanAuthor, 62, Math.min(endY + 26, 424), w - 124);
    }
  } else if (layout === 3) {
    // 4. Faber Literary Archway
    const archX = 82;
    const archY = 82;
    const archW = w - 164;
    const archH = h - 164;

    ctx.fillStyle = palette.panel;
    ctx.beginPath();
    ctx.moveTo(archX, archY + archH);
    ctx.lineTo(archX, archY + archW / 2);
    ctx.arc(w / 2, archY + archW / 2, archW / 2, Math.PI, 0, false);
    ctx.lineTo(archX + archW, archY + archH);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(archX + 18, archY + archH - 18);
    ctx.lineTo(archX + 18, archY + archW / 2);
    ctx.arc(w / 2, archY + archW / 2, archW / 2 - 18, Math.PI, 0, false);
    ctx.lineTo(archX + archW - 18, archY + archH - 18);
    ctx.closePath();
    ctx.stroke();

    // Minimalist radiant orb at arch crown
    ctx.fillStyle = palette.accent;
    ctx.beginPath();
    ctx.arc(w / 2, 236, 22, 0, Math.PI * 2);
    ctx.fill();

    const endY = drawFittedTitle(
      ctx,
      cleanTitle,
      w / 2,
      340,
      archW - 84,
      'center',
      palette.inkOnPanel,
      { maxFont: 60, minFont: 34, maxLines: 4 }
    );

    ctx.fillStyle = palette.accent;
    ctx.fillRect(w / 2 - 42, Math.min(endY + 34, 725), 84, 3);

    if (cleanAuthor) {
      ctx.fillStyle = palette.inkOnPanel;
      ctx.globalAlpha = 0.82;
      ctx.font = '500 26px "Inter", "Noto Sans Bengali", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(cleanAuthor, w / 2, Math.min(endY + 62, 768), archW - 84);
      ctx.globalAlpha = 1;
    }
  } else if (layout === 4) {
    // 5. Phaidon Gallery Monograph
    ctx.fillStyle = palette.panel;
    ctx.fillRect(58, 58, w - 116, h - 116);

    // Recessed artwork color plate in lower-middle
    ctx.fillStyle = palette.bg;
    ctx.fillRect(108, 430, w - 216, 440);

    // Subtle minimalist golden horizon line & arc inside art plate
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(w / 2, 650, 128, Math.PI * 0.12, Math.PI * 0.88);
    ctx.stroke();
    ctx.fillStyle = palette.accent;
    ctx.beginPath();
    ctx.arc(w / 2, 610, 34, 0, Math.PI * 2);
    ctx.fill();

    const endY = drawFittedTitle(
      ctx,
      cleanTitle,
      w / 2,
      128,
      w - 200,
      'center',
      palette.inkOnPanel,
      { maxFont: 58, minFont: 32, maxLines: 3 }
    );

    if (cleanAuthor) {
      ctx.fillStyle = palette.bg;
      ctx.font = '600 24px "Inter", "Noto Sans Bengali", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(cleanAuthor, w / 2, Math.min(endY + 28, 376), w - 200);
    }

    ctx.fillStyle = palette.inkOnPanel;
    ctx.globalAlpha = 0.55;
    ctx.font = '600 15px "Inter", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('M O N O G R A P H   S E R I E S', w / 2, 916);
    ctx.globalAlpha = 1;
  } else if (layout === 5) {
    // 6. Knopf Cloth Spine-Ribbon Edition
    // Contrasting vertical linen band on left
    ctx.fillStyle = palette.accent;
    ctx.fillRect(0, 0, 128, h);
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    ctx.fillRect(128, 0, 10, h);

    // Delicate double hairline rule in main cloth field
    ctx.strokeStyle = palette.accentSoft;
    ctx.lineWidth = 2;
    ctx.strokeRect(168, 72, w - 224, h - 144);

    const cx = 168 + (w - 224) / 2;
    const endY = drawFittedTitle(
      ctx,
      cleanTitle,
      cx,
      250,
      w - 280,
      'center',
      palette.inkOnBg,
      { maxFont: 60, minFont: 32, maxLines: 4 }
    );

    ctx.fillStyle = palette.accent;
    ctx.fillRect(cx - 48, Math.min(endY + 34, 675), 96, 3);

    if (cleanAuthor) {
      ctx.fillStyle = palette.accent;
      ctx.font = '500 26px "Inter", "Noto Sans Bengali", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(cleanAuthor, cx, Math.min(endY + 62, 718), w - 280);
    }

    // Small publisher diamond on ribbon
    ctx.fillStyle = palette.bg;
    ctx.save();
    ctx.translate(64, h - 110);
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-14, -14, 28, 28);
    ctx.restore();
  } else if (layout === 6) {
    // 7. Horizon Duotone Abstract Waves
    ctx.fillStyle = palette.panel;
    ctx.fillRect(0, 0, w, 520);

    // Sunlit orb rising above abstract landscape waves
    ctx.fillStyle = palette.accent;
    ctx.beginPath();
    ctx.arc(w * 0.72, 495, 76, 0, Math.PI * 2);
    ctx.fill();

    // Layered modern wave silhouettes
    ctx.fillStyle = palette.bgSoft;
    ctx.beginPath();
    ctx.moveTo(0, 520);
    ctx.bezierCurveTo(w * 0.28, 435, w * 0.68, 575, w, 470);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = palette.bg;
    ctx.beginPath();
    ctx.moveTo(0, 575);
    ctx.bezierCurveTo(w * 0.35, 500, w * 0.65, 650, w, 540);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = palette.bg2;
    ctx.beginPath();
    ctx.moveTo(0, 710);
    ctx.bezierCurveTo(w * 0.4, 650, w * 0.72, 760, w, 680);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    const endY = drawFittedTitle(
      ctx,
      cleanTitle,
      68,
      104,
      w - 136,
      'left',
      palette.inkOnPanel,
      { maxFont: 62, minFont: 34, maxLines: 4 }
    );

    if (cleanAuthor) {
      ctx.fillStyle = palette.inkOnBg;
      ctx.font = '500 28px "Inter", "Noto Sans Bengali", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(cleanAuthor, 68, Math.max(855, Math.min(endY + 460, 880)), w - 136);
    }
  } else if (layout === 7) {
    // 8. Art-Deco Collector's Edition
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 3;
    ctx.strokeRect(54, 54, w - 108, h - 108);

    ctx.strokeStyle = palette.accentSoft;
    ctx.lineWidth = 2;
    ctx.strokeRect(72, 72, w - 144, h - 144);

    // Stepped Art-Deco corner fan lines
    const corners: Array<[number, number, number, number]> = [
      [54, 54, 1, 1],
      [w - 54, 54, -1, 1],
      [54, h - 54, 1, -1],
      [w - 54, h - 54, -1, -1],
    ];
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 2.5;
    for (const [cx, cy, sx, sy] of corners) {
      ctx.strokeRect(
        cx + (sx > 0 ? 0 : -46),
        cy + (sy > 0 ? 0 : -46),
        46,
        46
      );
      ctx.strokeRect(
        cx + (sx > 0 ? 12 : -34),
        cy + (sy > 0 ? 12 : -34),
        22,
        22
      );
    }

    // Center diamond sunburst behind title
    ctx.strokeStyle = palette.accentSoft;
    ctx.lineWidth = 2;
    for (let r = 80; r <= 230; r += 50) {
      ctx.beginPath();
      ctx.moveTo(w / 2, h * 0.48 - r);
      ctx.lineTo(w / 2 + r * 0.82, h * 0.48);
      ctx.lineTo(w / 2, h * 0.48 + r);
      ctx.lineTo(w / 2 - r * 0.82, h * 0.48);
      ctx.closePath();
      ctx.stroke();
    }

    const endY = drawFittedTitle(
      ctx,
      cleanTitle,
      w / 2,
      275,
      w - 200,
      'center',
      palette.inkOnBg,
      { maxFont: 62, minFont: 34, maxLines: 4 }
    );

    if (cleanAuthor) {
      ctx.fillStyle = palette.accent;
      ctx.font = '500 28px "Inter", "Noto Sans Bengali", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(cleanAuthor, w / 2, Math.min(endY + 58, 820), w - 200);
    }
  } else if (layout === 8) {
    // 9. NYRB Editorial Plaque & Upper Art Plate
    ctx.fillStyle = palette.panel;
    ctx.fillRect(0, 0, w, h);

    // Bold color upper art canvas with diagonal modernist planes
    ctx.save();
    ctx.beginPath();
    ctx.rect(56, 56, w - 112, 480);
    ctx.clip();
    ctx.fillStyle = palette.bg;
    ctx.fillRect(56, 56, w - 112, 480);

    ctx.fillStyle = palette.bg2;
    ctx.beginPath();
    ctx.moveTo(56, 536);
    ctx.lineTo(w - 56, 170);
    ctx.lineTo(w - 56, 536);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = palette.accent;
    ctx.beginPath();
    ctx.arc(w * 0.36, 265, 92, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const endY = drawFittedTitle(
      ctx,
      cleanTitle,
      w / 2,
      592,
      w - 140,
      'center',
      palette.inkOnPanel,
      { maxFont: 60, minFont: 34, maxLines: 4 }
    );

    if (cleanAuthor) {
      ctx.fillStyle = palette.bg;
      ctx.font = '600 25px "Inter", "Noto Sans Bengali", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(cleanAuthor, w / 2, Math.min(endY + 32, 924), w - 140);
    }
  } else {
    // 10. Celestial Architectural Orbit (Minimalist Contemporary)
    ctx.strokeStyle = palette.accentSoft;
    ctx.lineWidth = 2.5;
    for (let r = 88; r <= 276; r += 47) {
      ctx.beginPath();
      ctx.arc(w / 2, 690, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Offset planetary dot + fine axis crosshair
    ctx.strokeStyle = palette.accentSoft;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(w / 2 - 290, 690);
    ctx.lineTo(w / 2 + 290, 690);
    ctx.moveTo(w / 2, 405);
    ctx.lineTo(w / 2, 970);
    ctx.stroke();

    ctx.fillStyle = palette.accent;
    ctx.beginPath();
    ctx.arc(w / 2, 690, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(w / 2 + 135, 595, 9, 0, Math.PI * 2);
    ctx.fill();

    const endY = drawFittedTitle(
      ctx,
      cleanTitle,
      w / 2,
      122,
      w - 144,
      'center',
      palette.inkOnBg,
      { maxFont: 62, minFont: 34, maxLines: 4 }
    );

    if (cleanAuthor) {
      ctx.fillStyle = palette.accent;
      ctx.font = '500 26px "Inter", "Noto Sans Bengali", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(cleanAuthor, w / 2, Math.min(endY + 30, 388), w - 144);
    }
  }

  addMatteBookClothFinish(ctx, w, h, rng);

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(
      (b) => {
        if (b && b.size > 0) {
          resolve(b);
          return;
        }
        canvas.toBlob((jpg) => resolve(jpg), 'image/jpeg', 0.84);
      },
      'image/webp',
      0.82
    );
  });

  canvas.width = 0;
  canvas.height = 0;
  return blob;
}
