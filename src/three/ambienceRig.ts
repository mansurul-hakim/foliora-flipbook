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
    id: 'room',
    label: 'Room Light',
    tagline: 'Clean balanced ambient room light for daily reading',
    recommendedWarmth: 0.04,
  },
  {
    id: 'window',
    label: 'Window Daylight',
    tagline: 'Gentle daytime sunbeams falling through a side window',
    recommendedWarmth: 0.1,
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
 * Generates a realistic warm-daytime multi-pane window sunbeam gobo with angled
 * mullion shadows and soft golden morning sun falling diagonally from a side window.
 */
function createWindowSunbeamTexture(warmSun = false): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.clearRect(0, 0, w, h);

    const sunGrad = ctx.createLinearGradient(0, 0, w * 0.96, h * 0.88);
    if (warmSun) {
      sunGrad.addColorStop(0, 'rgba(255, 240, 200, 0.78)');
      sunGrad.addColorStop(0.45, 'rgba(255, 232, 185, 0.44)');
      sunGrad.addColorStop(0.84, 'rgba(255, 224, 170, 0.14)');
      sunGrad.addColorStop(1, 'rgba(255, 224, 170, 0)');
    } else {
      sunGrad.addColorStop(0, 'rgba(255, 253, 244, 0.56)');
      sunGrad.addColorStop(0.42, 'rgba(250, 252, 255, 0.30)');
      sunGrad.addColorStop(0.82, 'rgba(242, 248, 255, 0.08)');
      sunGrad.addColorStop(1, 'rgba(242, 248, 255, 0)');
    }

    ctx.save();
    ctx.translate(w * 0.46, h * 0.46);
    ctx.rotate(warmSun ? -0.36 : -0.28);
    ctx.translate(-w * 0.46, -h * 0.46);

    ctx.fillStyle = sunGrad;
    const panes = [
      [14, 14, 198, 194],
      [252, 14, 198, 194],
      [14, 248, 198, 194],
      [252, 248, 198, 194],
    ];

    ctx.filter = warmSun ? 'blur(10px)' : 'blur(14px)';
    for (const [x, y, pw, ph] of panes) {
      ctx.fillRect(x, y, pw, ph);
    }
    ctx.filter = 'none';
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

  private windowBeamMesh: THREE.Mesh;
  private windowBeamMat: THREE.MeshBasicMaterial;
  private windowSunDeskMesh: THREE.Mesh;
  private windowSunDeskMat: THREE.MeshBasicMaterial;
  private windowPageBeamMesh: THREE.Mesh;
  private windowPageBeamMat: THREE.MeshBasicMaterial;

  private mode: LightingMode = 'room';
  private roomLight = 0.72;
  private theme: ShelfTheme = 'warm-wooden';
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

    // 3. Soft Room Light ambient beam plane (exact previous lighting preserved for Room Light mode)
    const beamTex = createWindowSunbeamTexture(false);
    const beamGeo = new THREE.PlaneGeometry(12.2, 8.8);
    this.windowBeamMat = new THREE.MeshBasicMaterial({
      map: beamTex,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.windowBeamMesh = new THREE.Mesh(beamGeo, this.windowBeamMat);
    this.windowBeamMesh.position.set(-1.7, 0.45, -0.34);
    this.windowBeamMesh.visible = false;
    this.scene.add(this.windowBeamMesh);

    // 4. Realistic Sunlit Window Daylight: warm multi-pane sunbeam across desk + subtle grazing sun-shaft over upper-left book corner
    const warmSunTex = createWindowSunbeamTexture(true);
    const warmDeskGeo = new THREE.PlaneGeometry(13.0, 9.4);
    this.windowSunDeskMat = new THREE.MeshBasicMaterial({
      map: warmSunTex,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.windowSunDeskMesh = new THREE.Mesh(warmDeskGeo, this.windowSunDeskMat);
    this.windowSunDeskMesh.position.set(-1.35, 0.55, -0.35);
    this.windowSunDeskMesh.visible = false;
    this.scene.add(this.windowSunDeskMesh);

    const pageBeamGeo = new THREE.PlaneGeometry(7.2, 5.4);
    this.windowPageBeamMat = new THREE.MeshBasicMaterial({
      map: warmSunTex,
      transparent: true,
      opacity: 0.14,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.windowPageBeamMesh = new THREE.Mesh(pageBeamGeo, this.windowPageBeamMat);
    this.windowPageBeamMesh.position.set(-0.95, 0.48, 0.3);
    this.windowPageBeamMesh.visible = false;
    this.scene.add(this.windowPageBeamMesh);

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
      beamTex,
      beamGeo,
      this.windowBeamMat,
      warmSunTex,
      warmDeskGeo,
      this.windowSunDeskMat,
      pageBeamGeo,
      this.windowPageBeamMat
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

    // Desktop spread: candle cleanly to the left of the book; Mobile portrait: candle cleanly ABOVE the book!
    if (layoutMode === 'single') {
      this.candleGroup.position.set(-0.18, pageH * 0.5 + 0.52, -0.415);
      this.candleGroup.scale.setScalar(0.86);
    } else {
      this.candleGroup.position.set(-pageW - 0.56, 0.36, -0.415);
      this.candleGroup.scale.setScalar(0.96);
    }

    const lightScale = 0.46 + roomLight * 0.84;

    this.candleGroup.visible = mode === 'candle';
    this.windowBeamMesh.visible = mode === 'room';
    this.windowSunDeskMesh.visible = mode === 'window';
    this.windowPageBeamMesh.visible = mode === 'window';
    this.lampVignetteMesh.visible = mode === 'lamp';

    if (mode === 'room') {
      // ROOM LIGHT: Exact preserved crisp balanced daylight (unchanged from previous Window Daylight!)
      if (theme === 'warm-wooden') {
        this.scene.background = new THREE.Color(0x2e1f15);
        this.deskMat.map = this.deskWoodTex;
        this.deskMat.color.setHex(0x6e4e36);
        this.deskMat.roughness = 0.8;
        this.ambientLight.groundColor.setHex(0x463020);
        this.windowBeamMat.opacity = 0.52;
      } else if (theme === 'ivory-studio') {
        this.scene.background = new THREE.Color(0xc4b8a5);
        this.deskMat.map = null;
        this.deskMat.color.setHex(0xb7aa95);
        this.deskMat.roughness = 0.94;
        this.ambientLight.groundColor.setHex(0xa89b87);
        this.windowBeamMat.opacity = 0.72;
      } else {
        this.scene.background = new THREE.Color(0xc8d2de);
        this.deskMat.map = null;
        this.deskMat.color.setHex(0xbfc9d6);
        this.deskMat.roughness = 0.92;
        this.ambientLight.groundColor.setHex(0xb4c0ce);
        this.windowBeamMat.opacity = 0.84;
      }
      this.deskMat.needsUpdate = true;

      const themeBoost =
        theme === 'bright-paper' ? 1.15 : theme === 'ivory-studio' ? 1.03 : 0.96;

      this.scene.environmentIntensity = 0.25 * lightScale * themeBoost;

      this.ambientLight.color.setHex(0xf4f9ff);
      this.ambientLight.intensity = 0.5 * lightScale * themeBoost;

      this.keyLight.color.setHex(0xfafcff);
      this.keyLight.position.set(-5.8, 3.6, 4.7);
      this.keyLight.intensity = 1.18 * lightScale * themeBoost;

      this.fillLight.color.setHex(0xd8e8ff);
      this.fillLight.position.set(5.2, -0.8, 4.4);
      this.fillLight.intensity = 0.34 * lightScale;

      this.lampSpot.visible = false;
    } else if (mode === 'window') {
      // WINDOW DAYLIGHT: Realistic daytime sunlit window — gentle golden-white morning sun streaming diagonally across the book!
      if (theme === 'warm-wooden') {
        this.scene.background = new THREE.Color(0x3a2617);
        this.deskMat.map = this.deskWoodTex;
        this.deskMat.color.setHex(0x886240);
        this.deskMat.roughness = 0.78;
        this.ambientLight.groundColor.setHex(0x523924);
        this.windowSunDeskMat.opacity = 0.72;
        this.windowPageBeamMat.opacity = 0.13;
      } else if (theme === 'ivory-studio') {
        this.scene.background = new THREE.Color(0xd2c4ae);
        this.deskMat.map = null;
        this.deskMat.color.setHex(0xc8b89f);
        this.deskMat.roughness = 0.92;
        this.ambientLight.groundColor.setHex(0xb5a48c);
        this.windowSunDeskMat.opacity = 0.85;
        this.windowPageBeamMat.opacity = 0.14;
      } else {
        this.scene.background = new THREE.Color(0xd3dce4);
        this.deskMat.map = null;
        this.deskMat.color.setHex(0xc9d2db);
        this.deskMat.roughness = 0.9;
        this.ambientLight.groundColor.setHex(0xbec8d2);
        this.windowSunDeskMat.opacity = 0.9;
        this.windowPageBeamMat.opacity = 0.13;
      }
      this.deskMat.needsUpdate = true;

      const themeBoost =
        theme === 'bright-paper' ? 1.12 : theme === 'ivory-studio' ? 1.04 : 0.98;

      this.scene.environmentIntensity = 0.24 * lightScale * themeBoost;

      // Natural daytime sky hemisphere + warm sunlit floor bounce
      this.ambientLight.color.setHex(0xfff6e5);
      this.ambientLight.intensity = 0.42 * lightScale * themeBoost;

      // Low-angle diagonal warm natural morning sun from the side window
      this.keyLight.color.setHex(0xffeed0);
      this.keyLight.position.set(-6.8, 4.4, 3.8);
      this.keyLight.intensity = 1.32 * lightScale * themeBoost;

      // Cool blue outdoor sky fill bouncing from the shadowed opposite side
      this.fillLight.color.setHex(0xc8dfff);
      this.fillLight.position.set(5.6, -1.2, 4.2);
      this.fillLight.intensity = 0.36 * lightScale;

      // Soft warm sun-patch spotlight casting a gentle sunlit window glow onto the left/center spread
      this.lampSpot.visible = true;
      this.lampSpot.color.setHex(0xffe9be);
      this.lampSpot.position.set(-3.2, 2.5, 4.4);
      this.lampSpot.intensity = 0.95 * lightScale * themeBoost;
      this.lampSpot.angle = Math.PI / 2.6;
      this.lampSpot.penumbra = 0.88;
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

    // Window Daylight, Home Lamp, and Dark Room are static when idle -> 0% idle GPU usage!
    return false;
  }

  public dispose(): void {
    this.scene.remove(this.lampTarget);
    this.scene.remove(this.lampSpot);
    this.scene.remove(this.lampVignetteMesh);
    this.scene.remove(this.candleGroup);
    this.scene.remove(this.windowBeamMesh);
    this.scene.remove(this.windowSunDeskMesh);
    this.scene.remove(this.windowPageBeamMesh);
    for (const item of this.disposables) {
      item.dispose();
    }
    this.disposables = [];
  }
}
