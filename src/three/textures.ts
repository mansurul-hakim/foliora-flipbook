import * as THREE from 'three';
import type { ShelfTheme } from '../types/book';

export interface ShelfTheme3DPalette {
  background: number;
  woodBase: string;
  woodGrain: string;
  woodHighlight: string;
  backPanelBase: string;
  backPanelGrain: string;
  ambientColor: number;
  ambientIntensity: number;
  envIntensity: number;
  keyLightColor: number;
  keyLightIntensity: number;
  fillLightColor: number;
  fillLightIntensity: number;
  rimLightColor: number;
  rimLightIntensity: number;
  woodRoughness: number;
}

export const SHELF_THEME_PALETTES: Record<ShelfTheme, ShelfTheme3DPalette> = {
  'warm-wooden': {
    // Dark Cozy Classic Heirloom Mahogany Library (rich walnut shelves + plain deeper walnut wood back)
    background: 0x1d110a,
    woodBase: '#7c4c2a',
    woodGrain: '#4d2b15',
    woodHighlight: '#a97043',
    backPanelBase: '#4c2e1b',
    backPanelGrain: '#311b0e',
    ambientColor: 0xffefd8,
    ambientIntensity: 0.56,
    envIntensity: 0.36,
    keyLightColor: 0xffe4b8,
    keyLightIntensity: 1.48,
    fillLightColor: 0xdcb88c,
    fillLightIntensity: 0.44,
    rimLightColor: 0xffcf88,
    rimLightIntensity: 0.38,
    woodRoughness: 0.52,
  },
  'ivory-studio': {
    // Medium Warm Artisan Honey-Oak Bookcase (plain warm oak wood back + sculpted honey oak shelves)
    background: 0xd4c8b5,
    woodBase: '#be9365',
    woodGrain: '#926940',
    woodHighlight: '#d7b286',
    backPanelBase: '#9b754e',
    backPanelGrain: '#795736',
    ambientColor: 0xfff8ed,
    ambientIntensity: 0.62,
    envIntensity: 0.38,
    keyLightColor: 0xfff3de,
    keyLightIntensity: 1.38,
    fillLightColor: 0xe7dfd1,
    fillLightIntensity: 0.46,
    rimLightColor: 0xffefd8,
    rimLightIntensity: 0.24,
    woodRoughness: 0.68,
  },
  'bright-paper': {
    // Clean Scandinavian Light Birch/Maple Bookcase (plain natural pale wood back + crisp birch shelves)
    background: 0xdce3ec,
    woodBase: '#d4ba96',
    woodGrain: '#b4956d',
    woodHighlight: '#e8d4b7',
    backPanelBase: '#b89d79',
    backPanelGrain: '#997d5a',
    ambientColor: 0xffffff,
    ambientIntensity: 0.66,
    envIntensity: 0.4,
    keyLightColor: 0xfdfcf9,
    keyLightIntensity: 1.32,
    fillLightColor: 0xe6eff9,
    fillLightIntensity: 0.48,
    rimLightColor: 0xfffaf0,
    rimLightIntensity: 0.22,
    woodRoughness: 0.66,
  },
};

/**
 * Generates a tileable procedural wood grain texture with fine organic wood fibers.
 */
