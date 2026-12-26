import * as THREE from 'three';
import type { LightingMode } from '../types/book';
import type { ReaderLayoutMode } from './FlipbookScene';

export interface AmbiencePresetMeta {
  id: LightingMode;
  label: string;
  tagline: string;
  recommendedWarmth: number;
}

export const AMBIENCE_PRESETS: AmbiencePresetMeta[] = [
  {
    id: 'candle',
    label: 'Candlelight',
    tagline: 'Flickering warm flame beside your book',
    recommendedWarmth: 0.48,
  },
  {
    id: 'window',
    label: 'Window Daylight',
    tagline: 'Soft natural sunlight from the side',
    recommendedWarmth: 0.12,
  },
  {
    id: 'lamp',
    label: 'Home Lamp',
    tagline: 'Cozy focused study desk spotlight',
    recommendedWarmth: 0.28,
  },
  {
    id: 'dark',
    label: 'Dark Room',
    tagline: 'Low-glare night reading focus',
    recommendedWarmth: 0.38,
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
 * Generates a soft diagonal sunlit window-pane beam texture projected across the reading desk.
 */
function createWindowSunbeamTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.clearRect(0, 0, w, h);

    // Diagonal window light gradient fading softly across the desk
    const sunGrad = ctx.createLinearGradient(0, 0, w * 0.92, h * 0.85);
    sunGrad.addColorStop(0, 'rgba(255, 248, 224, 0.36)');
    sunGrad.addColorStop(0.45, 'rgba(255, 243, 212, 0.22)');
    sunGrad.addColorStop(0.85, 'rgba(255, 238, 198, 0.06)');
    sunGrad.addColorStop(1, 'rgba(255, 238, 198, 0)');

    ctx.save();
    ctx.translate(w * 0.45, h * 0.45);
    ctx.rotate(-0.26);
    ctx.translate(-w * 0.45, -h * 0.45);

    ctx.fillStyle = sunGrad;
    // Four soft window-pane rectangles separated by warm mullion gaps
    const panes = [
      [24, 24, 200, 195],
      [248, 24, 200, 195],
      [24, 244, 200, 195],
      [248, 244, 200, 195],
    ];

    ctx.filter = 'blur(14px)';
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
 * Real-time Three.js Environment & Lighting Rig for the 3D Flipbook Reader.
 * Renders a live 3D flickering beeswax candle, sunlit window-pane beams,
 * focused warm study lamp, or low-glare dark room reading illumination.
 */
export class AmbienceRig {
  private scene: THREE.Scene;
  private deskMat: THREE.MeshStandardMaterial;
  private ambientLight: THREE.HemisphereLight;
  private keyLight: THREE.DirectionalLight;
  private fillLight: THREE.DirectionalLight;

  // Dedicated environment lights & props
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
  private deskDimness = 0.2;
  private disposables: Array<{ dispose: () => void }> = [];

  constructor(
    scene: THREE.Scene,
    deskMat: THREE.MeshStandardMaterial,
    ambientLight: THREE.HemisphereLight,
    keyLight: THREE.DirectionalLight,
    fillLight: THREE.DirectionalLight
  ) {
    this.scene = scene;
    this.deskMat = deskMat;
    this.ambientLight = ambientLight;
    this.keyLight = keyLight;
    this.fillLight = fillLight;

    // 1. Focused Overhead Study / Night SpotLight
    this.lampTarget = new THREE.Object3D();
    this.lampTarget.position.set(0, 0, 0);
    this.scene.add(this.lampTarget);

    this.lampSpot = new THREE.SpotLight(0xffdca8, 2.2, 16, Math.PI / 3.4, 0.85, 1.1);
    this.lampSpot.position.set(0.25, 1.35, 5.2);
    this.lampSpot.target = this.lampTarget;
    this.lampSpot.castShadow = false;
    this.scene.add(this.lampSpot);

    // 2. Sculpted 3D Beeswax Candle & Brass Dish + Animated Flickering Flame
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xb98a42,
      roughness: 0.34,
      metalness: 0.72,
    });
    const waxMat = new THREE.MeshStandardMaterial({
      color: 0xf4e3c1,
      roughness: 0.75,
      metalness: 0.02,
      emissive: 0x5c2e08,
      emissiveIntensity: 0.28,
    });
    const wickMat = new THREE.MeshBasicMaterial({ color: 0x1e130c });

    const dishGeo = new THREE.CylinderGeometry(0.28, 0.22, 0.055, 24);
    const pillarGeo = new THREE.CylinderGeometry(0.155, 0.165, 0.56, 22);
    const topCupGeo = new THREE.CylinderGeometry(0.135, 0.15, 0.04, 20);
    const wickGeo = new THREE.CylinderGeometry(0.011, 0.014, 0.075, 8);

    // Orient candle upright relative to the desk surface (Z is upward off the desk!)
    const dishMesh = new THREE.Mesh(dishGeo, brassMat);
    dishMesh.rotation.x = Math.PI / 2;
    dishMesh.position.z = 0.028;

    const pillarMesh = new THREE.Mesh(pillarGeo, waxMat);
    pillarMesh.rotation.x = Math.PI / 2;
    pillarMesh.position.z = 0.32;
    pillarMesh.castShadow = true;

    const topCupMesh = new THREE.Mesh(topCupGeo, waxMat);
    topCupMesh.rotation.x = Math.PI / 2;
    topCupMesh.position.z = 0.59;

    const wickMesh = new THREE.Mesh(wickGeo, wickMat);
    wickMesh.rotation.x = Math.PI / 2;
    wickMesh.position.z = 0.635;

    // Teardrop outer + inner glowing flame
    const flameOuterGeo = new THREE.ConeGeometry(0.068, 0.22, 16);
    flameOuterGeo.translate(0, 0.09, 0);
    const flameOuterMat = new THREE.MeshBasicMaterial({
      color: 0xff9b28,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.flameOuterMesh = new THREE.Mesh(flameOuterGeo, flameOuterMat);
    this.flameOuterMesh.rotation.x = Math.PI / 2;
    this.flameOuterMesh.position.z = 0.66;

    const flameInnerGeo = new THREE.ConeGeometry(0.036, 0.13, 12);
    flameInnerGeo.translate(0, 0.055, 0);
    const flameInnerMat = new THREE.MeshBasicMaterial({
      color: 0xfff3c8,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
    });
    this.flameInnerMesh = new THREE.Mesh(flameInnerGeo, flameInnerMat);
    this.flameInnerMesh.rotation.x = Math.PI / 2;
    this.flameInnerMesh.position.z = 0.668;

    // Soft radiant warm halo sprite around flame
    const haloTex = createRadialGlowTexture(
      'rgba(255, 240, 190, 0.85)',
      'rgba(255, 165, 58, 0.38)',
      'rgba(235, 102, 24, 0.10)'
    );
    const haloMat = new THREE.SpriteMaterial({
      map: haloTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.flameHaloSprite = new THREE.Sprite(haloMat);
    this.flameHaloSprite.position.set(0, 0, 0.78);
    this.flameHaloSprite.scale.set(1.15, 1.15, 1);

    // Warm golden glow pool cast directly on the desk around the candle base
    const poolTex = createRadialGlowTexture(
      'rgba(255, 185, 90, 0.55)',
      'rgba(235, 125, 38, 0.22)',
      'rgba(170, 72, 18, 0.05)'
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

    // Live flickering warm PointLight positioned at flame height
    this.candleLight = new THREE.PointLight(0xffa448, 3.8, 12, 1.25);
    this.candleLight.position.set(0.12, -0.08, 1.25);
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
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.windowBeamMesh = new THREE.Mesh(beamGeo, this.windowBeamMat);
    this.windowBeamMesh.position.set(-1.35, 0.4, -0.29);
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
    deskDimness: number
  ): void {
    this.mode = mode;
    this.deskDimness = deskDimness;

    // Position candle cleanly beside the open book without obscuring reading text
    if (layoutMode === 'single') {
      this.candleGroup.position.set(-pageW * 0.64, 1.24, -0.33);
      this.candleGroup.scale.setScalar(0.82);
    } else {
      this.candleGroup.position.set(-pageW - 0.56, 0.92, -0.33);
      this.candleGroup.scale.setScalar(1.0);
    }

    const brightFactor = 1 - deskDimness * 0.45;

    this.candleGroup.visible = mode === 'candle';
    this.windowBeamMesh.visible = mode === 'window';

    if (mode === 'candle') {
      this.scene.background = new THREE.Color(0x110a05);
      this.ambientLight.color.setHex(0xffc98b);
      this.ambientLight.groundColor.setHex(0x140a05);
      this.ambientLight.intensity = 0.34 * brightFactor;

      // Soft warm directional from candle side so pages remain clearly readable
      this.keyLight.color.setHex(0xffb562);
      this.keyLight.position.set(-3.2, 2.2, 4.8);
      this.keyLight.intensity = 1.05 * (0.75 + brightFactor * 0.25);

      this.fillLight.color.setHex(0x8a512a);
      this.fillLight.intensity = 0.28;

      this.lampSpot.visible = true;
      this.lampSpot.color.setHex(0xffba6b);
      this.lampSpot.position.set(-1.6, 0.9, 4.6);
      this.lampSpot.intensity = 1.35;
      this.lampSpot.angle = Math.PI / 2.6;

      this.deskMat.color.setHex(0x7c5b43);
    } else if (mode === 'window') {
      this.scene.background = new THREE.Color(0x3a322a);
      this.ambientLight.color.setHex(0xeaf4ff);
      this.ambientLight.groundColor.setHex(0x524538);
      this.ambientLight.intensity = 1.18 * (0.7 + brightFactor * 0.3);

      // Crisp natural morning sun streaming diagonally from the left window
      this.keyLight.color.setHex(0xfff6e5);
      this.keyLight.position.set(-4.4, 4.5, 5.8);
      this.keyLight.intensity = 1.75 * (0.75 + brightFactor * 0.25);

      this.fillLight.color.setHex(0xcbe2ff);
      this.fillLight.position.set(4.5, -1.2, 4.2);
      this.fillLight.intensity = 0.62;

      this.lampSpot.visible = false;
      this.deskMat.color.setHex(0xdccbb5);
    } else if (mode === 'dark') {
      this.scene.background = new THREE.Color(0x090808);
      this.ambientLight.color.setHex(0xd8cfc2);
      this.ambientLight.groundColor.setHex(0x090808);
      this.ambientLight.intensity = 0.26 * brightFactor;

      this.keyLight.color.setHex(0xe8dfd1);
      this.keyLight.position.set(0.5, 2.4, 5.8);
      this.keyLight.intensity = 0.88;

      this.fillLight.color.setHex(0x5c6878);
      this.fillLight.intensity = 0.22;

      // Focused low-glare reading beam right over the book
      this.lampSpot.visible = true;
      this.lampSpot.color.setHex(0xf0e4d2);
      this.lampSpot.position.set(0, 0.6, 4.8);
      this.lampSpot.intensity = 1.65;
      this.lampSpot.angle = Math.PI / 3.4;

      this.deskMat.color.setHex(0x3a322d);
    } else {
      // 'lamp' — Home Study Lamp (Cozy warm golden desk spotlight)
      this.scene.background = new THREE.Color(0x1f140d);
      this.ambientLight.color.setHex(0xffe9ca);
      this.ambientLight.groundColor.setHex(0x21140c);
      this.ambientLight.intensity = 0.72 * brightFactor;

      this.keyLight.color.setHex(0xffe1b3);
      this.keyLight.position.set(1.8, 3.6, 6.2);
      this.keyLight.intensity = 1.25 * (0.72 + brightFactor * 0.3);

      this.fillLight.color.setHex(0xd4c2aa);
      this.fillLight.intensity = 0.42;

      this.lampSpot.visible = true;
      this.lampSpot.color.setHex(0xffd79b);
      this.lampSpot.position.set(0.35, 1.35, 5.0);
      this.lampSpot.intensity = 2.05 * (0.75 + brightFactor * 0.25);
      this.lampSpot.angle = Math.PI / 3.1;

      this.deskMat.color.setHex(0xa68c74);
    }
  }

  /**
   * Animates live lighting effects (Candle flame flicker, gentle Window sunbeam drift).
   * Returns `true` when continuous animation frames should keep running.
   */
  public update(elapsedSec: number): boolean {
    if (this.mode === 'candle') {
      // Natural multi-harmonic candle flame flicker (organic & soothing, never harsh)
      const f1 = Math.sin(elapsedSec * 7.3);
      const f2 = Math.sin(elapsedSec * 13.7 + 1.4);
      const f3 = Math.cos(elapsedSec * 4.1 + 0.6);
      const flicker = 0.5 * f1 + 0.3 * f2 + 0.2 * f3;

      const brightFactor = 1 - this.deskDimness * 0.35;
      this.candleLight.intensity = (3.65 + flicker * 0.55) * brightFactor;
      this.candleLight.position.x = 0.12 + f3 * 0.04;
      this.candleLight.position.y = -0.08 + f1 * 0.03;

      // Subtle sway & vertical stretch on the 3D teardrop flame
      this.flameOuterMesh.scale.set(
        1 + f2 * 0.07,
        1 + flicker * 0.14,
        1 + f2 * 0.07
      );
      this.flameOuterMesh.rotation.z = f3 * 0.11;

      this.flameInnerMesh.scale.set(
        1 + f1 * 0.05,
        1 + flicker * 0.09,
        1 + f1 * 0.05
      );
      this.flameInnerMesh.rotation.z = f3 * 0.07;

      const haloScale = 1.12 + flicker * 0.12;
      this.flameHaloSprite.scale.set(haloScale, haloScale, 1);

      // Subtle warm flicker echoed gently onto the open book's key light
      this.keyLight.intensity = (1.02 + flicker * 0.08) * brightFactor;
      return true;
    }

    if (this.mode === 'window') {
      // Very gentle sunlit breeze sway on the window-pane light beam
      const breeze = Math.sin(elapsedSec * 0.65) * 0.08;
      this.windowBeamMesh.position.x = -1.35 + breeze;
      this.windowBeamMat.opacity = 0.68 + Math.sin(elapsedSec * 0.9) * 0.05;
      return true;
    }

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
