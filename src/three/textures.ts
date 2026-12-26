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
    background: 0x22150e,
    woodBase: '#6e4527',
    woodGrain: '#4c2c16',
    woodHighlight: '#8e5e38',
    backPanelBase: '#362115',
    backPanelGrain: '#24140c',
    ambientColor: 0xffe4c4,
    ambientIntensity: 0.72,
    keyLightColor: 0xffd59e,
    keyLightIntensity: 1.85,
    fillLightColor: 0xd9a874,
    fillLightIntensity: 0.65,
    rimLightColor: 0xffc478,
    rimLightIntensity: 0.55,
    woodRoughness: 0.58,
  },
  'modern-minimal': {
    background: 0xefeae0,
    woodBase: '#d8c5a8',
    woodGrain: '#bfa888',
    woodHighlight: '#e8dac4',
    backPanelBase: '#e4ddd1',
    backPanelGrain: '#d7cebf',
    ambientColor: 0xffffff,
    ambientIntensity: 1.08,
    keyLightColor: 0xfff8ee,
    keyLightIntensity: 1.45,
    fillLightColor: 0xe6edf5,
    fillLightIntensity: 0.7,
    rimLightColor: 0xfff4e0,
    rimLightIntensity: 0.35,
    woodRoughness: 0.72,
  },
  'dark-walnut': {
    background: 0x120d0a,
    woodBase: '#3d2a1e',
    woodGrain: '#23160f',
    woodHighlight: '#573d2c',
    backPanelBase: '#1d1510',
    backPanelGrain: '#120c09',
    ambientColor: 0xead4b4,
    ambientIntensity: 0.58,
    keyLightColor: 0xffce8a,
    keyLightIntensity: 1.9,
    fillLightColor: 0x9c7b5c,
    fillLightIntensity: 0.55,
    rimLightColor: 0xe8b263,
    rimLightIntensity: 0.65,
    woodRoughness: 0.52,
  },
};

/**
 * Generates a tileable procedural wood grain texture on an offscreen canvas.
 * Zero external network files — loads instantaneously and works 100% offline.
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

    // Subtle organic wood fibers
    const fiberCount = 95;
    for (let i = 0; i < fiberCount; i++) {
      const yBase = (i / fiberCount) * height;
      ctx.beginPath();
      ctx.strokeStyle = i % 3 === 0 ? highlightColor : grainColor;
      ctx.globalAlpha = i % 3 === 0 ? 0.14 : 0.22 + (i % 5) * 0.03;
      ctx.lineWidth = 1 + (i % 4) * 0.65;

      const waveAmp = 2.5 + (i % 7) * 0.9;
      const waveFreq = 0.012 + (i % 5) * 0.003;
      const phase = i * 0.7;

      for (let x = 0; x <= width; x += 16) {
        const y =
          yBase +
          Math.sin(x * waveFreq + phase) * waveAmp +
          Math.cos(x * waveFreq * 0.45 + phase) * (waveAmp * 0.4);
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    // Subtle soft varnish sheen gradient
    ctx.globalAlpha = 0.12;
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
 * Generates realistic stacked paper-edge striping texture for the sides/top/bottom of a 3D book.
 */
