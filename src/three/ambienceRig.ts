import * as THREE from 'three';
import type { LightingMode, ShelfTheme } from '../types/book';
import type { ReaderLayoutMode } from './FlipbookScene';

export interface AmbiencePresetMeta {
  id: LightingMode;
  label: string;
  tagline: string;
  recommendedWarmth: number;
}

export const AMBIENCE_PRESETS: AmbiencePresetMeta[] = [
  {
    id: 'window',
    label: 'Window Daylight',
    tagline: 'Gentle front-window sun with soft nature leaf shadows',
    recommendedWarmth: 0.08,
  },
  {
    id: 'room',
    label: 'Room Light',
    tagline: 'Clean plain balanced room light for everyday reading',
    recommendedWarmth: 0.04,
  },
  {
    id: 'lamp',
    label: 'Home Lamp',
    tagline: 'Cozy warm golden overhead study spotlight',
    recommendedWarmth: 0.16,
  },
  {
    id: 'candle',
    label: 'Candlelight',
    tagline: 'Flickering 3D beeswax candle beside your book',
    recommendedWarmth: 0.28,
  },
  {
    id: 'dark',
    label: 'Dark Room',
    tagline: 'Low-glare midnight reading focus',
    recommendedWarmth: 0.22,
  },
];

function createRadialGlowTexture(
  innerColor: string,
  midColor: string,
  outerColor: string
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(
      size / 2,
      size / 2,
      4,
      size / 2,
      size / 2,
      size / 2
    );
    grad.addColorStop(0, innerColor);
    grad.addColorStop(0.28, midColor);
    grad.addColorStop(0.65, outerColor);
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Helper that draws soft organic tree-branch & botanical leaf silhouettes
 * for dappled morning window-daylight realism.
 */
function drawSoftFoliageSprig(
  ctx: CanvasRenderingContext2D,
  startX: number,
  startY: number,
  angle: number,
  length: number,
  leafPairs: number,
  leafScale: number
): void {
  ctx.save();
  ctx.translate(startX, startY);
  ctx.rotate(angle);

  // Slender curving twig
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(length * 0.5, -length * 0.08, length, length * 0.04);
  ctx.lineWidth = Math.max(3, leafScale * 0.18);
  ctx.lineCap = 'round';
  ctx.stroke();

  // Organic alternating leaves along the branch
  for (let i = 1; i <= leafPairs; i++) {
    const t = i / (leafPairs + 0.4);
    const bx = length * t;
    const by = -Math.sin(t * Math.PI) * length * 0.05;
    const size = leafScale * (1.12 - t * 0.34);

    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(side * (0.58 + (i % 2) * 0.18));
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(size * 0.48, side * size * 0.38, size, 0);
      ctx.quadraticCurveTo(size * 0.48, -side * size * 0.34, 0, 0);
      ctx.fill();
      ctx.restore();
    }
  }
  ctx.restore();
}

/**
 * Generates a realistic front-window daylight sunbeam gobo streaming from a window
 * directly in front of the reader: warm soft sunlight divided by a gentle perspective
 * window mullion frame with dappled botanical leaf silhouettes carved softly at the edges.
 */
function createFrontWindowSunTexture(): THREE.CanvasTexture {
  const w = 768;
  const h = 768;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.clearRect(0, 0, w, h);

    // Warm morning-sun gradient softly feathered at BOTH top & bottom so tall mobile screens never see a hard edge!
    const sunGrad = ctx.createLinearGradient(w * 0.5, 0, w * 0.5, h);
    sunGrad.addColorStop(0, 'rgba(255, 244, 214, 0)');
    sunGrad.addColorStop(0.11, 'rgba(255, 244, 214, 0.68)');
    sunGrad.addColorStop(0.4, 'rgba(255, 240, 206, 0.46)');
    sunGrad.addColorStop(0.76, 'rgba(255, 236, 196, 0.18)');
    sunGrad.addColorStop(1, 'rgba(255, 234, 190, 0)');

    ctx.save();
    ctx.filter = 'blur(28px)';
    ctx.fillStyle = sunGrad;

    // Wide front window panes gently fanning outward from the front sill toward the reader
    const panes: Array<Array<[number, number]>> = [
      // Top-left pane
      [
        [104, 48],
        [366, 48],
        [364, 344],
        [76, 344],
      ],
      // Top-right pane
      [
        [402, 48],
        [664, 48],
        [692, 344],
        [404, 344],
      ],
      // Lower-left pane
      [
        [72, 384],
        [364, 384],
        [360, 688],
        [44, 688],
      ],
      // Lower-right pane
      [
        [404, 384],
        [696, 384],
        [724, 688],
        [408, 688],
      ],
    ];

    for (const poly of panes) {
      ctx.beginPath();
      ctx.moveTo(poly[0][0], poly[0][1]);
      for (let i = 1; i < poly.length; i++) {
        ctx.lineTo(poly[i][0], poly[i][1]);
      }
      ctx.closePath();
      ctx.fill();
    }

    // Carve soft dappled foliage shadows out of the sunlit panes (upper-left & upper-right garden trees)
    ctx.globalCompositeOperation = 'destination-out';
    ctx.filter = 'blur(14px)';
    ctx.fillStyle = 'rgba(0, 0, 0, 0.58)';
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.52)';
    drawSoftFoliageSprig(ctx, 56, 56, 0.48, 300, 5, 58);
    drawSoftFoliageSprig(ctx, 28, 190, 0.34, 230, 4, 50);
    drawSoftFoliageSprig(ctx, 712, 62, Math.PI - 0.52, 280, 5, 56);
    drawSoftFoliageSprig(ctx, 736, 205, Math.PI - 0.32, 205, 4, 46);

    // Soft elliptical outer feather mask so zero straight plane boundaries ever appear on any aspect ratio
    ctx.globalCompositeOperation = 'destination-in';
    ctx.filter = 'none';
    const outerFade = ctx.createRadialGradient(
      w * 0.5,
      h * 0.44,
      w * 0.16,
      w * 0.5,
      h * 0.48,
      w * 0.5
    );
    outerFade.addColorStop(0, 'rgba(0, 0, 0, 1)');
    outerFade.addColorStop(0.66, 'rgba(0, 0, 0, 0.84)');
    outerFade.addColorStop(0.88, 'rgba(0, 0, 0, 0.28)');
    outerFade.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = outerFade;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates an organic corner-anchored garden tree-branch shadow texture
 * (pivoted naturally from the upper window corner like real foliage swaying outside
 * a sunlit window rather than a flat sliding overlay).
 */
