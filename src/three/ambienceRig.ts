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
    tagline: 'Bright crisp daylight & soft window sunbeams',
    recommendedWarmth: 0.04,
  },
  {
    id: 'lamp',
    label: 'Home Lamp',
    tagline: 'Warm crisp study desk spotlight',
    recommendedWarmth: 0.12,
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

function createWindowSunbeamTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.clearRect(0, 0, w, h);

    const sunGrad = ctx.createLinearGradient(0, 0, w * 0.92, h * 0.85);
    sunGrad.addColorStop(0, 'rgba(255, 250, 232, 0.30)');
    sunGrad.addColorStop(0.45, 'rgba(255, 246, 222, 0.16)');
    sunGrad.addColorStop(0.85, 'rgba(255, 242, 210, 0.04)');
    sunGrad.addColorStop(1, 'rgba(255, 242, 210, 0)');

    ctx.save();
    ctx.translate(w * 0.45, h * 0.45);
    ctx.rotate(-0.26);
    ctx.translate(-w * 0.45, -h * 0.45);

    ctx.fillStyle = sunGrad;
    const panes = [
      [24, 24, 200, 195],
      [248, 24, 200, 195],
      [24, 244, 200, 195],
      [248, 244, 200, 195],
    ];

    ctx.filter = 'blur(16px)';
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
 * Photorealistic Environment & Lighting Rig tuned for razor-sharp paper & ink contrast
 * across all 4 reading environments (Window Daylight, Home Lamp, Candlelight, Dark Room).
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

  private candleGroup = new THREE.Group();
  private candleLight: THREE.PointLight;
  private flameOuterMesh: THREE.Mesh;
  private flameInnerMesh: THREE.Mesh;
  private flameHaloSprite: THREE.Sprite;
  private candleDeskGlow: THREE.Mesh;

  private windowBeamMesh: THREE.Mesh;
  private windowBeamMat: THREE.MeshBasicMaterial;

  private mode: LightingMode = 'lamp';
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

    // 1. Focused Overhead Study / Night SpotLight
    this.lampTarget = new THREE.Object3D();
    this.lampTarget.position.set(0, 0, 0);
    this.scene.add(this.lampTarget);

    this.lampSpot = new THREE.SpotLight(
      0xffe9c8,
      1.85,
      18,
      Math.PI / 2.8,
      0.88,
      0.95
    );
    this.lampSpot.position.set(0.25, 1.35, 5.4);
    this.lampSpot.target = this.lampTarget;
    this.lampSpot.castShadow = false;
    this.scene.add(this.lampSpot);

    // 2. Sculpted 3D Beeswax Candle & Brass Dish + Animated Flickering Flame
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xc29348,
      roughness: 0.32,
      metalness: 0.76,
    });
    const waxMat = new THREE.MeshStandardMaterial({
      color: 0xf6e6c8,
      roughness: 0.72,
      metalness: 0.02,
      emissive: 0x6b380c,
      emissiveIntensity: 0.32,
    });
    const wickMat = new THREE.MeshBasicMaterial({ color: 0x1e130c });

    const dishGeo = new THREE.CylinderGeometry(0.26, 0.2, 0.052, 24);
    const pillarGeo = new THREE.CylinderGeometry(0.145, 0.155, 0.54, 22);
    const topCupGeo = new THREE.CylinderGeometry(0.125, 0.14, 0.04, 20);
    const wickGeo = new THREE.CylinderGeometry(0.01, 0.013, 0.072, 8);

    const dishMesh = new THREE.Mesh(dishGeo, brassMat);
    dishMesh.rotation.x = Math.PI / 2;
    dishMesh.position.z = 0.026;

    const pillarMesh = new THREE.Mesh(pillarGeo, waxMat);
    pillarMesh.rotation.x = Math.PI / 2;
    pillarMesh.position.z = 0.3;
    pillarMesh.castShadow = true;

    const topCupMesh = new THREE.Mesh(topCupGeo, waxMat);
    topCupMesh.rotation.x = Math.PI / 2;
    topCupMesh.position.z = 0.56;

    const wickMesh = new THREE.Mesh(wickGeo, wickMat);
    wickMesh.rotation.x = Math.PI / 2;
    wickMesh.position.z = 0.605;

    const flameOuterGeo = new THREE.ConeGeometry(0.064, 0.21, 16);
    flameOuterGeo.translate(0, 0.088, 0);
    const flameOuterMat = new THREE.MeshBasicMaterial({
      color: 0xffa030,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.flameOuterMesh = new THREE.Mesh(flameOuterGeo, flameOuterMat);
    this.flameOuterMesh.rotation.x = Math.PI / 2;
    this.flameOuterMesh.position.z = 0.63;

    const flameInnerGeo = new THREE.ConeGeometry(0.034, 0.125, 12);
    flameInnerGeo.translate(0, 0.052, 0);
    const flameInnerMat = new THREE.MeshBasicMaterial({
      color: 0xfff6d2,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
    });
    this.flameInnerMesh = new THREE.Mesh(flameInnerGeo, flameInnerMat);
    this.flameInnerMesh.rotation.x = Math.PI / 2;
    this.flameInnerMesh.position.z = 0.638;

    const haloTex = createRadialGlowTexture(
      'rgba(255, 242, 196, 0.85)',
      'rgba(255, 170, 62, 0.38)',
      'rgba(235, 108, 28, 0.10)'
    );
    const haloMat = new THREE.SpriteMaterial({
      map: haloTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.flameHaloSprite = new THREE.Sprite(haloMat);
    this.flameHaloSprite.position.set(0, 0, 0.74);
    this.flameHaloSprite.scale.set(1.08, 1.08, 1);

    const poolTex = createRadialGlowTexture(
      'rgba(255, 190, 96, 0.52)',
      'rgba(235, 130, 42, 0.20)',
      'rgba(170, 75, 20, 0.04)'
    );
    const poolGeo = new THREE.PlaneGeometry(3.0, 3.0);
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
      dishMesh,
      pillarMesh,
      topCupMesh,
      wickMesh,
      this.flameOuterMesh,
      this.flameInnerMesh,
      this.flameHaloSprite,
      this.candleDeskGlow,
      this.candleLight
    );
    this.candleGroup.visible = false;
    this.scene.add(this.candleGroup);

    // 3. Diagonal Window Sunlight Beam Gobo Plane
    const beamTex = createWindowSunbeamTexture();
    const beamGeo = new THREE.PlaneGeometry(11.5, 8.2);
    this.windowBeamMat = new THREE.MeshBasicMaterial({
      map: beamTex,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.windowBeamMesh = new THREE.Mesh(beamGeo, this.windowBeamMat);
    this.windowBeamMesh.position.set(-1.4, 0.4, -0.3);
    this.windowBeamMesh.visible = false;
    this.scene.add(this.windowBeamMesh);

    this.disposables.push(
      brassMat,
      waxMat,
      wickMat,
      dishGeo,
      pillarGeo,
      topCupGeo,
      wickGeo,
      flameOuterGeo,
      flameOuterMat,
      flameInnerGeo,
      flameInnerMat,
      haloTex,
      haloMat,
      poolTex,
      poolGeo,
      poolMat,
      beamTex,
      beamGeo,
      this.windowBeamMat
    );
  }

  public applyMode(
    mode: LightingMode,
    layoutMode: ReaderLayoutMode,
    pageW: number,
    roomLight: number,
    theme: ShelfTheme = this.theme
  ): void {
    this.mode = mode;
    this.roomLight = roomLight;
    this.theme = theme;

    if (layoutMode === 'single') {
      this.candleGroup.position.set(-pageW * 0.62, 1.2, -0.34);
      this.candleGroup.scale.setScalar(0.8);
    } else {
      this.candleGroup.position.set(-pageW - 0.52, 0.88, -0.34);
      this.candleGroup.scale.setScalar(0.95);
    }

    const isBrightStudio = theme === 'bright-paper';
    // roomLight=0 -> soft low light (0.45x), standard 0.72 -> balanced (~1.06x), 1.0 -> vivid bright (1.30x)
    const lightScale = 0.45 + roomLight * 0.85;
    const studioBoost = isBrightStudio ? 1.18 : 1.0;

    this.candleGroup.visible = mode === 'candle';
    this.windowBeamMesh.visible = mode === 'window';

    if (mode === 'window') {
      this.scene.background = new THREE.Color(
        isBrightStudio ? 0xf6f8fb : 0xe9e5dc
      );
      this.scene.environmentIntensity = 0.24 * lightScale * studioBoost;

      this.ambientLight.color.setHex(0xffffff);
      this.ambientLight.groundColor.setHex(
        isBrightStudio ? 0xe5e9f0 : 0xc8c0b2
      );
      this.ambientLight.intensity = 0.46 * lightScale * studioBoost;

      this.keyLight.color.setHex(isBrightStudio ? 0xffffff : 0xfffbf2);
      this.keyLight.position.set(-4.6, 3.2, 5.1);
      this.keyLight.intensity = 1.1 * lightScale * studioBoost;

      this.fillLight.color.setHex(isBrightStudio ? 0xf4f8ff : 0xebf2fc);
      this.fillLight.position.set(4.8, -1.0, 4.4);
      this.fillLight.intensity = (isBrightStudio ? 0.34 : 0.24) * lightScale;

      this.lampSpot.visible = false;

      // Clean porcelain / warm alabaster matte gallery tabletop
      this.deskMat.map = null;
      this.deskMat.color.setHex(isBrightStudio ? 0xf0f3f7 : 0xe2ded5);
      this.deskMat.roughness = 0.94;
      this.deskMat.needsUpdate = true;
    } else if (mode === 'candle') {
      this.scene.background = new THREE.Color(0x130b06);
      this.scene.environmentIntensity = 0.16 * lightScale;

      this.ambientLight.color.setHex(0xffd9a8);
      this.ambientLight.groundColor.setHex(0x1a0e07);
      this.ambientLight.intensity = 0.34 * lightScale;

      this.keyLight.color.setHex(0xffcf8e);
      this.keyLight.position.set(-3.2, 2.2, 5.4);
      this.keyLight.intensity = 0.82 * lightScale;

      this.fillLight.color.setHex(0xb88656);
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
      this.scene.background = new THREE.Color(0x0b0a0a);
      this.scene.environmentIntensity = 0.14 * lightScale;

      this.ambientLight.color.setHex(0xeae3d8);
      this.ambientLight.groundColor.setHex(0x0b0a0a);
      this.ambientLight.intensity = 0.26 * lightScale;

      this.keyLight.color.setHex(0xf4eee4);
      this.keyLight.position.set(0.4, 2.4, 6.2);
      this.keyLight.intensity = 0.72 * lightScale;

      this.fillLight.color.setHex(0x8894a4);
      this.fillLight.intensity = 0.16 * lightScale;

      this.lampSpot.visible = true;
      this.lampSpot.color.setHex(0xf7f0e4);
      this.lampSpot.position.set(0, 0.6, 5.0);
      this.lampSpot.intensity = 0.82 * lightScale;
      this.lampSpot.angle = Math.PI / 3.0;

      this.deskMat.map = this.deskWoodTex;
      this.deskMat.color.setHex(0x3a322d);
      this.deskMat.roughness = 0.86;
      this.deskMat.needsUpdate = true;
    } else {
      // 'lamp' — Home Study Lamp (or crisp luminous daylight desk when Bright Studio theme is active)
      this.scene.background = new THREE.Color(
        isBrightStudio ? 0xf3f5f8 : 0x21160f
      );
      this.scene.environmentIntensity = 0.24 * lightScale * studioBoost;

      this.ambientLight.color.setHex(isBrightStudio ? 0xffffff : 0xfff4e4);
      this.ambientLight.groundColor.setHex(
        isBrightStudio ? 0xe4e8ef : 0x2a1b12
      );
      this.ambientLight.intensity = 0.44 * lightScale * studioBoost;

      this.keyLight.color.setHex(isBrightStudio ? 0xffffff : 0xfff1d8);
      this.keyLight.position.set(1.6, 3.4, 6.4);
      this.keyLight.intensity = 0.86 * lightScale * studioBoost;

      this.fillLight.color.setHex(isBrightStudio ? 0xf2f7ff : 0xe6dfd4);
      this.fillLight.intensity = (isBrightStudio ? 0.34 : 0.22) * lightScale;

      this.lampSpot.visible = true;
      this.lampSpot.color.setHex(isBrightStudio ? 0xfffdf8 : 0xffe6be);
      this.lampSpot.position.set(0.25, 1.25, 5.2);
      this.lampSpot.intensity = 0.78 * lightScale * studioBoost;
      this.lampSpot.angle = Math.PI / 2.6;

      if (isBrightStudio) {
        this.deskMat.map = null;
        this.deskMat.color.setHex(0xedf0f5);
        this.deskMat.roughness = 0.92;
      } else {
        this.deskMat.map = this.deskWoodTex;
        this.deskMat.color.setHex(0xa88f78);
        this.deskMat.roughness = 0.82;
      }
      this.deskMat.needsUpdate = true;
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
        1 + f2 * 0.065,
        1 + flicker * 0.13,
        1 + f2 * 0.065
      );
      this.flameOuterMesh.rotation.z = f3 * 0.1;

      this.flameInnerMesh.scale.set(
        1 + f1 * 0.045,
        1 + flicker * 0.085,
        1 + f1 * 0.045
      );
      this.flameInnerMesh.rotation.z = f3 * 0.065;

      const haloScale = 1.08 + flicker * 0.1;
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
    this.scene.remove(this.candleGroup);
    this.scene.remove(this.windowBeamMesh);
    for (const item of this.disposables) {
      item.dispose();
    }
    this.disposables = [];
  }
}
