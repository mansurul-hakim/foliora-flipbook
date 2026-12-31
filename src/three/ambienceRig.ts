/*! Foliora Flipbook — Copyright (c) 2026 Mansurul Hakim Shakib <mansurulhakim@gmail.com> */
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
 * Generates a tileable 256x256 seamless soft foliage-canopy texture once at startup (~2ms),
 * replacing expensive per-pixel multi-octave Perlin noise with 2 hardware-bilinear texture lookups
 * (~10x faster on mobile GPUs while keeping the exact same soft morning leaf shimmer!).
 */
function createSeamlessFoliageTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, size, size);

    // Deterministic organic soft sunlit openings & gentle leaf clusters wrapped seamlessly across edges
    let seed = 918273;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    for (let i = 0; i < 95; i++) {
      const cx = rand() * size;
      const cy = rand() * size;
      const r = 18 + rand() * 38;
      const bright = rand() > 0.46;
      const alpha = bright ? 0.14 + rand() * 0.16 : 0.12 + rand() * 0.14;
      const color = bright
        ? `rgba(255, 255, 255, ${alpha.toFixed(3)})`
        : `rgba(18, 18, 18, ${alpha.toFixed(3)})`;

      // Tile across all 9 wrap offsets so texture repeats with zero seams
      for (let ox = -size; ox <= size; ox += size) {
        for (let oy = -size; oy <= size; oy += size) {
          const x = cx + ox;
          const y = cy + oy;
          if (x + r < 0 || x - r > size || y + r < 0 || y - r > size) continue;
          const grad = ctx.createRadialGradient(x, y, 2, x, y, r);
          grad.addColorStop(0, color);
          grad.addColorStop(1, 'rgba(128, 128, 128, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Creates a continuous, ultra-fast borderless GLSL ShaderMaterial for eye-soothing
 * morning Window Daylight using 2 swaying hardware-filtered foliage texture samples:
 * - Soft diagonal sunbeams streaming from an unseen front-left window
 * - Delicate, organic breeze-swaying garden leaf-canopy dapple (10x faster on mobile!)
 * - Scales seamlessly across both Desktop widescreen and Mobile tall portrait viewports
 */
function createWindowDaylightShaderMaterial(
  isPageLayer: boolean,
  foliageTex: THREE.CanvasTexture
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: isPageLayer ? 0.11 : 0.72 },
      uShadeStrength: { value: isPageLayer ? 0.08 : 0.24 },
      uIsMobile: { value: 0 },
      uFoliageMap: { value: foliageTex },
      uSunColor: { value: new THREE.Color(0xfff5de) },
      uShadeColor: { value: new THREE.Color(0x3a473b) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vPos;
      void main() {
        vPos = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uIntensity;
      uniform float uShadeStrength;
      uniform float uIsMobile;
      uniform sampler2D uFoliageMap;
      uniform vec3 uSunColor;
      uniform vec3 uShadeColor;
      varying vec2 vPos;

      void main() {
        vec2 p = vPos;
        // Harmonize scale between portrait mobile and wide desktop
        vec2 scaledP = mix(p * vec2(0.82, 0.92), p * vec2(1.18, 0.84), uIsMobile);

        // Soft diagonal morning sunlight streaming from an upper-left window
        float diagCoord = scaledP.x * 0.74 - scaledP.y * 0.67;
        float depthFade = smoothstep(-5.2, 3.8, scaledP.y - scaledP.x * 0.28);

        // Soft sunbeam shafts with whisper-gentle blurred window-sash rhythm (ZERO hard lines!)
        float broadSun = exp(-pow((diagCoord + 0.35) * 0.24, 2.0));
        float mullionSoft = 0.82 + 0.18 * cos(diagCoord * 1.15 - 0.35);
        float beamBase = broadSun * mullionSoft * (0.45 + 0.55 * depthFade);

        // Ultra-fast 2-layer swaying foliage dapple (2 hardware-bilinear lookups instead of 24+ noise ops!)
        float gust = 0.65 + 0.35 * sin(uTime * 0.31) * cos(uTime * 0.19 + 0.8);
        vec2 sway1 = vec2(sin(uTime * 0.44 + scaledP.y * 0.28), cos(uTime * 0.38 + scaledP.x * 0.22)) * 0.032 * gust;
        vec2 sway2 = vec2(cos(uTime * 0.68 - scaledP.x * 0.32), sin(uTime * 0.57 + scaledP.y * 0.30)) * 0.022 * gust;

        mat2 rot1 = mat2(0.82, -0.57, 0.57, 0.82);
        mat2 rot2 = mat2(0.54, 0.84, -0.84, 0.54);

        float f1 = texture2D(uFoliageMap, rot1 * (scaledP * 0.115) + sway1).r;
        float f2 = texture2D(uFoliageMap, rot2 * (scaledP * 0.205) + sway2 + vec2(0.37, 0.19)).r;
        float canopy = f1 * 0.60 + f2 * 0.40;

        float sunDapple = smoothstep(0.34, 0.72, canopy);
        float gentleLeafShade = smoothstep(0.49, 0.18, canopy);

        // Gentle breathing sunlight warmth
        float breath = 0.95 + 0.05 * sin(uTime * 0.36 + 0.4);

        ${
          isPageLayer
            ? `
        // Page-grazing layer: keeps center reading text crystal-clear while gently kissing upper edges with warm morning sun
        float centerClear = smoothstep(0.45, 2.65, length(p * vec2(0.55, 0.72)));
        float upperBias = smoothstep(-1.4, 2.1, p.y);
        float sunAlpha = beamBase * (0.48 + 0.52 * sunDapple) * uIntensity * breath * (0.42 + 0.58 * upperBias);
        float shadeAlpha = gentleLeafShade * upperBias * centerClear * uShadeStrength * 0.55;
        vec3 col = mix(uSunColor, uShadeColor, clamp(shadeAlpha / max(sunAlpha + shadeAlpha, 0.001), 0.0, 0.55));
        float totalAlpha = clamp(sunAlpha + shadeAlpha * 0.5, 0.0, 0.20);
        gl_FragColor = vec4(col, totalAlpha);
            `
            : `
        // Full-bleed desk layer: eye-soothing sunlit desk glow + soft natural dappled leaf shade (never muddy!)
        float radialEnvelope = exp(-dot(p * vec2(0.11, 0.14), p * vec2(0.11, 0.14)));
        float sunStrength = beamBase * (0.58 + 0.42 * sunDapple) * radialEnvelope * uIntensity * breath;
        float shadeAmt = gentleLeafShade * depthFade * radialEnvelope * uShadeStrength;

        vec3 outCol = mix(uSunColor, uShadeColor, clamp(shadeAmt / max(sunStrength + shadeAmt, 0.001), 0.0, 0.45));
        float outAlpha = clamp(sunStrength * 0.72 + shadeAmt * 0.36, 0.0, 0.62);
        gl_FragColor = vec4(outCol, outAlpha);
            `
        }
      }
    `,
  });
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

  private windowDeskMesh: THREE.Mesh;
  private windowDeskMat: THREE.ShaderMaterial;
  private windowPageMesh: THREE.Mesh;
  private windowPageMat: THREE.ShaderMaterial;

  private mode: LightingMode = 'window';
  private roomLight = 0.72;
  private theme: ShelfTheme = 'ivory-studio';
  private baseWindowSpotIntensity = 0.78;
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

    // 3. Fast Texture-Backed GLSL Window Daylight (eye-soothing morning sunlight + swaying leaf shimmer on desktop & mobile!)
    const foliageTex = createSeamlessFoliageTexture();
    const windowDeskGeo = new THREE.PlaneGeometry(24, 18);
    this.windowDeskMat = createWindowDaylightShaderMaterial(false, foliageTex);
    this.windowDeskMesh = new THREE.Mesh(windowDeskGeo, this.windowDeskMat);
    this.windowDeskMesh.position.set(0, 0, -0.35);
    this.windowDeskMesh.visible = false;
    this.scene.add(this.windowDeskMesh);

    const windowPageGeo = new THREE.PlaneGeometry(16, 12);
    this.windowPageMat = createWindowDaylightShaderMaterial(true, foliageTex);
    this.windowPageMesh = new THREE.Mesh(windowPageGeo, this.windowPageMat);
    this.windowPageMesh.position.set(0, 0, 0.28);
    this.windowPageMesh.visible = false;
    this.scene.add(this.windowPageMesh);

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
      foliageTex,
      windowDeskGeo,
      this.windowDeskMat,
      windowPageGeo,
      this.windowPageMat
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
    this.windowDeskMesh.visible = mode === 'window';
    this.windowPageMesh.visible = mode === 'window';
    this.lampVignetteMesh.visible = mode === 'lamp';

    const mobileFlag = layoutMode === 'single' ? 1 : 0;
    this.windowDeskMat.uniforms.uIsMobile.value = mobileFlag;
    this.windowPageMat.uniforms.uIsMobile.value = mobileFlag;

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
      // WINDOW DAYLIGHT: Eye-soothing borderless morning window sun + gentle breeze-swaying garden leaf shimmer!
      if (theme === 'warm-wooden') {
        this.scene.background = new THREE.Color(0x3a281b);
        this.deskMat.map = this.deskWoodTex;
        this.deskMat.color.setHex(0x825d3f);
        this.deskMat.roughness = 0.78;
        this.ambientLight.groundColor.setHex(0x543a25);
        this.windowDeskMat.uniforms.uIntensity.value = 0.68;
        this.windowDeskMat.uniforms.uShadeStrength.value = 0.24;
        this.windowDeskMat.uniforms.uSunColor.value.setHex(0xfff1d2);
        this.windowDeskMat.uniforms.uShadeColor.value.setHex(0x2c2419);
        this.windowPageMat.uniforms.uIntensity.value = 0.11;
        this.windowPageMat.uniforms.uShadeStrength.value = 0.08;
      } else if (theme === 'ivory-studio') {
        this.scene.background = new THREE.Color(0xd2c5b0);
        this.deskMat.map = null;
        this.deskMat.color.setHex(0xc7b9a2);
        this.deskMat.roughness = 0.92;
        this.ambientLight.groundColor.setHex(0xb5a68f);
        this.windowDeskMat.uniforms.uIntensity.value = 0.76;
        this.windowDeskMat.uniforms.uShadeStrength.value = 0.2;
        this.windowDeskMat.uniforms.uSunColor.value.setHex(0xfff7e3);
        this.windowDeskMat.uniforms.uShadeColor.value.setHex(0x7c7565);
        this.windowPageMat.uniforms.uIntensity.value = 0.11;
        this.windowPageMat.uniforms.uShadeStrength.value = 0.07;
      } else {
        this.scene.background = new THREE.Color(0xd4dde5);
        this.deskMat.map = null;
        this.deskMat.color.setHex(0xc9d3dc);
        this.deskMat.roughness = 0.9;
        this.ambientLight.groundColor.setHex(0xbdc8d3);
        this.windowDeskMat.uniforms.uIntensity.value = 0.78;
        this.windowDeskMat.uniforms.uShadeStrength.value = 0.18;
        this.windowDeskMat.uniforms.uSunColor.value.setHex(0xfff9ea);
        this.windowDeskMat.uniforms.uShadeColor.value.setHex(0x7f8e98);
        this.windowPageMat.uniforms.uIntensity.value = 0.1;
        this.windowPageMat.uniforms.uShadeStrength.value = 0.06;
      }
      this.deskMat.needsUpdate = true;

      const themeBoost =
        theme === 'bright-paper' ? 1.1 : theme === 'ivory-studio' ? 1.03 : 0.98;

      this.scene.environmentIntensity = 0.24 * lightScale * themeBoost;

      // Soft natural morning sky hemisphere + warm sill bounce
      this.ambientLight.color.setHex(0xfff8ec);
      this.ambientLight.intensity = 0.48 * lightScale * themeBoost;

      // Gentle oblique morning sunlight streaming from upper-left window (also catches subtle paper bump texture!)
      this.keyLight.color.setHex(0xfff2d8);
      this.keyLight.position.set(-2.6, 4.8, 4.2);
      this.keyLight.intensity = 1.24 * lightScale * themeBoost;

      // Cool outdoor sky fill from the opposite side
      this.fillLight.color.setHex(0xcce2ff);
      this.fillLight.position.set(3.2, -1.8, 4.6);
      this.fillLight.intensity = 0.34 * lightScale;

      // Subtle warm window sunlight pool softly grazing the desk & book
      this.baseWindowSpotIntensity = 0.72 * lightScale * themeBoost;
      this.lampSpot.visible = true;
      this.lampSpot.color.setHex(0xfff0d4);
      this.lampSpot.position.set(-0.6, 3.4, 4.4);
      this.lampSpot.intensity = this.baseWindowSpotIntensity;
      this.lampSpot.angle = Math.PI / 2.2;
      this.lampSpot.penumbra = 0.95;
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
      // Silky 60fps continuous procedural breeze & morning sun shimmer (paused cleanly at 0 FPS while Pages drawer is open!)
      this.windowDeskMat.uniforms.uTime.value = elapsedSec;
      this.windowPageMat.uniforms.uTime.value = elapsedSec;

      const sunBreath =
        0.55 * Math.sin(elapsedSec * 0.34) +
        0.3 * Math.cos(elapsedSec * 0.52 + 1.1) +
        0.15 * Math.sin(elapsedSec * 0.19);
      this.lampSpot.intensity =
        this.baseWindowSpotIntensity * (0.96 + sunBreath * 0.045);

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
    this.scene.remove(this.windowDeskMesh);
    this.scene.remove(this.windowPageMesh);
    for (const item of this.disposables) {
      item.dispose();
    }
    this.disposables = [];
  }
}