function createWindowBranchShadowTexture(
  side: 'left' | 'right'
): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.filter = 'blur(9px)';

    // Soft sunlit outdoor shade tint (cool natural leaf shadow)
    ctx.fillStyle = 'rgba(34, 46, 32, 0.42)';
    ctx.strokeStyle = 'rgba(34, 46, 32, 0.36)';

    if (side === 'left') {
      // Main curving bough + delicate secondary twigs radiating from upper-left window corner (0, 0)
      drawSoftFoliageSprig(ctx, 8, 8, 0.48, 390, 6, 54);
      drawSoftFoliageSprig(ctx, 4, 58, 0.74, 310, 5, 48);
      drawSoftFoliageSprig(ctx, 46, 4, 0.24, 320, 5, 44);
    } else {
      // Independent opposing garden branch radiating from upper-right window corner (w, 0)
      drawSoftFoliageSprig(ctx, w - 8, 10, Math.PI - 0.52, 375, 6, 52);
      drawSoftFoliageSprig(ctx, w - 6, 62, Math.PI - 0.78, 295, 5, 46);
      drawSoftFoliageSprig(ctx, w - 48, 4, Math.PI - 0.25, 305, 5, 42);
    }

    // Softly feather ALL boundaries (including top edge on tall mobile screens!) so no straight plane line ever appears
    ctx.globalCompositeOperation = 'destination-in';
    const fade = ctx.createRadialGradient(
      side === 'left' ? w * 0.14 : w * 0.86,
      h * 0.14,
      28,
      side === 'left' ? w * 0.18 : w * 0.82,
      h * 0.18,
      w * 0.82
    );
    fade.addColorStop(0, 'rgba(0, 0, 0, 1)');
    fade.addColorStop(0.55, 'rgba(0, 0, 0, 0.72)');
    fade.addColorStop(0.84, 'rgba(0, 0, 0, 0.22)');
    fade.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, w, h);

    // Extra whisper-soft fade along the very top 14% edge so mobile portrait view above the book looks completely seamless
    const topFade = ctx.createLinearGradient(0, 0, 0, h * 0.18);
    topFade.addColorStop(0, 'rgba(0, 0, 0, 0)');
    topFade.addColorStop(1, 'rgba(0, 0, 0, 1)');
    ctx.fillStyle = topFade;
    ctx.fillRect(0, 0, w, h * 0.18);

    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a soft warm-edge vignette overlay for Home Lamp mode so the study desk
 * falls naturally into cozy evening shadow outside the focused overhead lamp pool.
 */
function createLampDeskVignetteTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(
      size * 0.52,
      size * 0.48,
      size * 0.18,
      size * 0.5,
      size * 0.5,
      size * 0.54
    );
    grad.addColorStop(0, 'rgba(255, 214, 148, 0.14)');
    grad.addColorStop(0.42, 'rgba(32, 18, 8, 0.08)');
    grad.addColorStop(0.76, 'rgba(18, 10, 5, 0.46)');
    grad.addColorStop(1, 'rgba(10, 5, 2, 0.72)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a vertical translucent subsurface-glow beeswax texture:
 * warm luminous honey-amber near the hot melted top rim fading naturally into
 * hand-poured creamy ivory beeswax down the pillar body.
 */
function createTranslucentWaxTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0.0, '#ffcb74');
    grad.addColorStop(0.18, '#f8d594');
    grad.addColorStop(0.42, '#f4e3be');
    grad.addColorStop(0.75, '#ecd9b2');
    grad.addColorStop(1.0, '#d8c096');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle organic horizontal hand-dipped wax layers
    for (let y = 0; y < h; y += 6) {
      ctx.fillStyle =
        y % 12 === 0
          ? 'rgba(255, 248, 232, 0.09)'
          : 'rgba(162, 118, 64, 0.07)';
      ctx.fillRect(0, y, w, 2);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Creates a smooth organic teardrop flame geometry via LatheGeometry.
 */
function createTeardropFlameGeometry(
  maxRadius: number,
  height: number,
  segments = 20
): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [];
  const steps = 16;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps; // 0 = bottom base, 1 = pointed tip
    const y = t * height;
    // Rounded bulb at bottom tapering smoothly into an organic slender tip
    const r =
      maxRadius *
      Math.pow(Math.sin(Math.pow(t, 0.62) * Math.PI), 0.92) *
      (1 - t * 0.28);
    pts.push(new THREE.Vector2(Math.max(0.0005, r), y));
  }
  return new THREE.LatheGeometry(pts, segments);
}

/**
 * Evaluates the uneven organic melted rim height offset around the candle top lip.
 */
function candleRimWave(theta: number): number {
  const baseWave =
    Math.sin(theta * 2 + 0.55) * 0.02 +
    Math.cos(theta * 3 - 0.85) * 0.014 +
    Math.sin(theta * 5 + 1.3) * 0.006;
  // Two natural melted pour-notches on the visible sides
  const d1 = Math.atan2(Math.sin(theta + 0.65), Math.cos(theta + 0.65));
  const d2 = Math.atan2(Math.sin(theta - 1.95), Math.cos(theta - 1.95));
  const notch =
    -0.028 * Math.exp(-(d1 * d1) / 0.22) - 0.022 * Math.exp(-(d2 * d2) / 0.28);
  return baseWave + notch;
}

/**
 * Builds a single organic, meandering, variable-thickness melted wax rivulet that pours
 * seamlessly off the uneven candle lip and swells into a glossy teardrop bead at its tip.
 */