export function createWoodTexture(
  baseColor: string,
  grainColor: string,
  highlightColor: string,
  horizontal = true
): THREE.CanvasTexture {
  const width = 512;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = baseColor;
    ctx.fillRect(0, 0, width, height);

    const fiberCount = 115;
    for (let i = 0; i < fiberCount; i++) {
      const yBase = (i / fiberCount) * height;
      ctx.beginPath();
      ctx.strokeStyle = i % 3 === 0 ? highlightColor : grainColor;
      ctx.globalAlpha = i % 3 === 0 ? 0.13 : 0.2 + (i % 5) * 0.025;
      ctx.lineWidth = 0.8 + (i % 4) * 0.55;

      const waveAmp = 2.0 + (i % 7) * 0.85;
      const waveFreq = 0.011 + (i % 5) * 0.0028;
      const phase = i * 0.72;

      for (let x = 0; x <= width; x += 14) {
        const y =
          yBase +
          Math.sin(x * waveFreq + phase) * waveAmp +
          Math.cos(x * waveFreq * 0.45 + phase) * (waveAmp * 0.4);
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    ctx.globalAlpha = 0.1;
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, highlightColor);
    grad.addColorStop(0.5, 'transparent');
    grad.addColorStop(1, grainColor);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    ctx.globalAlpha = 1;
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  if (!horizontal) {
    tex.rotation = Math.PI / 2;
    tex.center.set(0.5, 0.5);
  }
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a fine tactile woven bookbinder's linen/cloth bump map.
 * Gives hardcover boards and rounded spines photorealistic fabric micro-texture under light.
 */
export function createLinenClothBumpTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, size, size);

    // Interlaced horizontal & vertical linen threads
    for (let y = 0; y < size; y += 3) {
      const shade = 112 + ((y * 17) % 34);
      ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
      ctx.fillRect(0, y, size, 1.5);
    }
    for (let x = 0; x < size; x += 3) {
      const shade = 116 + ((x * 23) % 32);
      ctx.fillStyle = `rgba(${shade},${shade},${shade},0.55)`;
      ctx.fillRect(x, 0, 1.5, size);
    }
    // Subtle slub / organic fabric thread variation
    for (let i = 0; i < 420; i++) {
      const x = (i * 73) % size;
      const y = (i * 139) % size;
      const v = i % 2 === 0 ? 158 : 96;
      ctx.fillStyle = `rgba(${v},${v},${v},0.35)`;
      ctx.fillRect(x, y, i % 3 === 0 ? 5 : 2, 1.5);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 8);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates an ultra-subtle rag paper grain bump texture so open pages look
 * like tactile matte book stock instead of smooth CG plastic.
 */
export function createPaperFiberBumpTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 3200; i++) {
      const x = (i * 53 + ((i * i) % 19)) % size;
      const y = (i * 97 + ((i * 7) % 23)) % size;
      const v = 114 + ((i * 29) % 28);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(x, y, 2, 1);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 5);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates high-density realistic stacked paper-sheet striations for fanned book page edges.
 */
export function createPaperEdgeTexture(warmth = 0.2): THREE.CanvasTexture {
  const width = 256;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const r = Math.round(244 - warmth * 10);
    const g = Math.round(240 - warmth * 14);
    const b = Math.round(232 - warmth * 20);
    ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
    ctx.fillRect(0, 0, width, height);

    // Crisp fine paper sheet lines mimicking hundreds of stacked real book leaves
    for (let x = 0; x < width; x += 2) {
      const wave = Math.sin(x * 0.85) * 0.5 + 0.5;
      const irregular = ((x * 37) % 13) / 13;
      const alpha = 0.14 + wave * 0.15 + irregular * 0.14;
      ctx.fillStyle = `rgba(52, 43, 33, ${alpha.toFixed(3)})`;
      ctx.fillRect(x, 0, 1, height);
    }

    // Subtle fanned shading gradient from top leaf down to hardcover board
    const edgeGrad = ctx.createLinearGradient(0, 0, width, 0);
    edgeGrad.addColorStop(0, 'rgba(28, 20, 12, 0.28)');
    edgeGrad.addColorStop(0.12, 'rgba(28, 20, 12, 0.04)');
    edgeGrad.addColorStop(0.88, 'rgba(28, 20, 12, 0.04)');
    edgeGrad.addColorStop(1, 'rgba(28, 20, 12, 0.30)');
    ctx.fillStyle = edgeGrad;
    ctx.fillRect(0, 0, width, height);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates an authentic braided striped cloth headband / tailband texture
 * tucked between the rounded leather spine and curved page block.
 */
export function createHeadbandTexture(accentHex = '#581f29'): THREE.CanvasTexture {
  const width = 256;
  const height = 64;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = '#efe9dc';
    ctx.fillRect(0, 0, width, height);

    // Diagonal woven alternating thread bands
    ctx.fillStyle = accentHex;
    for (let x = -height; x < width + height; x += 14) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 7, 0);
      ctx.lineTo(x + 19, height);
      ctx.lineTo(x + 12, height);
      ctx.closePath();
      ctx.fill();
    }

    // Fine cord bead highlight along top edge
    const bead = ctx.createLinearGradient(0, 0, 0, height);
    bead.addColorStop(0, 'rgba(255,255,255,0.28)');
    bead.addColorStop(0.45, 'rgba(0,0,0,0)');
    bead.addColorStop(1, 'rgba(0,0,0,0.34)');
    ctx.fillStyle = bead;
    ctx.fillRect(0, 0, width, height);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a soft studio ambient-occlusion contact shadow texture placed beneath
 * standing books on the shelf and beneath the open book on the reading desk.
 */
export function createSoftContactShadowTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.filter = 'blur(22px)';
    ctx.fillStyle = 'rgba(18, 12, 8, 0.52)';
    ctx.beginPath();
    ctx.roundRect(38, 38, w - 76, h - 76, 26);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a razor-sharp 1400x2000 uncoated ivory book paper texture for endpapers,
 * blank pages, and the opening left half-title flyleaf page (zero mipmap blur!).
 */