export function createPaperEdgeTexture(warmth = 0.25): THREE.CanvasTexture {
  const width = 128;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const r = Math.round(244 - warmth * 12);
    const g = Math.round(237 - warmth * 18);
    const b = Math.round(221 - warmth * 28);
    ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
    ctx.fillRect(0, 0, width, height);

    // Fine individual sheet striations
    for (let x = 0; x < width; x += 2) {
      const shade = (Math.sin(x * 1.7) * 0.5 + 0.5) * 16;
      ctx.fillStyle = `rgba(92, 68, 44, ${(0.05 + shade * 0.008).toFixed(3)})`;
      ctx.fillRect(x, 0, 1, height);
    }

    // Gentle edge shadow near cover boards
    const edgeGrad = ctx.createLinearGradient(0, 0, width, 0);
    edgeGrad.addColorStop(0, 'rgba(35, 22, 12, 0.28)');
    edgeGrad.addColorStop(0.12, 'rgba(35, 22, 12, 0)');
    edgeGrad.addColorStop(0.88, 'rgba(35, 22, 12, 0)');
    edgeGrad.addColorStop(1, 'rgba(35, 22, 12, 0.28)');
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
 * Generates a subtle tactile cream parchment texture used on interior endpapers & fallback pages.
 */
export function createPaperSurfaceTexture(
  label?: string
): THREE.CanvasTexture {
  const width = 512;
  const height = 720;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = '#f8f2e4';
    ctx.fillRect(0, 0, width, height);

    // Gentle paper fiber speckles
    for (let i = 0; i < 600; i++) {
      const x = (i * 197) % width;
      const y = (i * 313) % height;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(130, 105, 75, 0.045)' : 'rgba(255, 255, 255, 0.25)';
      ctx.fillRect(x, y, 2, 2);
    }

    if (label) {
      ctx.fillStyle = '#6f5c47';
      ctx.font = 'italic 22px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, width / 2, height / 2);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const SPINE_PALETTES = [
  { bg: '#4e2720', accent: '#d6aa63' }, // Burgundy leather
  { bg: '#213830', accent: '#d4af68' }, // Forest green cloth
  { bg: '#233148', accent: '#d8b46d' }, // Classic navy linen
  { bg: '#563922', accent: '#dfb56b' }, // Saddle leather
  { bg: '#3e2d44', accent: '#d5b274' }, // Plum cloth
  { bg: '#3b3727', accent: '#d2ad62' }, // Olive buckram
];

export function pickBookBindingPalette(seed: string): {
  bg: string;
  accent: string;
} {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return SPINE_PALETTES[Math.abs(hash) % SPINE_PALETTES.length];
}

/**
 * Generates an embossed leather/cloth spine texture with book title and antique gold bands.
 */
export function createBookSpineTexture(
  title: string,
  palette: { bg: string; accent: string }
): THREE.CanvasTexture {
  const width = 128;
  const height = 512;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    // Rich leather gradient across spine curvature
    const grad = ctx.createLinearGradient(0, 0, width, 0);
    grad.addColorStop(0, '#120a07');
    grad.addColorStop(0.18, palette.bg);
    grad.addColorStop(0.5, palette.bg);
    grad.addColorStop(0.84, palette.bg);
    grad.addColorStop(1, '#120a07');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Subtle sheen highlight along left-center of spine
    const sheen = ctx.createLinearGradient(0, 0, width, 0);
    sheen.addColorStop(0.2, 'rgba(255,255,255,0)');
    sheen.addColorStop(0.38, 'rgba(255,245,225,0.14)');
    sheen.addColorStop(0.58, 'rgba(255,255,255,0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, width, height);

    // Classic embossed gold ribs
    ctx.fillStyle = palette.accent;
    ctx.globalAlpha = 0.72;
    for (const y of [44, 54, 456, 466]) {
      ctx.fillRect(14, y, width - 28, 3);
    }
    ctx.globalAlpha = 1;

    // Vertical book title along spine
    ctx.save();
    ctx.translate(width / 2, height / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = palette.accent;
    ctx.font = '600 24px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const clipped = title.length > 26 ? `${title.slice(0, 25)}…` : title;
    ctx.fillText(clipped, 0, 0, height - 140);
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Creates a classic hardcover fallback front cover texture when a PDF has no cover blob.
 */
export function createFallbackCoverTexture(
  title: string,
  author: string,
  palette: { bg: string; accent: string }
): THREE.CanvasTexture {
  const width = 420;
  const height = 580;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = palette.bg;
    ctx.fillRect(0, 0, width, height);

    // Subtle cloth vignette
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, 'rgba(255, 240, 210, 0.12)');
    grad.addColorStop(0.5, 'rgba(0, 0, 0, 0)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0.35)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Gold border frame
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 3;
    ctx.strokeRect(28, 28, width - 56, height - 56);
    ctx.lineWidth = 1;
    ctx.globalAlpha = 0.6;
    ctx.strokeRect(36, 36, width - 72, height - 72);
    ctx.globalAlpha = 1;

    // Wrapped serif title
    ctx.fillStyle = '#f7ebd4';
    ctx.font = '700 34px Georgia, serif';
    ctx.textAlign = 'center';

    const words = title.split(/\s+/);
    const lines: string[] = [];
    let current = '';
    for (const word of words) {
      const test = current ? `${current} ${word}` : word;
      if (ctx.measureText(test).width > width - 110 && current) {
        lines.push(current);
        current = word;
      } else {
        current = test;
      }
      if (lines.length >= 4) break;
    }
    if (current && lines.length < 5) lines.push(current);

    const startY = 200 - (lines.length - 1) * 20;
    lines.forEach((line, idx) => {
      ctx.fillText(line, width / 2, startY + idx * 44);
    });

    if (author) {
      ctx.fillStyle = palette.accent;
      ctx.font = 'italic 20px Georgia, serif';
      ctx.fillText(author, width / 2, height - 88, width - 100);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Loads a Blob (e.g. WebP/JPEG cover thumbnail) into a crisp Three.js Texture
 * with a subtle book-spine crease overlay baked in for tactile realism.
 */
export function loadCoverBlobTexture(
  blob: Blob,
  maxAnisotropy = 4
): Promise<THREE.CanvasTexture> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, img.naturalWidth);
      canvas.height = Math.max(1, img.naturalHeight);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0);

        // Subtle left spine-hinge crease shadow for physical hardcover feel
        const creaseWidth = Math.max(12, Math.round(canvas.width * 0.055));
        const crease = ctx.createLinearGradient(0, 0, creaseWidth, 0);
        crease.addColorStop(0, 'rgba(0, 0, 0, 0.36)');
        crease.addColorStop(0.32, 'rgba(255, 255, 255, 0.14)');
        crease.addColorStop(0.58, 'rgba(0, 0, 0, 0.2)');
        crease.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = crease;
        ctx.fillRect(0, 0, creaseWidth, canvas.height);
      }

      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = maxAnisotropy;
      tex.needsUpdate = true;
      resolve(tex);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(objectUrl);
      reject(err);
    };
    img.src = objectUrl;
  });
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