function createOrganicWaxDripGeometry(
  baseAngle: number,
  length: number,
  baseWidth: number,
  wobblePhase: number,
  pillarRadius: number,
  startZ: number
): THREE.BufferGeometry {
  const lenSteps = 18;
  const radSegs = 10;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= lenSteps; i++) {
    const t = i / lenSteps;
    const z = startZ - t * length;
    const meander =
      Math.sin(t * Math.PI * 1.55 + wobblePhase) * 0.068 * Math.pow(t, 0.85);
    const angle = baseAngle + meander;

    // Taper smoothly down the stream, then swell into a lush rounded droplet bead before closing
    let profile = 0.82 - Math.sin(t * Math.PI * 0.78) * 0.24;
    if (t < 0.14) {
      // Wide melted lip transition at top
      const k = 1 - t / 0.14;
      profile += k * 0.45;
    }
    if (t > 0.72) {
      // Heavy bulbous wax droplet tip
      const u = (t - 0.72) / 0.28;
      profile = 0.72 + Math.sin(u * Math.PI) * 0.78;
      if (t >= 0.999) profile = 0.02;
    }

    const halfArcW = baseWidth * profile;
    const thickness = baseWidth * 0.78 * profile;

    const nx = Math.cos(angle);
    const ny = Math.sin(angle);
    const tx = -ny;
    const ty = nx;
    const cx = nx * (pillarRadius - 0.002);
    const cy = ny * (pillarRadius - 0.002);

    for (let j = 0; j <= radSegs; j++) {
      const phi = (j / radSegs) * Math.PI * 2;
      // Flatten inner side flush into pillar wall; round outer side like viscous liquid wax
      const localOut = Math.cos(phi);
      const localTan = Math.sin(phi);
      const outOffset =
        localOut > 0 ? localOut * thickness : localOut * thickness * 0.25;
      const tanOffset = localTan * halfArcW;

      positions.push(
        cx + nx * outOffset + tx * tanOffset,
        cy + ny * outOffset + ty * tanOffset,
        z
      );
    }
  }

  const stride = radSegs + 1;
  for (let i = 0; i < lenSteps; i++) {
    for (let j = 0; j < radSegs; j++) {
      const a = i * stride + j;
      const b = a + 1;
      const c = (i + 1) * stride + j;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a small organic solidified wax pool at the foot of the freestanding pillar candle
 * (replaces the brass plate so the pure candle sits cleanly on the wooden desk).
 */
function createMeltedBaseWaxPuddleGeometry(
  innerRadius: number
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const pts = 40;
  for (let i = 0; i <= pts; i++) {
    const theta = (i / pts) * Math.PI * 2;
    const r =
      innerRadius +
      0.026 +
      Math.sin(theta * 3 + 0.7) * 0.014 +
      Math.cos(theta * 5 - 0.4) * 0.008 +
      Math.sin(theta * 2 - 1.2) * 0.011;
    const x = Math.cos(theta) * r;
    const y = Math.sin(theta) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.008,
    bevelEnabled: true,
    bevelSegments: 3,
    steps: 1,
    bevelSize: 0.009,
    bevelThickness: 0.006,
  });
  geo.computeVertexNormals();
  return geo;
}

/**
 * Photorealistic Environment & Lighting Rig tuned for razor-sharp paper & ink contrast
 * across all 4 reading environments (Window Daylight, Home Lamp, Candlelight, Dark Room)
 * and 3 distinct theme personalities (Warm Wood = Dark, Ivory Studio = Medium, Bright Studio = Bright & Focused).
 */
export class AmbienceRig {
  private scene: THREE.Scene;
  private deskMat: THREE.MeshStandardMaterial;
  private deskWoodTex: THREE.CanvasTexture;
  private ambientLight: THREE.HemisphereLight;
  private keyLight: THREE.DirectionalLight;
  private fillLight: THREE.DirectionalLight;

  private lampSpot: THREE.SpotLight;
  private lampTarget: THREE.Object3D;
  private lampVignetteMesh: THREE.Mesh;
  private lampVignetteMat: THREE.MeshBasicMaterial;

  private candleGroup = new THREE.Group();
  private candleLight: THREE.PointLight;
  private flameOuterMesh: THREE.Mesh;
  private flameInnerMesh: THREE.Mesh;
  private flameBlueMesh: THREE.Mesh;
  private flameHaloSprite: THREE.Sprite;
  private candleDeskGlow: THREE.Mesh;

  private windowSunDeskMesh: THREE.Mesh;
  private windowSunDeskMat: THREE.MeshBasicMaterial;
  private windowPageBeamMesh: THREE.Mesh;
  private windowPageBeamMat: THREE.MeshBasicMaterial;
  private windowBranchLeftPivot = new THREE.Group();
  private windowBranchRightPivot = new THREE.Group();
  private windowBranchLeftMat: THREE.MeshBasicMaterial;
  private windowBranchRightMat: THREE.MeshBasicMaterial;

  private mode: LightingMode = 'room';
  private roomLight = 0.72;
  private theme: ShelfTheme = 'warm-wooden';
  private baseWindowDeskOpacity = 0.72;
  private baseWindowPageOpacity = 0.12;
  private baseWindowSpotIntensity = 0.78;
  private windowDeskBaseY = 0.85;
  private windowPageBeamBaseY = 0.12;
  private windowBranchBaseScale = 1.0;
  private disposables: Array<{ dispose: () => void }> = [];

  constructor(
    scene: THREE.Scene,
    deskMat: THREE.MeshStandardMaterial,
    deskWoodTex: THREE.CanvasTexture,
    ambientLight: THREE.HemisphereLight,
    keyLight: THREE.DirectionalLight,
    fillLight: THREE.DirectionalLight
  ) {
    this.scene = scene;
    this.deskMat = deskMat;
    this.deskWoodTex = deskWoodTex;
    this.ambientLight = ambientLight;
    this.keyLight = keyLight;
    this.fillLight = fillLight;

    // 1. Focused Overhead Warm Study / Night SpotLight
    this.lampTarget = new THREE.Object3D();
    this.lampTarget.position.set(0, 0, 0);
    this.scene.add(this.lampTarget);

    this.lampSpot = new THREE.SpotLight(
      0xffd598,
      2.1,
      18,
      Math.PI / 3.6,
      0.8,
      0.95
    );
    this.lampSpot.position.set(1.35, 1.95, 4.9);
    this.lampSpot.target = this.lampTarget;
    this.lampSpot.castShadow = false;
    this.scene.add(this.lampSpot);

    // Soft cozy desk vignette overlay for Home Lamp mode (makes overhead pool unmistakably warm & intimate)
    const lampVigTex = createLampDeskVignetteTexture();
    const lampVigGeo = new THREE.PlaneGeometry(16, 12);
    this.lampVignetteMat = new THREE.MeshBasicMaterial({
      map: lampVigTex,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    this.lampVignetteMesh = new THREE.Mesh(lampVigGeo, this.lampVignetteMat);
    this.lampVignetteMesh.position.set(0, 0, -0.39);
    this.lampVignetteMesh.visible = false;
    this.scene.add(this.lampVignetteMesh);

    // 2. Pure Freestanding Hand-Poured Beeswax Candle with Lively Flowing Melted Wax (no brass plate!)
    const waxTex = createTranslucentWaxTexture();
    const waxMat = new THREE.MeshStandardMaterial({
      map: waxTex,
      color: 0xffffff,
      roughness: 0.48,
      metalness: 0.02,
      emissive: 0x944f12,
      emissiveIntensity: 0.36,
    });
    const meltedPoolMat = new THREE.MeshStandardMaterial({
      color: 0xffd78e,
      roughness: 0.12,
      metalness: 0.04,
      emissive: 0xcf6e18,
      emissiveIntensity: 0.56,
    });
    const dripMat = new THREE.MeshStandardMaterial({
      color: 0xfae7c4,
      roughness: 0.22,
      metalness: 0.02,
      emissive: 0x874810,
      emissiveIntensity: 0.3,
    });
    const baseWaxMat = new THREE.MeshStandardMaterial({
      color: 0xebd7b2,
      roughness: 0.36,
      metalness: 0.02,
      emissive: 0x5c300a,
      emissiveIntensity: 0.16,
    });
    const wickMat = new THREE.MeshStandardMaterial({
      color: 0x1a120d,
      roughness: 0.95,
    });
    const emberMat = new THREE.MeshBasicMaterial({ color: 0xff5a18 });

    // Small organic solidified melted-wax puddle right on the desk at the candle foot (no plate!)
    const basePuddleGeo = createMeltedBaseWaxPuddleGeometry(0.148);
    const basePuddleMesh = new THREE.Mesh(basePuddleGeo, baseWaxMat);
    basePuddleMesh.position.z = 0.002;
    basePuddleMesh.receiveShadow = true;

    // Hand-poured beeswax pillar with organically sculpted uneven wavy melted top rim
    const pillarPts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.15, 0.0),
      new THREE.Vector2(0.148, 0.18),
      new THREE.Vector2(0.144, 0.38),
      new THREE.Vector2(0.139, 0.54),
      new THREE.Vector2(0.133, 0.595),
      new THREE.Vector2(0.118, 0.618),
      new THREE.Vector2(0.098, 0.602),
      new THREE.Vector2(0.074, 0.562),
      new THREE.Vector2(0.0, 0.552),
    ];
    const pillarGeo = new THREE.LatheGeometry(pillarPts, 42);
    pillarGeo.rotateX(Math.PI / 2);

    // Sculpt the upper wax lip organically with natural uneven melting waves & pour notches
    const pAttr = pillarGeo.attributes.position;
    for (let i = 0; i < pAttr.count; i++) {
      const vx = pAttr.getX(i);
      const vy = pAttr.getY(i);
      const vz = pAttr.getZ(i);
      const r = Math.hypot(vx, vy);
      if (vz > 0.42 && r > 0.04) {
        const theta = Math.atan2(vy, vx);
        const hBlend = Math.min(1, (vz - 0.42) / 0.14);
        const rBlend = Math.min(1, (r - 0.04) / 0.07);
        const wave = candleRimWave(theta);
        pAttr.setZ(i, vz + wave * hBlend * rBlend);
      }
    }
    pAttr.needsUpdate = true;
    pillarGeo.computeVertexNormals();

    const pillarMesh = new THREE.Mesh(pillarGeo, waxMat);
    pillarMesh.castShadow = true;
    pillarMesh.receiveShadow = true;

    // Glossy pool of glowing liquid wax resting inside the top crater
    const waxPoolGeo = new THREE.CircleGeometry(0.094, 24);
    const waxPoolMesh = new THREE.Mesh(waxPoolGeo, meltedPoolMat);
    waxPoolMesh.position.z = 0.572;

    // Lively flowing organic melted wax rivulets pouring off the wavy lip down the pillar
    const dripDefs = [
      { angle: -0.62, len: 0.34, width: 0.017, phase: 0.4 },
      { angle: -0.32, len: 0.19, width: 0.013, phase: 2.1 },
      { angle: 0.25, len: 0.28, width: 0.015, phase: 1.2 },
      { angle: 0.92, len: 0.16, width: 0.012, phase: 3.5 },
      { angle: 1.65, len: 0.31, width: 0.016, phase: 0.8 },
      { angle: 2.28, len: 0.22, width: 0.014, phase: 4.1 },
      { angle: -2.02, len: 0.37, width: 0.018, phase: 1.7 },
      { angle: -1.38, len: 0.14, width: 0.012, phase: 2.8 },
    ];
    const dripGroup = new THREE.Group();
    const dripGeos: THREE.BufferGeometry[] = [];
    for (const d of dripDefs) {
      const startZ = 0.595 + candleRimWave(d.angle) * 0.9;
      const dGeo = createOrganicWaxDripGeometry(
        d.angle,
        d.len,
        d.width,
        d.phase,
        0.14,
        startZ
      );
      dripGeos.push(dGeo);
      const dripMesh = new THREE.Mesh(dGeo, dripMat);
      dripMesh.castShadow = true;
      dripGroup.add(dripMesh);
    }

    // Slightly curved braided charred wick + tiny glowing ember tip
    const wickCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0.568),
      new THREE.Vector3(0.004, 0.002, 0.615),
      new THREE.Vector3(0.014, 0.005, 0.652),
    ]);
    const wickGeo = new THREE.TubeGeometry(wickCurve, 10, 0.0085, 8, false);
    const wickMesh = new THREE.Mesh(wickGeo, wickMat);

    const emberGeo = new THREE.SphereGeometry(0.011, 10, 8);
    const emberMesh = new THREE.Mesh(emberGeo, emberMat);
    emberMesh.position.set(0.014, 0.005, 0.654);

    // Multi-layered realistic teardrop flame (Blue combustion cup + Incandescent core + Luminous amber outer tongue)
    const flameOuterGeo = createTeardropFlameGeometry(0.062, 0.27, 20);
    const flameOuterMat = new THREE.MeshBasicMaterial({
      color: 0xff8c1a,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.flameOuterMesh = new THREE.Mesh(flameOuterGeo, flameOuterMat);
    this.flameOuterMesh.rotation.x = Math.PI / 2 - 0.36;
    this.flameOuterMesh.position.set(0.012, 0.018, 0.642);

    const flameInnerGeo = createTeardropFlameGeometry(0.032, 0.16, 16);
    const flameInnerMat = new THREE.MeshBasicMaterial({
      color: 0xfff6d4,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
    });
    this.flameInnerMesh = new THREE.Mesh(flameInnerGeo, flameInnerMat);
    this.flameInnerMesh.rotation.x = Math.PI / 2 - 0.36;
    this.flameInnerMesh.position.set(0.012, 0.016, 0.654);

    const flameBlueGeo = createTeardropFlameGeometry(0.03, 0.058, 14);
    const flameBlueMat = new THREE.MeshBasicMaterial({
      color: 0x3b8bff,
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.flameBlueMesh = new THREE.Mesh(flameBlueGeo, flameBlueMat);
    this.flameBlueMesh.rotation.x = Math.PI / 2 - 0.34;
    this.flameBlueMesh.position.set(0.012, 0.008, 0.636);

    const haloTex = createRadialGlowTexture(
      'rgba(255, 232, 174, 0.52)',
      'rgba(255, 158, 48, 0.30)',
      'rgba(235, 98, 22, 0.08)'
    );
    const haloMat = new THREE.SpriteMaterial({
      map: haloTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.flameHaloSprite = new THREE.Sprite(haloMat);
    this.flameHaloSprite.position.set(0.012, 0.03, 0.76);
    this.flameHaloSprite.scale.set(1.12, 1.12, 1);

    const poolTex = createRadialGlowTexture(
      'rgba(255, 188, 92, 0.54)',
      'rgba(235, 126, 38, 0.22)',
      'rgba(170, 72, 18, 0.04)'
    );
    const poolGeo = new THREE.PlaneGeometry(3.2, 3.2);
    const poolMat = new THREE.MeshBasicMaterial({
      map: poolTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.candleDeskGlow = new THREE.Mesh(poolGeo, poolMat);
    this.candleDeskGlow.position.z = 0.008;

    this.candleLight = new THREE.PointLight(0xffb45c, 3.4, 13, 1.15);
    this.candleLight.position.set(0.14, -0.06, 1.28);
    this.candleLight.castShadow = false;

    this.candleGroup.add(
      basePuddleMesh,
      pillarMesh,
      waxPoolMesh,
      dripGroup,
      wickMesh,
      emberMesh,
      this.flameBlueMesh,
      this.flameOuterMesh,
      this.flameInnerMesh,
      this.flameHaloSprite,
      this.candleDeskGlow,
      this.candleLight
    );
    this.candleGroup.visible = false;
    this.scene.add(this.candleGroup);

    // 3. Realistic Front-Window Daylight: sunlit front window panes + gentle botanical leaf shadows
    const frontSunTex = createFrontWindowSunTexture();
    const warmDeskGeo = new THREE.PlaneGeometry(13.2, 9.6);
    this.windowSunDeskMat = new THREE.MeshBasicMaterial({
      map: frontSunTex,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.windowSunDeskMesh = new THREE.Mesh(warmDeskGeo, this.windowSunDeskMat);
    this.windowSunDeskMesh.position.set(0, 0.85, -0.35);
    this.windowSunDeskMesh.visible = false;
    this.scene.add(this.windowSunDeskMesh);

    const pageBeamGeo = new THREE.PlaneGeometry(5.0, 3.3);
    this.windowPageBeamMat = new THREE.MeshBasicMaterial({
      map: frontSunTex,
      transparent: true,
      opacity: 0.13,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.windowPageBeamMesh = new THREE.Mesh(pageBeamGeo, this.windowPageBeamMat);
    this.windowPageBeamMesh.position.set(0, 0.12, 0.28);
    this.windowPageBeamMesh.visible = false;
    this.scene.add(this.windowPageBeamMesh);

    // Dual independent corner-anchored garden branch shadow planes (pivoted like real trees outside a window!)
    const leftBranchTex = createWindowBranchShadowTexture('left');
    const leftBranchGeo = new THREE.PlaneGeometry(3.15, 2.75);
    // Offset geometry so local origin (0, 0) sits right at the upper-left corner pivot!
    leftBranchGeo.translate(3.15 / 2, -2.75 / 2, 0);
    this.windowBranchLeftMat = new THREE.MeshBasicMaterial({
      map: leftBranchTex,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    });
    const leftBranchMesh = new THREE.Mesh(
      leftBranchGeo,
      this.windowBranchLeftMat
    );
    this.windowBranchLeftPivot.position.set(-2.45, 1.72, 0.29);
    this.windowBranchLeftPivot.add(leftBranchMesh);
    this.windowBranchLeftPivot.visible = false;
    this.scene.add(this.windowBranchLeftPivot);

    const rightBranchTex = createWindowBranchShadowTexture('right');
    const rightBranchGeo = new THREE.PlaneGeometry(3.05, 2.65);
    // Offset geometry so local origin (0, 0) sits right at the upper-right corner pivot!
    rightBranchGeo.translate(-3.05 / 2, -2.65 / 2, 0);
    this.windowBranchRightMat = new THREE.MeshBasicMaterial({
      map: rightBranchTex,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    });
    const rightBranchMesh = new THREE.Mesh(
      rightBranchGeo,
      this.windowBranchRightMat
    );
    this.windowBranchRightPivot.position.set(2.45, 1.75, 0.295);
    this.windowBranchRightPivot.add(rightBranchMesh);
    this.windowBranchRightPivot.visible = false;
    this.scene.add(this.windowBranchRightPivot);

    this.disposables.push(
      lampVigTex,
      lampVigGeo,
      this.lampVignetteMat,
      waxTex,
      waxMat,
      meltedPoolMat,
      dripMat,
      baseWaxMat,
      wickMat,
      emberMat,
      basePuddleGeo,
      pillarGeo,
      waxPoolGeo,
      ...dripGeos,
      wickGeo,
      emberGeo,
      flameOuterGeo,
      flameOuterMat,
      flameInnerGeo,
      flameInnerMat,
      flameBlueGeo,
      flameBlueMat,
      haloTex,
      haloMat,
      poolTex,
      poolGeo,
      poolMat,
      frontSunTex,
      warmDeskGeo,
      this.windowSunDeskMat,
      pageBeamGeo,
      this.windowPageBeamMat,
      leftBranchTex,
      leftBranchGeo,
      this.windowBranchLeftMat,
      rightBranchTex,
      rightBranchGeo,
      this.windowBranchRightMat
    );
  }

  public applyMode(
    mode: LightingMode,
    layoutMode: ReaderLayoutMode,
    pageW: number,
    roomLight: number,
    theme: ShelfTheme = this.theme,
    pageH = 2.94
  ): void {
    this.mode = mode;
    this.roomLight = roomLight;
    this.theme = theme;

    // Desktop spread: candle sits cleanly to the left of the overhanging cover with a clear wooden gap; Mobile portrait: candle neatly above book!
    if (layoutMode === 'single') {
      this.candleGroup.position.set(-0.06, pageH * 0.5 + 0.34, -0.415);
      this.candleGroup.scale.setScalar(0.76);
    } else {
      this.candleGroup.position.set(-pageW - 0.68, 0.22, -0.415);
      this.candleGroup.scale.setScalar(0.86);
    }

    const lightScale = 0.46 + roomLight * 0.84;

    this.candleGroup.visible = mode === 'candle';
    this.windowSunDeskMesh.visible = mode === 'window';
    this.windowPageBeamMesh.visible = mode === 'window';
    this.windowBranchLeftPivot.visible = mode === 'window';
    this.windowBranchRightPivot.visible = mode === 'window';
    this.lampVignetteMesh.visible = mode === 'lamp';

    // Adapt Window Daylight proportions cleanly for tall mobile portrait vs wide desktop spread
    if (layoutMode === 'single') {
      this.windowDeskBaseY = 0.95;
      this.windowPageBeamBaseY = 0.08;
      this.windowBranchBaseScale = 0.68;
      this.windowSunDeskMesh.scale.set(0.68, 1.08, 1);
      this.windowSunDeskMesh.position.set(0, this.windowDeskBaseY, -0.35);
      this.windowPageBeamMesh.scale.set(
        (pageW * 1.48) / 5.0,
        (pageH * 1.28) / 3.3,
        1
      );
      this.windowPageBeamMesh.position.set(0, this.windowPageBeamBaseY, 0.28);
      const mobileAnchorX = pageW * 0.66;
      const mobileAnchorY = pageH * 0.66;
      this.windowBranchLeftPivot.position.set(-mobileAnchorX, mobileAnchorY, 0.29);
      this.windowBranchRightPivot.position.set(mobileAnchorX, mobileAnchorY + 0.05, 0.295);
      this.windowBranchLeftPivot.scale.setScalar(this.windowBranchBaseScale);
      this.windowBranchRightPivot.scale.setScalar(this.windowBranchBaseScale);
    } else {
      this.windowDeskBaseY = 0.85;
      this.windowPageBeamBaseY = 0.12;
      this.windowBranchBaseScale = 1.0;
      this.windowSunDeskMesh.scale.set(1, 1, 1);
      this.windowSunDeskMesh.position.set(0, this.windowDeskBaseY, -0.35);
      this.windowPageBeamMesh.scale.set(1, 1, 1);
      this.windowPageBeamMesh.position.set(0, this.windowPageBeamBaseY, 0.28);
      const anchorX = pageW * 1.18;
      const anchorY = pageH * 0.58;
      this.windowBranchLeftPivot.position.set(-anchorX, anchorY, 0.29);
      this.windowBranchRightPivot.position.set(anchorX, anchorY + 0.04, 0.295);
      this.windowBranchLeftPivot.scale.setScalar(1);
      this.windowBranchRightPivot.scale.setScalar(1);
    }

    if (mode === 'room') {
      // ROOM LIGHT: Clean, plain, even room lighting (exact brightness & crisp text, zero window spot patches!)
      if (theme === 'warm-wooden') {
        this.scene.background = new THREE.Color(0x2e1f15);
        this.deskMat.map = this.deskWoodTex;
        this.deskMat.color.setHex(0x6e4e36);
        this.deskMat.roughness = 0.8;
        this.ambientLight.groundColor.setHex(0x463020);
      } else if (theme === 'ivory-studio') {
        this.scene.background = new THREE.Color(0xc4b8a5);
        this.deskMat.map = null;
        this.deskMat.color.setHex(0xb7aa95);
        this.deskMat.roughness = 0.94;
        this.ambientLight.groundColor.setHex(0xa89b87);
      } else {
        this.scene.background = new THREE.Color(0xc8d2de);
        this.deskMat.map = null;
        this.deskMat.color.setHex(0xbfc9d6);
        this.deskMat.roughness = 0.92;
        this.ambientLight.groundColor.setHex(0xb4c0ce);
      }
      this.deskMat.needsUpdate = true;

      const themeBoost =
        theme === 'bright-paper' ? 1.15 : theme === 'ivory-studio' ? 1.03 : 0.96;

      this.scene.environmentIntensity = 0.25 * lightScale * themeBoost;

      this.ambientLight.color.setHex(0xf4f9ff);
      this.ambientLight.intensity = 0.52 * lightScale * themeBoost;

      this.keyLight.color.setHex(0xfafcff);
      this.keyLight.position.set(-1.6, 3.2, 5.4);
      this.keyLight.intensity = 1.18 * lightScale * themeBoost;

      this.fillLight.color.setHex(0xd8e8ff);
      this.fillLight.position.set(3.8, -0.6, 4.8);
      this.fillLight.intensity = 0.36 * lightScale;

      this.lampSpot.visible = false;
    } else if (mode === 'window') {
      // WINDOW DAYLIGHT: Silky 60fps front-window morning sun + independently swaying corner garden leaf shadows!
      if (theme === 'warm-wooden') {
        this.scene.background = new THREE.Color(0x3a2719);
        this.deskMat.map = this.deskWoodTex;
        this.deskMat.color.setHex(0x845e3e);
        this.deskMat.roughness = 0.78;
        this.ambientLight.groundColor.setHex(0x523924);
        this.baseWindowDeskOpacity = 0.72;
        this.baseWindowPageOpacity = 0.12;
        this.windowBranchLeftMat.opacity = 0.38;
        this.windowBranchRightMat.opacity = 0.33;
      } else if (theme === 'ivory-studio') {
        this.scene.background = new THREE.Color(0xd2c4ae);
        this.deskMat.map = null;
        this.deskMat.color.setHex(0xc8b89f);
        this.deskMat.roughness = 0.92;
        this.ambientLight.groundColor.setHex(0xb5a48c);
        this.baseWindowDeskOpacity = 0.8;
        this.baseWindowPageOpacity = 0.13;
        this.windowBranchLeftMat.opacity = 0.32;
        this.windowBranchRightMat.opacity = 0.28;
      } else {
        this.scene.background = new THREE.Color(0xd3dce4);
        this.deskMat.map = null;
        this.deskMat.color.setHex(0xc9d2db);
        this.deskMat.roughness = 0.9;
        this.ambientLight.groundColor.setHex(0xbec8d2);
        this.baseWindowDeskOpacity = 0.84;
        this.baseWindowPageOpacity = 0.12;
        this.windowBranchLeftMat.opacity = 0.28;
        this.windowBranchRightMat.opacity = 0.24;
      }
      this.windowSunDeskMat.opacity = this.baseWindowDeskOpacity;
      this.windowPageBeamMat.opacity = this.baseWindowPageOpacity;
      this.deskMat.needsUpdate = true;

      const themeBoost =
        theme === 'bright-paper' ? 1.12 : theme === 'ivory-studio' ? 1.04 : 0.98;

      this.scene.environmentIntensity = 0.24 * lightScale * themeBoost;

      // Soft natural daytime sky hemisphere + warm sunlit sill bounce
      this.ambientLight.color.setHex(0xfff7ea);
      this.ambientLight.intensity = 0.46 * lightScale * themeBoost;

      // Gentle daytime sunlight streaming from the front/upper-front window ahead of the book
      this.keyLight.color.setHex(0xfff1d6);
      this.keyLight.position.set(0.55, 5.4, 4.4);
      this.keyLight.intensity = 1.24 * lightScale * themeBoost;

      // Soft cool outdoor sky fill from the opposite front edge
      this.fillLight.color.setHex(0xcce2ff);
      this.fillLight.position.set(-2.4, -2.4, 4.6);
      this.fillLight.intensity = 0.34 * lightScale;

      // Subtle warm front-window sunlight pool grazing the upper desk & book
      this.baseWindowSpotIntensity = 0.78 * lightScale * themeBoost;
      this.lampSpot.visible = true;
      this.lampSpot.color.setHex(0xffefd0);
      this.lampSpot.position.set(0.15, 3.6, 4.2);
      this.lampSpot.intensity = this.baseWindowSpotIntensity;
      this.lampSpot.angle = Math.PI / 2.3;
      this.lampSpot.penumbra = 0.92;
    } else if (mode === 'candle') {
      // CANDLELIGHT: Exact beloved warm flickering candlelight ambience
      this.scene.background = new THREE.Color(0x130b06);
      this.scene.environmentIntensity = 0.16 * lightScale;

      this.ambientLight.color.setHex(0xffd9a8);
      this.ambientLight.groundColor.setHex(0x1a0e07);
      this.ambientLight.intensity = 0.34 * lightScale;

      this.keyLight.color.setHex(0xffcf8e);
      this.keyLight.position.set(-3.2, 2.2, 5.4);
      this.keyLight.intensity = 0.82 * lightScale;

      this.fillLight.color.setHex(0xb88656);
      this.fillLight.position.set(4.4, -1.2, 4.6);
      this.fillLight.intensity = 0.2 * lightScale;

      this.lampSpot.visible = true;
      this.lampSpot.color.setHex(0xffd49a);
      this.lampSpot.position.set(-1.3, 0.85, 5.0);
      this.lampSpot.intensity = 0.68 * lightScale;
      this.lampSpot.angle = Math.PI / 2.4;

      this.deskMat.map = this.deskWoodTex;
      this.deskMat.color.setHex(0x7c5a42);
      this.deskMat.roughness = 0.82;
      this.deskMat.needsUpdate = true;
    } else if (mode === 'dark') {
      // DARK ROOM: Calm low-glare midnight reading focus
      this.scene.background = new THREE.Color(0x0b0a0c);
      this.scene.environmentIntensity = 0.14 * lightScale;

      this.ambientLight.color.setHex(0xe8e2d8);
      this.ambientLight.groundColor.setHex(0x0b0a0c);
      this.ambientLight.intensity = 0.25 * lightScale;

      this.keyLight.color.setHex(0xf4eee4);
      this.keyLight.position.set(0.4, 2.4, 6.2);
      this.keyLight.intensity = 0.72 * lightScale;

      this.fillLight.color.setHex(0x8894a4);
      this.fillLight.position.set(4.2, -1.2, 4.6);
      this.fillLight.intensity = 0.16 * lightScale;

      this.lampSpot.visible = true;
      this.lampSpot.color.setHex(0xf7f0e4);
      this.lampSpot.position.set(0, 0.6, 5.0);
      this.lampSpot.intensity = 0.82 * lightScale;
      this.lampSpot.angle = Math.PI / 3.0;

      this.deskMat.map = this.deskWoodTex;
      this.deskMat.color.setHex(0x362f2b);
      this.deskMat.roughness = 0.86;
      this.deskMat.needsUpdate = true;
    } else {
      // HOME LAMP: Unmistakably cozy warm tungsten desk spotlight from upper-right + shadowed outer desk!
      // Distinct per theme (Deep Mahogany Desk / Medium Warm Linen Desk / Soft Cool Slate Study Desk)
      if (theme === 'warm-wooden') {
        this.scene.background = new THREE.Color(0x160e09);
        this.deskMat.map = this.deskWoodTex;
        this.deskMat.color.setHex(0x5c3c26);
        this.deskMat.roughness = 0.78;
        this.ambientLight.groundColor.setHex(0x1c1008);
        this.lampVignetteMat.opacity = 0.92;
      } else if (theme === 'ivory-studio') {
        this.scene.background = new THREE.Color(0x635547);
        this.deskMat.map = null;
        this.deskMat.color.setHex(0x9b8b76);
        this.deskMat.roughness = 0.92;
        this.ambientLight.groundColor.setHex(0x4b3f33);
        this.lampVignetteMat.opacity = 0.78;
      } else {
        // 'bright-paper' — Crisp focused evening desk study (softer cool-slate desk + warm golden lamp pool on bright book!)
        this.scene.background = new THREE.Color(0x85909f);
        this.deskMat.map = null;
        this.deskMat.color.setHex(0x9ea8b6);
        this.deskMat.roughness = 0.9;
        this.ambientLight.groundColor.setHex(0x6a7482);
        this.lampVignetteMat.opacity = 0.68;
      }
      this.deskMat.needsUpdate = true;

      const themeBoost =
        theme === 'bright-paper' ? 1.12 : theme === 'ivory-studio' ? 1.02 : 0.98;

      this.scene.environmentIntensity = 0.16 * lightScale * themeBoost;

      // Low warm ambient so the focused desk lamp cone stands out dramatically
      this.ambientLight.color.setHex(0xffe0b2);
      this.ambientLight.intensity = 0.28 * lightScale * themeBoost;

      // Warm tungsten key from upper-right (opposite direction to Window Daylight!)
      this.keyLight.color.setHex(0xffd79a);
      this.keyLight.position.set(3.4, 3.8, 5.2);
      this.keyLight.intensity = 0.72 * lightScale * themeBoost;

      // Subtle warm amber fill
      this.fillLight.color.setHex(0xd4a974);
      this.fillLight.position.set(-4.2, -1.6, 4.2);
      this.fillLight.intensity = 0.14 * lightScale;

      // Focused golden tungsten study lamp spotlight pooling right onto the open pages
      this.lampSpot.visible = true;
      this.lampSpot.color.setHex(0xffd288);
      this.lampSpot.position.set(1.25, 1.85, 4.65);
      this.lampSpot.intensity = 2.15 * lightScale * themeBoost;
      this.lampSpot.angle = Math.PI / 3.5;
      this.lampSpot.penumbra = 0.76;
    }
  }

  private lastCandleTick = 0;

  public update(elapsedSec: number): boolean {
    if (this.mode === 'candle') {
      // Smooth ~24fps organic candle flicker (cinematic & battery-friendly)
      if (elapsedSec - this.lastCandleTick < 0.04) {
        return true;
      }
      this.lastCandleTick = elapsedSec;

      const f1 = Math.sin(elapsedSec * 6.4);
      const f2 = Math.sin(elapsedSec * 11.8 + 1.4);
      const f3 = Math.cos(elapsedSec * 3.8 + 0.6);
      const flicker = 0.5 * f1 + 0.3 * f2 + 0.2 * f3;

      const lightScale = 0.55 + this.roomLight * 0.7;
      this.candleLight.intensity = (3.1 + flicker * 0.45) * lightScale;
      this.candleLight.position.x = 0.14 + f3 * 0.032;
      this.candleLight.position.y = -0.06 + f1 * 0.022;

      this.flameOuterMesh.scale.set(
        1 + f2 * 0.06,
        1 + flicker * 0.14,
        1 + f2 * 0.06
      );
      this.flameOuterMesh.rotation.z = f3 * 0.095;

      this.flameInnerMesh.scale.set(
        1 + f1 * 0.042,
        1 + flicker * 0.09,
        1 + f1 * 0.042
      );
      this.flameInnerMesh.rotation.z = f3 * 0.06;

      this.flameBlueMesh.scale.set(
        1 + f2 * 0.03,
        1 + f1 * 0.05,
        1 + f2 * 0.03
      );

      const haloScale = 1.16 + flicker * 0.11;
      this.flameHaloSprite.scale.set(haloScale, haloScale, 1);

      this.keyLight.intensity = (0.88 + flicker * 0.06) * lightScale;
      return true;
    }

    if (this.mode === 'window') {
      // Silky 60fps organic outdoor wind gusts: calm -> gentle breeze -> soft leaf flutter -> calm!
      const gustEnvelope =
        0.55 + 0.45 * Math.sin(elapsedSec * 0.23) * Math.cos(elapsedSec * 0.13 + 0.7);

      // Left garden bough: slow primary sway + delicate twig flutter around its upper-left corner pivot
      const bs = this.windowBranchBaseScale;
      const leftRot =
        (Math.sin(elapsedSec * 0.48) * 0.048 +
          Math.sin(elapsedSec * 1.18 + 0.6) * 0.014 +
          Math.cos(elapsedSec * 1.92) * 0.005) *
        gustEnvelope;
      const leftFlutter = 1 + Math.sin(elapsedSec * 1.45 + 0.4) * 0.012 * gustEnvelope;
      this.windowBranchLeftPivot.rotation.z = leftRot;
      this.windowBranchLeftPivot.scale.set(
        bs * leftFlutter,
        bs * (1 - (leftFlutter - 1) * 0.5),
        1
      );

      // Right garden bough: independent phase & frequency so branches sway organically, never robotically
      const rightRot =
        (Math.cos(elapsedSec * 0.41 + 1.4) * 0.044 +
          Math.sin(elapsedSec * 1.04 + 2.1) * 0.013 +
          Math.sin(elapsedSec * 1.78 + 0.9) * 0.004) *
        gustEnvelope;
      const rightFlutter = 1 + Math.cos(elapsedSec * 1.32 + 1.8) * 0.011 * gustEnvelope;
      this.windowBranchRightPivot.rotation.z = rightRot;
      this.windowBranchRightPivot.scale.set(
        bs * rightFlutter,
        bs * (1 - (rightFlutter - 1) * 0.5),
        1
      );

      // Smooth continuous morning sunlight shimmer & subtle sunlit breeze drift
      const sunDriftX = Math.sin(elapsedSec * 0.28) * 0.055;
      const sunDriftY = Math.cos(elapsedSec * 0.22 + 0.5) * 0.032;
      const sunBreath =
        0.5 * Math.sin(elapsedSec * 0.34) +
        0.3 * Math.cos(elapsedSec * 0.58 + 1.2) +
        0.2 * Math.sin(elapsedSec * 0.17);

      this.windowSunDeskMesh.position.set(
        sunDriftX,
        this.windowDeskBaseY + sunDriftY,
        -0.35
      );
      this.windowSunDeskMat.opacity =
        this.baseWindowDeskOpacity * (0.94 + sunBreath * 0.075);

      this.windowPageBeamMesh.position.set(
        sunDriftX * 0.7,
        this.windowPageBeamBaseY + sunDriftY * 0.7,
        0.28
      );
      this.windowPageBeamMat.opacity =
        this.baseWindowPageOpacity * (0.92 + sunBreath * 0.11);

      this.lampSpot.intensity =
        this.baseWindowSpotIntensity * (0.95 + sunBreath * 0.055);

      return true;
    }

    // Room Light, Home Lamp, and Dark Room are static when idle -> 0% idle GPU usage!
    return false;
  }

  public dispose(): void {
    this.scene.remove(this.lampTarget);
    this.scene.remove(this.lampSpot);
    this.scene.remove(this.lampVignetteMesh);
    this.scene.remove(this.candleGroup);
    this.scene.remove(this.windowSunDeskMesh);
    this.scene.remove(this.windowPageBeamMesh);
    this.scene.remove(this.windowBranchLeftPivot);
    this.scene.remove(this.windowBranchRightPivot);
    for (const item of this.disposables) {
      item.dispose();
    }
    this.disposables = [];
  }
}