export function createPaperSurfaceTexture(
  label?: string,
  author?: string,
  pageCount?: number,
  bindingPalette?: { bg: string; accent: string; ink: string },
  ownerName?: string
): THREE.CanvasTexture {
  const width = label ? 1400 : 768;
  const height = label ? 2000 : 1080;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    if (!label) {
      // Smooth uncoated offset book-paper base matching getRealBookPaperCanvas()
      ctx.fillStyle = '#f8f5ee';
      ctx.fillRect(0, 0, width, height);

      for (let i = 0; i < 800; i++) {
        const x = (i * 9973) % width;
        const y = (i * 7919) % height;
        ctx.fillStyle =
          i % 2 === 0
            ? 'rgba(148, 134, 112, 0.032)'
            : 'rgba(255, 255, 255, 0.25)';
        ctx.fillRect(x, y, 2, 2);
      }
    } else {
      // OPTION A: Real Hardcover Inside Endpaper + Classic Mounted "Ex Libris" Bookplate
      const accentColor = bindingPalette?.bg ?? '#4a3525';
      const trimColor = bindingPalette?.accent ?? '#b08b57';

      // 1. Archival warm laid-paper endpaper gently harmonized with the book's binding color
      ctx.fillStyle = '#eee6d6';
      ctx.fillRect(0, 0, width, height);

      // Subtle binding-matched wash over the archival endpaper (~8% tint)
      ctx.save();
      ctx.globalAlpha = 0.085;
      ctx.fillStyle = accentColor;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();

      // Authentic bookbinder's Ingres laid-paper vertical & chain-line grain
      for (let x = 0; x < width; x += 6) {
        ctx.fillStyle =
          x % 12 === 0
            ? 'rgba(116, 98, 76, 0.035)'
            : 'rgba(255, 252, 244, 0.06)';
        ctx.fillRect(x, 0, 2, height);
      }
      for (let y = 0; y < height; y += 78) {
        ctx.fillStyle = 'rgba(104, 86, 66, 0.032)';
        ctx.fillRect(0, y, width, 1);
      }

      // Fine isotropic rag-paper cotton flecks
      for (let i = 0; i < 3200; i++) {
        const x = (i * 9973) % width;
        const y = (i * 7919) % height;
        ctx.fillStyle =
          i % 3 === 0
            ? 'rgba(128, 108, 84, 0.045)'
            : 'rgba(255, 252, 244, 0.22)';
        ctx.fillRect(x, y, 2, 2);
      }

      // Subtle inner endpaper turn-in frame shadow (real pasted-down endpaper depth)
      const outerInset = 56;
      ctx.strokeStyle = 'rgba(72, 54, 36, 0.14)';
      ctx.lineWidth = 2;
      ctx.strokeRect(
        outerInset,
        outerInset,
        width - outerInset * 2 - 22,
        height - outerInset * 2
      );

      // Gentle spine-valley ambient fold shading along the right gutter
      const spineGrad = ctx.createLinearGradient(width * 0.82, 0, width, 0);
      spineGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
      spineGrad.addColorStop(0.58, 'rgba(40, 28, 16, 0.06)');
      spineGrad.addColorStop(1, 'rgba(24, 16, 8, 0.20)');
      ctx.fillStyle = spineGrad;
      ctx.fillRect(width * 0.82, 0, width * 0.18, height);

      // 2. Classic Physically Mounted Publisher Bookplate ("EX LIBRIS") Plaque
      const cx = width * 0.482;
      const plateW = 920;
      const plateH = 1120;
      const plateX = Math.round(cx - plateW / 2);
      const plateY = Math.round(height * 0.5 - plateH / 2);

      // Soft physical paper elevation shadow underneath the mounted bookplate card
      ctx.save();
      ctx.shadowColor = 'rgba(32, 22, 12, 0.14)';
      ctx.shadowBlur = 24;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 9;
      ctx.fillStyle = '#fbf8f1';
      ctx.fillRect(plateX, plateY, plateW, plateH);
      ctx.restore();

      // Subtle cream cotton card surface tone + crisp cut-paper edge
      const cardGrad = ctx.createLinearGradient(
        plateX,
        plateY,
        plateX,
        plateY + plateH
      );
      cardGrad.addColorStop(0, '#fdfbf5');
      cardGrad.addColorStop(1, '#f7f2e6');
      ctx.fillStyle = cardGrad;
      ctx.fillRect(plateX, plateY, plateW, plateH);

      ctx.strokeStyle = 'rgba(78, 62, 46, 0.24)';
      ctx.lineWidth = 2;
      ctx.strokeRect(plateX, plateY, plateW, plateH);

      // Double classic engraved publisher border inside the bookplate
      const b1 = 26;
      const b2 = 40;
      ctx.strokeStyle = accentColor;
      ctx.globalAlpha = 0.72;
      ctx.lineWidth = 3.2;
      ctx.strokeRect(
        plateX + b1,
        plateY + b1,
        plateW - b1 * 2,
        plateH - b1 * 2
      );
      ctx.globalAlpha = 0.42;
      ctx.lineWidth = 1.6;
      ctx.strokeRect(
        plateX + b2,
        plateY + b2,
        plateW - b2 * 2,
        plateH - b2 * 2
      );
      ctx.globalAlpha = 1;

      // Delicate corner diamond clasps on the inner frame
      const corners: Array<[number, number]> = [
        [plateX + b2, plateY + b2],
        [plateX + plateW - b2, plateY + b2],
        [plateX + b2, plateY + plateH - b2],
        [plateX + plateW - b2, plateY + plateH - b2],
      ];
      ctx.fillStyle = accentColor;
      ctx.globalAlpha = 0.65;
      for (const [kx, ky] of corners) {
        ctx.save();
        ctx.translate(kx, ky);
        ctx.rotate(Math.PI / 4);
        ctx.fillRect(-6, -6, 12, 12);
        ctx.restore();
      }
      ctx.globalAlpha = 1;

      // 3. Delicate Vector Open-Book Crest Emblem at top of bookplate
      const crestY = plateY + 136;
      ctx.save();
      ctx.translate(cx, crestY);
      ctx.strokeStyle = accentColor;
      ctx.globalAlpha = 0.78;
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      // Left open leaf
      ctx.beginPath();
      ctx.moveTo(0, 14);
      ctx.quadraticCurveTo(-22, 4, -52, 10);
      ctx.lineTo(-52, -26);
      ctx.quadraticCurveTo(-22, -32, 0, -18);
      // Right open leaf
      ctx.quadraticCurveTo(22, -32, 52, -26);
      ctx.lineTo(52, 10);
      ctx.quadraticCurveTo(22, 4, 0, 14);
      ctx.moveTo(0, -18);
      ctx.lineTo(0, 14);
      ctx.stroke();
      // Subtle sun/star spark above crest
      ctx.fillStyle = trimColor;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.arc(0, -40, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Personalized "<Name>'s Personal Library" or universal "PERSONAL LIBRARY" bookplate heading
      const cleanOwner = ownerName?.trim() ?? '';
      const hasNonAsciiOwner = /[^\x20-\x7E]/.test(cleanOwner);
      const bookplateHeading = cleanOwner
        ? hasNonAsciiOwner
          ? `${cleanOwner}'s Personal Library`
          : `${cleanOwner.toUpperCase()}'S PERSONAL LIBRARY`
        : 'P E R S O N A L   L I B R A R Y';

      ctx.fillStyle = accentColor;
      ctx.globalAlpha = 0.8;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = cleanOwner
        ? '600 24px "Inter", "Noto Serif Bengali", Georgia, serif'
        : '600 22px "Inter", Georgia, serif';
      ctx.fillText(bookplateHeading, cx, plateY + 210, plateW - 150);
      ctx.globalAlpha = 1;

      // Fine ornament divider above title
      ctx.strokeStyle = 'rgba(84, 66, 46, 0.34)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx - 165, plateY + 258);
      ctx.lineTo(cx - 18, plateY + 258);
      ctx.moveTo(cx + 18, plateY + 258);
      ctx.lineTo(cx + 165, plateY + 258);
      ctx.stroke();
      ctx.fillStyle = accentColor;
      ctx.globalAlpha = 0.6;
      ctx.save();
      ctx.translate(cx, plateY + 258);
      ctx.rotate(Math.PI / 4);
      ctx.fillRect(-5, -5, 10, 10);
      ctx.restore();
      ctx.globalAlpha = 1;

      // 4. Smart multi-line crisp dark ink typography (supports English & Bengali cleanly!)
      const maxTextW = plateW - 156;
      const cleaned = label.trim();
      let fontSize =
        cleaned.length <= 16 ? 84 : cleaned.length <= 34 ? 70 : 58;
      ctx.fillStyle = '#1b1612';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      let lines: string[] = [];
      while (fontSize >= 42) {
        ctx.font = `600 ${fontSize}px "Cormorant Garamond", "Noto Serif Bengali", Georgia, serif`;
        const words = cleaned.split(/\s+/);
        lines = [];
        let cur = '';
        for (const w of words) {
          const test = cur ? `${cur} ${w}` : w;
          if (ctx.measureText(test).width > maxTextW && cur) {
            lines.push(cur);
            cur = w;
            if (lines.length >= 4) break;
          } else {
            cur = test;
          }
        }
        if (cur && lines.length < 4) lines.push(cur);
        const widest = Math.max(
          ...lines.map((l) => ctx.measureText(l).width),
          0
        );
        if (widest <= maxTextW + 10) break;
        fontSize -= 5;
      }

      const lineH = Math.round(fontSize * 1.26);
      const blockH = lines.length * lineH;
      const titleCenterY = plateY + plateH * 0.48;
      const startY = titleCenterY - blockH / 2 + lineH / 2;
      lines.forEach((line, idx) => {
        ctx.fillText(line, cx, startY + idx * lineH, maxTextW);
      });

      const afterTitleY = startY + (lines.length - 1) * lineH + lineH * 0.84;

      // Delicate rule below title
      ctx.strokeStyle = 'rgba(84, 66, 46, 0.30)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx - 105, afterTitleY);
      ctx.lineTo(cx + 105, afterTitleY);
      ctx.stroke();

      if (author && author.trim()) {
        ctx.fillStyle = '#473c31';
        ctx.font = '500 38px "Cormorant Garamond", "Noto Serif Bengali", Georgia, serif';
        ctx.fillText(author.trim(), cx, afterTitleY + 62, maxTextW);
      }

      // Clean publisher colophon along the bottom of the bookplate
      const colophonParts: string[] = [];
      if (pageCount && pageCount > 0) {
        colophonParts.push(
          `${pageCount} ${pageCount === 1 ? 'Page' : 'Pages'}`
        );
      }
      colophonParts.push('Foliora');

      ctx.fillStyle = 'rgba(72, 60, 48, 0.68)';
      ctx.font = '500 24px "Inter", "Noto Sans Bengali", sans-serif';
      ctx.fillText(colophonParts.join('  ·  '), cx, plateY + plateH - 96, maxTextW);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 16;
  tex.needsUpdate = true;
  return tex;
}

const SPINE_PALETTES = [
  { bg: '#561f2b', accent: '#dec18c', ink: '#e7cf9e' }, // Classic Burgundy Cloth
  { bg: '#678db0', accent: '#233240', ink: '#1e2c3a' }, // Heritage Sky Blue Linen
  { bg: '#aba6a1', accent: '#2a2826', ink: '#2c2927' }, // Warm Archival Grey Cloth
  { bg: '#264438', accent: '#dec389', ink: '#e5cd98' }, // Deep Botanical Green Cloth
  { bg: '#273852', accent: '#dfc48b', ink: '#e7cf9c' }, // Classic Navy Buckram
  { bg: '#66432a', accent: '#e5c68b', ink: '#edd29c' }, // Saddle Tan Leather
];

export function pickBookBindingPalette(seed: string): {
  bg: string;
  accent: string;
  ink: string;
} {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return SPINE_PALETTES[Math.abs(hash) % SPINE_PALETTES.length];
}

/**
 * Generates a photorealistic woven-cloth spine texture with classic horizontal rules,
 * crisp serif vertical title, and publisher colophon emblem.
 */
export function createBookSpineTexture(
  title: string,
  palette: { bg: string; accent: string; ink: string }
): THREE.CanvasTexture {
  const width = 256;
  const height = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = palette.bg;
    ctx.fillRect(0, 0, width, height);

    // Subtle cylindrical edge shading so the rounded spine feels sculptural
    const grad = ctx.createLinearGradient(0, 0, width, 0);
    grad.addColorStop(0, 'rgba(0,0,0,0.28)');
    grad.addColorStop(0.14, 'rgba(255,255,255,0.06)');
    grad.addColorStop(0.45, 'rgba(255,255,255,0.04)');
    grad.addColorStop(0.86, 'rgba(0,0,0,0.08)');
    grad.addColorStop(1, 'rgba(0,0,0,0.32)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Subtle cloth weave
    ctx.fillStyle = 'rgba(255,255,255,0.025)';
    for (let y = 0; y < height; y += 4) {
      ctx.fillRect(0, y, width, 1);
    }

    // Classic embossed top & bottom binding rules
    ctx.fillStyle = palette.accent;
    ctx.globalAlpha = 0.85;
    ctx.fillRect(20, 44, width - 40, 4);
    ctx.fillRect(20, 56, width - 40, 2);
    ctx.fillRect(20, height - 62, width - 40, 2);
    ctx.fillRect(20, height - 50, width - 40, 4);
    ctx.globalAlpha = 1;

    // Small classic publisher mark at bottom of spine
    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = 3;
    ctx.strokeRect(width / 2 - 18, height - 126, 36, 36);
    ctx.strokeRect(width / 2 - 10, height - 118, 20, 20);

    // Vertical serif book title
    ctx.save();
    ctx.translate(width / 2, height * 0.46);
    ctx.rotate(Math.PI / 2);
    ctx.fillStyle = palette.ink;
    ctx.font = '600 42px "Cormorant Garamond", Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const clipped = title.length > 30 ? `${title.slice(0, 29)}…` : title;
    ctx.fillText(clipped, 0, 0, height - 290);
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Creates a museum-grade cloth hardcover fallback cover with double gold foil border
 * and classical floral emblem medallion when a PDF has no cover image.
 */
export function createFallbackCoverTexture(
  title: string,
  author: string,
  palette: { bg: string; accent: string; ink: string }
): THREE.CanvasTexture {
  const width = 768;
  const height = 1080;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = palette.bg;
    ctx.fillRect(0, 0, width, height);

    // Subtle cloth vignette & left French-joint hinge groove
    const crease = ctx.createLinearGradient(0, 0, 56, 0);
    crease.addColorStop(0, 'rgba(0,0,0,0.34)');
    crease.addColorStop(0.38, 'rgba(255,255,255,0.09)');
    crease.addColorStop(0.58, 'rgba(0,0,0,0.28)');
    crease.addColorStop(0.78, 'rgba(255,255,255,0.06)');
    crease.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = crease;
    ctx.fillRect(0, 0, 56, height);

    // Double classical foil border
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 3;
    ctx.strokeRect(72, 54, width - 118, height - 108);
    ctx.lineWidth = 1.4;
    ctx.globalAlpha = 0.65;
    ctx.strokeRect(86, 68, width - 146, height - 136);
    ctx.globalAlpha = 1;

    // Classical botanical medallion emblem in center
    const cx = width * 0.52;
    const cy = height * 0.56;
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(cx, cy, 118, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = palette.accent;
    for (let k = -3; k <= 3; k++) {
      ctx.save();
      ctx.translate(cx, cy + 16);
      ctx.rotate(k * 0.24);
      ctx.beginPath();
      ctx.ellipse(0, -52, 9, 44, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Crisp uppercase serif book title
    ctx.fillStyle = palette.ink;
    ctx.font = '600 48px "Cormorant Garamond", Georgia, serif';
    ctx.textAlign = 'center';

    const words = title.toUpperCase().split(/\s+/);
    const lines: string[] = [];
    let current = '';
    for (const word of words) {
      const test = current ? `${current} ${word}` : word;
      if (ctx.measureText(test).width > width - 210 && current) {
        lines.push(current);
        current = word;
      } else {
        current = test;
      }
      if (lines.length >= 3) break;
    }
    if (current && lines.length < 4) lines.push(current);

    const startY = 230 - (lines.length - 1) * 26;
    lines.forEach((line, idx) => {
      ctx.fillText(line, cx, startY + idx * 60);
    });

    if (author) {
      ctx.fillStyle = palette.ink;
      ctx.font = '500 30px "Cormorant Garamond", Georgia, serif';
      ctx.fillText(author.toUpperCase(), cx, height - 132, width - 200);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export interface BookBindingPalette {
  bg: string;
  accent: string;
  ink: string;
}

function rgbToHex(r: number, g: number, b: number): string {
  const clampByte = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clampByte(r), clampByte(g), clampByte(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
  );
}

/**
 * Samples the outer border pixels of a cover image so the 3D spine, back board,
 * and hardcover edges match the front cover seamlessly (no mismatched two-tone covers!).
 */
export function extractBindingPaletteFromCanvas(
  canvas: HTMLCanvasElement
): BookBindingPalette | null {
  try {
    const sampleW = 48;
    const sampleH = 68;
    const probe = document.createElement('canvas');
    probe.width = sampleW;
    probe.height = sampleH;
    const pCtx = probe.getContext('2d', { willReadFrequently: true });
    if (!pCtx) return null;
    pCtx.drawImage(canvas, 0, 0, sampleW, sampleH);
    const data = pCtx.getImageData(0, 0, sampleW, sampleH).data;

    // Collect outer edge pixels (outermost 3px perimeter — where cover frames/borders sit)
    const rs: number[] = [];
    const gs: number[] = [];
    const bs: number[] = [];

    for (let y = 0; y < sampleH; y++) {
      for (let x = 0; x < sampleW; x++) {
        const isBorder =
          x < 3 || x >= sampleW - 3 || y < 3 || y >= sampleH - 3;
        if (!isBorder) continue;
        const idx = (y * sampleW + x) * 4;
        rs.push(data[idx]);
        gs.push(data[idx + 1]);
        bs.push(data[idx + 2]);
      }
    }

    if (rs.length === 0) return null;
    rs.sort((a, b) => a - b);
    gs.sort((a, b) => a - b);
    bs.sort((a, b) => a - b);
    const mid = Math.floor(rs.length / 2);
    let r = rs[mid];
    let g = gs[mid];
    let b = bs[mid];

    // If a raw PDF cover has pure white margins, tint slightly to warm archival cream-linen so edges stay distinct
    if (r > 236 && g > 236 && b > 236) {
      r = 224;
      g = 216;
      b = 202;
    }

    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const isLight = luma > 152;
    const bg = rgbToHex(r, g, b);
    const ink = isLight ? '#231f1b' : '#efe3cc';
    const accent = isLight ? '#5c4b3a' : '#d8bc8b';

    probe.width = 0;
    probe.height = 0;
    return { bg, accent, ink };
  } catch {
    return null;
  }
}

/**
 * Loads a cover Blob into a crisp high-anisotropy Three.js Texture AND extracts its
 * dominant binding color palette so the spine, board edges, and back cover match seamlessly.
 */
export function loadCoverBlobWithPalette(
  blob: Blob,
  maxAnisotropy = 8
): Promise<{
  texture: THREE.CanvasTexture;
  bindingPalette: BookBindingPalette | null;
}> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, img.naturalWidth);
      canvas.height = Math.max(1, img.naturalHeight);
      const ctx = canvas.getContext('2d');
      let bindingPalette: BookBindingPalette | null = null;
      if (ctx) {
        ctx.drawImage(img, 0, 0);
        // Sample dominant cover border color BEFORE painting the hinge groove shadow
        bindingPalette = extractBindingPaletteFromCanvas(canvas);

        // Pressed French-joint bookbinding hinge groove along the left edge
        const creaseW = Math.max(16, Math.round(canvas.width * 0.055));
        const crease = ctx.createLinearGradient(0, 0, creaseW, 0);
        crease.addColorStop(0, 'rgba(0, 0, 0, 0.30)');
        crease.addColorStop(0.32, 'rgba(255, 255, 255, 0.12)');
        crease.addColorStop(0.55, 'rgba(0, 0, 0, 0.24)');
        crease.addColorStop(0.76, 'rgba(255, 255, 255, 0.06)');
        crease.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = crease;
        ctx.fillRect(0, 0, creaseW, canvas.height);
      }

      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = maxAnisotropy;
      texture.generateMipmaps = true;
      texture.minFilter = THREE.LinearMipmapLinearFilter;
      texture.magFilter = THREE.LinearFilter;
      texture.needsUpdate = true;
      resolve({ texture, bindingPalette });
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(objectUrl);
      reject(err);
    };
    img.src = objectUrl;
  });
}

/**
 * Loads a cover Blob into a crisp high-anisotropy Three.js Texture with an authentic
 * pressed vertical French-joint hinge groove along the spine edge.
 */
export async function loadCoverBlobTexture(
  blob: Blob,
  maxAnisotropy = 8
): Promise<THREE.CanvasTexture> {
  const { texture } = await loadCoverBlobWithPalette(blob, maxAnisotropy);
  return texture;
}

/**
 * Generates a clean, spot-free tactile book-paper micro-bump texture (fine horizontal
 * laid-paper grain + soft matte vellum tooth) so directional light in Room Light,
 * Window Daylight, Home Lamp, and Candlelight gives real physical paper feel without dark spots.
 */
export function createPaperMicroBumpTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const img = ctx.createImageData(size, size);
    const d = img.data;
    let seed = 48271;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let y = 0; y < size; y++) {
      // Ultra-subtle natural horizontal laid book-paper rib modulation
      const laidWave = Math.sin((y / size) * Math.PI * 36) * 5.5;
      for (let x = 0; x < size; x++) {
        const idx = (y * size + x) * 4;
        // Soft isotropic matte vellum tooth (zero harsh speckles)
        const grain =
          (rand() + rand() - 1.0) * 14 +
          Math.sin((x / size) * Math.PI * 10 + (y / size) * Math.PI * 6) * 3;
        const v = Math.max(
          92,
          Math.min(164, Math.round(128 + laidWave + grain))
        );
        d[idx] = v;
        d[idx + 1] = v;
        d[idx + 2] = v;
        d[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3.2, 4.4);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Applies a subtle negative texture LOD bias (-0.9) to Three.js MeshStandardMaterial's
 * diffuse `map` lookup so small serif text on angled 3D pages stays razor-sharp instead
 * of dropping into blurry box-filtered lower mipmap levels.
 */
export function applySharpTextMipBias(
  material: THREE.MeshStandardMaterial,
  bias = -0.9
): void {
  const biasStr = bias.toFixed(2);
  material.customProgramCacheKey = () => `foliora_sharp_mip_${biasStr}`;
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#ifdef USE_MAP
        vec4 sampledDiffuseColor = texture2D( map, vMapUv, ${biasStr} );
        diffuseColor *= sampledDiffuseColor;
      #endif`
    );
  };
  material.needsUpdate = true;
}

export interface RgssSharpUniforms {
  uSharpen: { value: number };
  uPaperBright: { value: number };
  uInkDarken: { value: number };
}

/**
 * Clean 4-Tap Rotated-Grid Supersampling (RGSS) shader for book pages:
 * - Smoothly anti-aliases thin regular Bangla & English fonts at normal 1x reading distance
 *   WITHOUT harsh unsharp ringing or jagged "hijibiji" stair-stepping
 * - Preserves natural letterpress ink depth while keeping real paper tone & bump texture crisp
 *   across Room Light, Window Daylight, Home Lamp, and Candlelight!
 */
export function applyRgssSharpTextShader(
  material: THREE.MeshStandardMaterial
): RgssSharpUniforms {
  const uniforms: RgssSharpUniforms = {
    uSharpen: { value: 0.25 },
    uPaperBright: { value: 0.03 },
    uInkDarken: { value: 0.22 },
  };

  material.customProgramCacheKey = () => 'foliora_rgss_smooth_paper_v6';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSharpen = uniforms.uSharpen;
    shader.uniforms.uPaperBright = uniforms.uPaperBright;
    shader.uniforms.uInkDarken = uniforms.uInkDarken;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      `#include <common>
      uniform float uSharpen;
      uniform float uPaperBright;
      uniform float uInkDarken;`
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#ifdef USE_MAP
        // True 4-tap Rotated-Grid Supersampling (RGSS) average at balanced anisotropic LOD:
        // produces silky-smooth thin & regular Bangla/English text with ZERO harsh ringing or "hijibiji" aliasing!
        vec2 pxDx = dFdx( vMapUv );
        vec2 pxDy = dFdy( vMapUv );

        vec4 sA = texture2D( map, vMapUv + pxDx * 0.34 + pxDy * 0.14, -0.32 );
        vec4 sB = texture2D( map, vMapUv - pxDx * 0.34 - pxDy * 0.14, -0.32 );
        vec4 sC = texture2D( map, vMapUv - pxDx * 0.14 + pxDy * 0.34, -0.32 );
        vec4 sD = texture2D( map, vMapUv + pxDx * 0.14 - pxDy * 0.34, -0.32 );
        vec4 centerSample = texture2D( map, vMapUv, -0.32 );

        vec3 rgssCol = ( sA.rgb + sB.rgb + sC.rgb + sD.rgb ) * 0.22 + centerSample.rgb * 0.12;

        // Ultra-gentle, artifact-free micro-clarity (no haloing or jagged edges on thin glyphs)
        vec3 gentleDetail = clamp( centerSample.rgb - rgssCol, vec3( -0.07 ), vec3( 0.07 ) );
        vec3 cleanCol = clamp( rgssCol + gentleDetail * ( uSharpen * 0.32 ), 0.0, 1.0 );

        // Balanced natural ink richness for crisp legibility without bloating thin character counters
        float pageLuma = dot( cleanCol, vec3( 0.2126, 0.7152, 0.0722 ) );
        float inkMask = 1.0 - smoothstep( 0.08, 0.76, pageLuma );
        float paperMask = smoothstep( 0.70, 0.94, pageLuma );
        float inkGamma = 1.0 + uInkDarken * 0.52;
        cleanCol = mix( cleanCol, pow( max( cleanCol, vec3( 0.0001 ) ), vec3( inkGamma ) ), inkMask );

        // Highlight-safe paper tone lift so bright themes never wash out subtle paper grain
        float softLift = clamp( uPaperBright * 0.48, 0.0, 0.11 );
        vec3 liftedPaper = 1.0 - ( 1.0 - cleanCol ) * ( 1.0 - softLift );
        cleanCol = mix( cleanCol, clamp( liftedPaper, 0.0, 0.955 ), paperMask );

        diffuseColor *= vec4( cleanCol, centerSample.a );
      #endif`
    );
  };
  material.needsUpdate = true;
  return uniforms;
}

/**
 * Detects whether WebGL is available in the current browser context.
 */
export function isWebGLAvailable(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext('webgl2') || canvas.getContext('webgl'))
    );
  } catch {
    return false;
  }
}
