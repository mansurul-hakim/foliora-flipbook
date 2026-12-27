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
    background: 0x2c1b11,
    woodBase: '#8c5a34',
    woodGrain: '#5d371c',
    woodHighlight: '#b88051',
    backPanelBase: '#573723',
    backPanelGrain: '#3b2315',
    ambientColor: 0xfff4e4,
    ambientIntensity: 0.88,
    envIntensity: 0.78,
    keyLightColor: 0xffe8c4,
    keyLightIntensity: 2.35,
    fillLightColor: 0xf2d9b8,
    fillLightIntensity: 0.88,
    rimLightColor: 0xffd79c,
    rimLightIntensity: 0.65,
    woodRoughness: 0.52,
  },
  'ivory-studio': {
    // Soft alabaster museum gallery studio look (preserved original Minimal look)
    background: 0xeae6de,
    woodBase: '#e3dcd0',
    woodGrain: '#d1c7b8',
    woodHighlight: '#f2ede4',
    backPanelBase: '#ebe7df',
    backPanelGrain: '#e2ddd3',
    ambientColor: 0xffffff,
    ambientIntensity: 0.88,
    envIntensity: 0.82,
    keyLightColor: 0xfffcf5,
    keyLightIntensity: 2.05,
    fillLightColor: 0xf0f4fa,
    fillLightIntensity: 0.72,
    rimLightColor: 0xffffff,
    rimLightIntensity: 0.32,
    woodRoughness: 0.76,
  },
  'bright-paper': {
    // High-clarity sunlit bright studio with crisp light birch & porcelain gallery backdrop
    background: 0xf8f9fb,
    woodBase: '#f1ece2',
    woodGrain: '#e2d9ca',
    woodHighlight: '#fdfbf7',
    backPanelBase: '#f8f9fb',
    backPanelGrain: '#eff1f5',
    ambientColor: 0xffffff,
    ambientIntensity: 1.08,
    envIntensity: 0.92,
    keyLightColor: 0xffffff,
    keyLightIntensity: 2.38,
    fillLightColor: 0xf2f7ff,
    fillLightIntensity: 0.92,
    rimLightColor: 0xffffff,
    rimLightIntensity: 0.48,
    woodRoughness: 0.72,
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
 * Generates a bright, crisp natural ivory paper surface texture for endpapers & blank pages.
 */
export function createPaperSurfaceTexture(
  label?: string
): THREE.CanvasTexture {
  const width = 640;
  const height = 900;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = '#faf8f2';
    ctx.fillRect(0, 0, width, height);

    for (let i = 0; i < 700; i++) {
      const x = (i * 197) % width;
      const y = (i * 313) % height;
      ctx.fillStyle =
        i % 2 === 0
          ? 'rgba(130, 112, 88, 0.035)'
          : 'rgba(255, 255, 255, 0.35)';
      ctx.fillRect(x, y, 2, 2);
    }

    if (label) {
      ctx.fillStyle = '#5a4e40';
      ctx.font = 'italic 26px "Cormorant Garamond", Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, width / 2, height / 2, width - 120);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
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

/**
 * Loads a cover Blob into a crisp high-anisotropy Three.js Texture with an authentic
 * pressed vertical French-joint hinge groove along the spine edge.
 */
export function loadCoverBlobTexture(
  blob: Blob,
  maxAnisotropy = 8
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

        // Pressed French-joint bookbinding hinge groove along the left edge
        const creaseW = Math.max(16, Math.round(canvas.width * 0.06));
        const crease = ctx.createLinearGradient(0, 0, creaseW, 0);
        crease.addColorStop(0, 'rgba(0, 0, 0, 0.34)');
        crease.addColorStop(0.32, 'rgba(255, 255, 255, 0.14)');
        crease.addColorStop(0.55, 'rgba(0, 0, 0, 0.28)');
        crease.addColorStop(0.76, 'rgba(255, 255, 255, 0.08)');
        crease.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = crease;
        ctx.fillRect(0, 0, creaseW, canvas.height);
      }

      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = maxAnisotropy;
      tex.generateMipmaps = true;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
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
 * 4-Tap Rotated-Grid Supersampling (RGSS) directly on pristine Mip 0 using screen-space
 * derivatives (dFdx / dFdy), combined with a real-time GPU Unsharp Mask and ink-preserving
 * paper luminosity curve driven live by Room Light and the active reading theme.
 */
export function applyRgssSharpTextShader(
  material: THREE.MeshStandardMaterial
): RgssSharpUniforms {
  const uniforms: RgssSharpUniforms = {
    uSharpen: { value: 0.52 },
    uPaperBright: { value: 0.03 },
    uInkDarken: { value: 0.48 },
  };

  material.customProgramCacheKey = () => 'foliora_rgss_4tap_sharp_v2';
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
        vec2 rgssDx = dFdx( vMapUv );
        vec2 rgssDy = dFdy( vMapUv );
        vec4 rgssCenter = texture2D( map, vMapUv );
        vec4 rgss0 = texture2D( map, vMapUv + rgssDx * 0.125 + rgssDy * 0.375 );
        vec4 rgss1 = texture2D( map, vMapUv - rgssDx * 0.125 - rgssDy * 0.375 );
        vec4 rgss2 = texture2D( map, vMapUv + rgssDx * 0.375 - rgssDy * 0.125 );
        vec4 rgss3 = texture2D( map, vMapUv - rgssDx * 0.375 + rgssDy * 0.125 );
        vec4 rgssAvg = ( rgss0 + rgss1 + rgss2 + rgss3 ) * 0.25;

        // Live GPU Unsharp Mask keeps small serif & Bengali strokes crisp without halo artifacts
        vec3 sharpCol = clamp( rgssAvg.rgb + ( rgssCenter.rgb - rgssAvg.rgb ) * uSharpen, 0.0, 1.0 );

        // Ink-preserving paper brightener & letterpress ink depth in linear color space
        float pageLuma = dot( sharpCol, vec3( 0.2126, 0.7152, 0.0722 ) );
        float inkMask = 1.0 - smoothstep( 0.08, 0.58, pageLuma );
        float paperMask = smoothstep( 0.52, 0.92, pageLuma );
        sharpCol = mix( sharpCol, pow( max( sharpCol, vec3( 0.0001 ) ), vec3( 1.0 + uInkDarken ) ), inkMask );
        sharpCol = clamp( sharpCol + vec3( uPaperBright * paperMask ), 0.0, 1.0 );

        diffuseColor *= vec4( sharpCol, rgssAvg.a );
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
