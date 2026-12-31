/*! Foliora Flipbook — Copyright (c) 2026 Mansurul Hakim Shakib <mansurulhakim@gmail.com> */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { ambientAudio } from '../services/ambientAudio';
import {
  PdfBookSession,
  type PageSide,
} from '../services/pdfPageRenderer';
import type {
  BookRecord,
  LightingMode,
  ReadingDirection,
  ShelfTheme,
} from '../types/book';
import { clamp, isMobileGpuDevice } from '../utils/format';
import { AmbienceRig } from './ambienceRig';
import {
  applyRgssSharpTextShader,
  createHeadbandTexture,
  createLinenClothBumpTexture,
  createPaperEdgeTexture,
  createPaperMicroBumpTexture,
  createPaperSurfaceTexture,
  createSoftContactShadowTexture,
  createWoodTexture,
  loadCoverBlobWithPalette,
  pickBookBindingPalette,
  type RgssSharpUniforms,
  SHELF_THEME_PALETTES,
} from './textures';

export type ReaderLayoutMode = 'spread' | 'single';

export interface FlipbookStateSnapshot {
  currentPage: number;
  leftPage: number | null;
  rightPage: number | null;
  pageCount: number;
  layoutMode: ReaderLayoutMode;
  readingDirection: ReadingDirection;
  zoom: number;
  isFlipping: boolean;
}

export interface FlipbookSceneCallbacks {
  onStateChange?: (snapshot: FlipbookStateSnapshot) => void;
  onUserActivity?: () => void;
}

/**
 * Balanced, realistic open-book arch: authentic deep tuck at the spine crease rising smoothly
 * into a gentle 3D page fullness and tapering naturally toward the fanned outer fore-edge
 * (neither overly domed nor artificially flat).
 */
function organicPageArch(u: number): number {
  const s = clamp(u, 0, 1);
  const spineRise = 1 - Math.exp(-s * 7.8);
  const outerRelax = Math.pow(s, 2.3) * 0.036;
  return spineRise * 0.114 - outerRelax + 0.012;
}

/**
 * Creates a sculpted 3D cloth hardcover board with authentic rounded outer bookbinder corners
 * and 4-segment beveled edges that catch realistic soft studio highlights (flush at the spine!).
 */
function createBeveledCoverBoardGeometry(
  side: 'left' | 'right',
  boardW: number,
  boardH: number,
  boardThick: number
): THREE.ExtrudeGeometry {
  // Crisp classic hardcover corners (microscopic 0.012 physical cloth turn-in, never visibly rounded!)
  const r = 0.012;
  const hw = boardW / 2;
  const hh = boardH / 2;
  const shape = new THREE.Shape();

  if (side === 'right') {
    shape.moveTo(-hw, -hh);
    shape.lineTo(hw - r, -hh);
    shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
    shape.lineTo(hw, hh - r);
    shape.quadraticCurveTo(hw, hh, hw - r, hh);
    shape.lineTo(-hw, hh);
    shape.closePath();
  } else {
    shape.moveTo(hw, -hh);
    shape.lineTo(hw, hh);
    shape.lineTo(-hw + r, hh);
    shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
    shape.lineTo(-hw, -hh + r);
    shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
    shape.closePath();
  }

  const bevel = 0.011;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.022, boardThick - bevel * 2),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments: 4,
  });

  // Center along Z so mesh position.z matches board center cleanly
  geo.translate(0, 0, -(Math.max(0.022, boardThick - bevel * 2) / 2));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a prominent sculpted, gently fanned 3D page-block geometry matching the exact
 * `organicPageArch(u)` profile of the resting pages, with crisp layered fore-edge fanning
 * resting cleanly flush on the flat hardcover board.
 */
function createCurvedPageStackGeometry(
  side: 'left' | 'right',
  pageW: number,
  pageH: number,
  stackDepth: number,
  boardRestDepth: number
): THREE.ExtrudeGeometry {
  const steps = 22;
  const fanExtra = clamp(stackDepth * 0.72, 0.032, 0.19);
  const sign = side === 'right' ? 1 : -1;

  const shape = new THREE.Shape();

  // Top curved surface hugging cleanly underneath the open resting page
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const x = sign * u * pageW;
    const z = organicPageArch(u) - 0.01;
    if (i === 0) shape.moveTo(x, z);
    else shape.lineTo(x, z);
  }

  // Organic curved fanned outer fore-edge sloping gracefully across stacked paper leaves
  const topOuterX = sign * pageW;
  const topOuterZ = organicPageArch(1) - 0.01;
  const outerBottomX = sign * (pageW + fanExtra);
  const bottomZ = -boardRestDepth;
  shape.quadraticCurveTo(
    (topOuterX + outerBottomX) * 0.5 + sign * fanExtra * 0.24,
    (topOuterZ + bottomZ) * 0.52,
    outerBottomX,
    bottomZ
  );

  // Bottom resting completely flush on the flat hardcover board back to the spine valley
  shape.lineTo(sign * 0.008, bottomZ);
  shape.closePath();

  const extrude = new THREE.ExtrudeGeometry(shape, {
    depth: pageH - 0.014,
    bevelEnabled: false,
    curveSegments: 8,
  });

  extrude.translate(0, 0, -(pageH - 0.014) / 2);
  extrude.rotateX(Math.PI / 2);

  // Align dense paper-sheet striations cleanly along the fanned edge & curved top/bottom edges
  const uv = extrude.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * 8.2, uv.getY(i) * 0.9);
  }
  uv.needsUpdate = true;
  extrude.computeVertexNormals();
  return extrude;
}

/**
 * Photorealistic Three.js 3D Flipbook Engine.
 * Features RoomEnvironment studio IBL, NeutralToneMapping, sculpted beveled hardcover boards,
 * curved fanned page blocks, tactile paper micro-bump, smooth RGSS PDF page rendering,
 * and tight full-viewport zoomed reading framing.
 */
export class FlipbookScene {
  private container: HTMLElement;
  private book: BookRecord;
  private session: PdfBookSession;
  private callbacks: FlipbookSceneCallbacks;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private envRT: THREE.WebGLRenderTarget;

  // Lighting & environment rig
  private ambientLight: THREE.HemisphereLight;
  private keyLight: THREE.DirectionalLight;
  private fillLight: THREE.DirectionalLight;
  private deskMesh: THREE.Mesh;
  private deskWoodTex: THREE.CanvasTexture;
  private deskMat: THREE.MeshStandardMaterial;
  private ambienceRig: AmbienceRig;

  // Book geometry & materials
  private bookGroup = new THREE.Group();
  private pageW = 2.04;
  private pageH = 2.92;
  private maxStackDepth = 0.28;

  private linenBumpTex: THREE.CanvasTexture;
  private paperMicroBumpTex: THREE.CanvasTexture;
  private paperEdgeTex: THREE.CanvasTexture;
  private blankPaperTex: THREE.CanvasTexture;
  private coverEndpaperTex: THREE.CanvasTexture;
  private contactShadowTex: THREE.CanvasTexture;
  private stackEdgeMat!: THREE.MeshStandardMaterial;
  private initialRenderPromise: Promise<void> = Promise.resolve();

  private leftBoardMesh!: THREE.Mesh;
  private rightBoardMesh!: THREE.Mesh;
  private spineMesh!: THREE.Mesh;
  private topHeadbandMesh!: THREE.Mesh;
  private bottomHeadbandMesh!: THREE.Mesh;
  private deskShadowMesh!: THREE.Mesh;

  private leftStackMesh!: THREE.Mesh;
  private rightStackMesh!: THREE.Mesh;
  private lastLeftDepth = -1;
  private lastRightDepth = -1;

  private leftPageMesh!: THREE.Mesh;
  private rightPageMesh!: THREE.Mesh;
  private leftPageGeo!: THREE.PlaneGeometry;
  private rightPageGeo!: THREE.PlaneGeometry;
  private baseLeftPositions!: Float32Array;
  private baseRightPositions!: Float32Array;
  private leftPageMat!: THREE.MeshStandardMaterial;
  private rightPageMat!: THREE.MeshStandardMaterial;

  // Turning 3D curved sheet (front + back faces with independent non-mirrored UVs)
  private turningGroup = new THREE.Group();
  private turningFrontMesh!: THREE.Mesh;
  private turningBackMesh!: THREE.Mesh;
  private turningFrontGeo!: THREE.PlaneGeometry;
  private turningBackGeo!: THREE.PlaneGeometry;
  private turningFrontMat!: THREE.MeshStandardMaterial;
  private turningBackMat!: THREE.MeshStandardMaterial;
  private turnShadowMesh!: THREE.Mesh;
  private turnShadowMat!: THREE.MeshBasicMaterial;

  // Book & reading state
  private theme: ShelfTheme;
  private pageCount: number;
  private currentPage: number;
  private layoutMode: ReaderLayoutMode;
  private readingDirection: ReadingDirection;
  private autoLayout = true;
  private lightingMode: LightingMode = 'window';
  private paperWarmth = 0.08;
  private roomLight = 0.72;
  private sharpUniforms: RgssSharpUniforms[] = [];

  // Adaptive mobile GPU/CPU performance settings
  private isMobileDevice: boolean;
  private sheetSegX: number;
  private sheetSegY: number;
  private restSegX: number;
  private restSegY: number;

  // Camera zoom & pan
  private zoom = 1;
  private targetZoom = 1;
  private panX = 0;
  private panY = 0;
  private targetPanX = 0;
  private targetPanY = 0;
  private baseCamZ = 4.65;

  // Interactive page turn / drag & tactile edge-hover curl state
  private isFlipping = false;
  private isDraggingTurn = false;
  private isPanning = false;
  private flipDirection: 'next' | 'prev' = 'next';
  private turnProgress = 0;
  private turnStartProgress = 0;
  private turnTarget = 0;
  private turnAnimElapsed = 0;
  private turnAnimDuration = 0.62;
  private turnMotionSign: 1 | -1 = 1;
  private cornerBias = 0;
  private pendingTargetPage: number | null = null;

  private hoverCurlNext = 0;
  private targetHoverCurlNext = 0;
  private hoverCurlPrev = 0;
  private targetHoverCurlPrev = 0;
  private hoverYNext = 0;
  private hoverYPrev = 0;
  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();
  private localHitPt = new THREE.Vector3();

  private pointerDownX = 0;
  private pointerDownY = 0;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private pointerDownTime = 0;
  private activePointerId: number | null = null;

  // Render loop (on-demand)
  private rafId: number | null = null;
  private lastFrameTime = 0;
  private idleAnimationPaused = false;
  private openEntrance = 0;
  private isDisposed = false;
  private resizeObserver: ResizeObserver;
  private disposables: Array<{ dispose: () => void }> = [];

  constructor(
    container: HTMLElement,
    book: BookRecord,
    session: PdfBookSession,
    initialTheme: ShelfTheme,
    initialPage: number,
    callbacks: FlipbookSceneCallbacks = {},
    ownerName = ''
  ) {
    this.container = container;
    this.book = book;
    this.session = session;
    this.theme = initialTheme;
    this.callbacks = callbacks;
    this.pageCount = Math.max(1, session.pageCount || book.pageCount);
    this.currentPage = clamp(initialPage, 1, this.pageCount);
    this.readingDirection = book.readingDirection ?? 'ltr';

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 360);
    this.layoutMode = width < 760 ? 'single' : 'spread';
    this.isMobileDevice = isMobileGpuDevice(width);
    this.sheetSegX = this.isMobileDevice ? 22 : 34;
    this.sheetSegY = this.isMobileDevice ? 6 : 12;
    this.restSegX = this.isMobileDevice ? 20 : 32;
    this.restSegY = this.isMobileDevice ? 6 : 10;

    const aspect = clamp(
      session.pageAspectRatio || book.coverAspectRatio || 0.72,
      0.58,
      0.88
    );
    this.pageH = 2.94;
    this.pageW = this.pageH * aspect;
    // Physically proportional book thickness based on page count (slim chapbooks vs thick 500p novels!)
    const thicknessRatio = clamp(
      (Math.log10(Math.max(this.pageCount, 2)) - 0.5) / 2.35,
      0,
      1
    );
    this.maxStackDepth = clamp(0.08 + thicknessRatio * 0.34, 0.08, 0.42);

    // Photorealistic neutral renderer for true ivory paper & crisp jet-black ink
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'default',
    });
    // On mobile portrait (<760px) keep 2.5 DPR for crisp text; on mobile Desktop Mode (>=760px) cap to 1.5 so phone GPU stays fast; PC desktop stays untouched at 1.75
    const maxPixelRatio = this.isMobileDevice
      ? width < 760
        ? 2.5
        : 1.5
      : 1.75;
    this.renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, maxPixelRatio)
    );
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = this.isMobileDevice
      ? THREE.PCFShadowMap
      : THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);

    const palette = SHELF_THEME_PALETTES[initialTheme];
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(palette.background);

    // Physical studio IBL reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRT = pmrem.fromScene(roomEnv, 0.04);
    roomEnv.dispose();
    pmrem.dispose();
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.56;

    this.camera = new THREE.PerspectiveCamera(29, width / height, 0.1, 40);

    // Soft studio shadows (adaptive 512px mobile / 1024px desktop on-demand shadow map)
    this.ambientLight = new THREE.HemisphereLight(0xfff8ee, 0x261810, 0.88);
    this.scene.add(this.ambientLight);

    this.keyLight = new THREE.DirectionalLight(0xfff5e4, 1.5);
    this.keyLight.position.set(-3.2, 3.6, 6.4);
    this.keyLight.castShadow = true;
    const shadowSize = this.isMobileDevice ? 512 : 1024;
    this.keyLight.shadow.mapSize.set(shadowSize, shadowSize);
    this.keyLight.shadow.radius = this.isMobileDevice ? 2 : 3;
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 18;
    this.keyLight.shadow.camera.left = -4.5;
    this.keyLight.shadow.camera.right = 4.5;
    this.keyLight.shadow.camera.top = 3.6;
    this.keyLight.shadow.camera.bottom = -3.6;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.014;
    this.scene.add(this.keyLight);

    this.fillLight = new THREE.DirectionalLight(0xe6eef8, 0.48);
    this.fillLight.position.set(4.4, -1.4, 4.6);
    this.scene.add(this.fillLight);

    // Reading desk surface
    this.deskWoodTex = createWoodTexture(
      palette.backPanelBase,
      palette.backPanelGrain,
      palette.woodBase,
      true
    );
    this.deskWoodTex.repeat.set(3, 3);
    this.deskMat = new THREE.MeshStandardMaterial({
      map: this.deskWoodTex,
      roughness: 0.82,
      metalness: 0.02,
      color: new THREE.Color(0xb8a38d),
    });
    const deskGeo = new THREE.PlaneGeometry(26, 20);
    this.disposables.push(deskGeo, this.deskWoodTex, this.deskMat);
    this.deskMesh = new THREE.Mesh(deskGeo, this.deskMat);
    this.deskMesh.position.set(0, 0, -0.42);
    this.deskMesh.receiveShadow = true;
    this.scene.add(this.deskMesh);

    this.ambienceRig = new AmbienceRig(
      this.scene,
      this.deskMat,
      this.deskWoodTex,
      this.ambientLight,
      this.keyLight,
      this.fillLight
    );

    // PBR procedural textures (archival inside endpaper + personalized bookplate + cloth board bump + tactile paper bump)
    const bindingPalette = pickBookBindingPalette(
      this.book.id + this.book.title
    );
    this.linenBumpTex = createLinenClothBumpTexture();
    this.paperMicroBumpTex = createPaperMicroBumpTexture();
    this.paperEdgeTex = createPaperEdgeTexture(this.paperWarmth);
    this.blankPaperTex = createPaperSurfaceTexture();
    this.coverEndpaperTex = createPaperSurfaceTexture(
      this.book.title,
      this.book.author,
      this.pageCount,
      bindingPalette,
      ownerName
    );
    this.contactShadowTex = createSoftContactShadowTexture();
    this.disposables.push(
      this.linenBumpTex,
      this.paperMicroBumpTex,
      this.paperEdgeTex,
      this.blankPaperTex,
      this.coverEndpaperTex,
      this.contactShadowTex
    );

    this.buildBookGeometry();
    this.scene.add(this.bookGroup);

    // Start gently scaled/tilted so opening into the 3D reader settles smoothly onto the reading desk
    this.bookGroup.rotation.x = -0.16;
    this.bookGroup.position.y = -0.08;
    this.bookGroup.position.z = -0.28;
    this.bookGroup.scale.setScalar(0.92);

    this.updateCameraFraming(width, height);
    this.setLightingMode(this.lightingMode);
    this.applyReadingComfort(this.paperWarmth, this.roomLight);
    this.syncLayoutVisuals();
    this.initialRenderPromise = this.refreshVisibleTextures();

    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.handlePointerDown);
    dom.addEventListener('pointermove', this.handlePointerMove);
    dom.addEventListener('pointerup', this.handlePointerUp);
    dom.addEventListener('pointercancel', this.handlePointerUp);
    dom.addEventListener('pointerleave', this.handlePointerLeave);
    dom.addEventListener('wheel', this.handleWheel, { passive: false });
    dom.addEventListener('webglcontextlost', this.handleContextLost, false);
    dom.addEventListener(
      'webglcontextrestored',
      this.handleContextRestored,
      false
    );

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.emitState();
    this.requestRender();
  }

  public waitForInitialPages(): Promise<void> {
    return this.initialRenderPromise;
  }

  private buildBookGeometry(): void {
    const palette = pickBookBindingPalette(this.book.id + this.book.title);

    // Cloth-bumped beveled hardcover boards with rich realistic specular rim sheen
    const boardMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(palette.bg),
      bumpMap: this.linenBumpTex,
      bumpScale: 0.016,
      roughness: 0.72,
      metalness: 0.06,
      envMapIntensity: 0.55,
    });
    this.stackEdgeMat = new THREE.MeshStandardMaterial({
      map: this.paperEdgeTex,
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.22,
    });
    const headbandTex = createHeadbandTexture(palette.bg);
    const headbandMat = new THREE.MeshStandardMaterial({
      map: headbandTex,
      roughness: 0.88,
      metalness: 0.0,
      envMapIntensity: 0.25,
    });
    this.disposables.push(boardMat, this.stackEdgeMat, headbandTex, headbandMat);

    // Automatically match open-book hardcover & headband color to the book's actual cover color!
    if (this.book.coverBlob) {
      void loadCoverBlobWithPalette(this.book.coverBlob, 4)
        .then(({ texture: tempTex, bindingPalette }) => {
          tempTex.dispose();
          if (this.isDisposed || !bindingPalette) return;
          boardMat.color.set(bindingPalette.bg);
          boardMat.needsUpdate = true;
          const matchedHeadbandTex = createHeadbandTexture(bindingPalette.bg);
          headbandMat.map = matchedHeadbandTex;
          headbandMat.needsUpdate = true;
          this.disposables.push(matchedHeadbandTex);
          this.requestRender();
        })
        .catch(() => {
          // Keep deterministic palette fallback
        });
    }

    // Generous hardcover overhang accommodating prominent fanned outer page edges
    const boardPadW = 0.24;
    const boardPadH = 0.16;
    const boardThick = 0.056;
    const boardW = this.pageW + boardPadW;
    const boardH = this.pageH + boardPadH;

    // Grounded soft studio contact shadow right beneath the open book boards
    const deskShadowGeo = new THREE.PlaneGeometry(
      boardW * 2.24,
      boardH * 1.18
    );
    const deskShadowMat = new THREE.MeshBasicMaterial({
      map: this.contactShadowTex,
      transparent: true,
      opacity: 0.54,
      depthWrite: false,
    });
    this.disposables.push(deskShadowGeo, deskShadowMat);
    this.deskShadowMesh = new THREE.Mesh(deskShadowGeo, deskShadowMat);
    this.deskShadowMesh.position.set(0.08, -0.06, -this.maxStackDepth - 0.068);
    this.bookGroup.add(this.deskShadowMesh);

    // Sculpted 3D Beveled Left & Right Hardcover Boards with Rounded Outer Bookbinder Corners
    // Flush at x = 0 so there is ZERO ugly rectangular notch gap at the top/bottom spine!
    const leftBoardGeo = createBeveledCoverBoardGeometry(
      'left',
      boardW,
      boardH,
      boardThick
    );
    const rightBoardGeo = createBeveledCoverBoardGeometry(
      'right',
      boardW,
      boardH,
      boardThick
    );
    this.disposables.push(leftBoardGeo, rightBoardGeo);

    this.leftBoardMesh = new THREE.Mesh(leftBoardGeo, boardMat);
    this.leftBoardMesh.position.set(
      -boardW / 2,
      0,
      -this.maxStackDepth - boardThick / 2
    );
    this.leftBoardMesh.castShadow = true;
    this.leftBoardMesh.receiveShadow = true;
    this.bookGroup.add(this.leftBoardMesh);

    this.rightBoardMesh = new THREE.Mesh(rightBoardGeo, boardMat);
    this.rightBoardMesh.position.set(
      boardW / 2,
      0,
      -this.maxStackDepth - boardThick / 2
    );
    this.rightBoardMesh.castShadow = true;
    this.rightBoardMesh.receiveShadow = true;
    this.bookGroup.add(this.rightBoardMesh);

    // Continuous seamless rounded leather-cloth spine bridge spanning behind the spine hinge
    const spineGeo = new THREE.CylinderGeometry(
      0.14,
      0.14,
      boardH + 0.015,
      20,
      1,
      false,
      Math.PI / 2,
      Math.PI
    );
    this.disposables.push(spineGeo);
    this.spineMesh = new THREE.Mesh(spineGeo, boardMat);
    this.spineMesh.scale.set(1.35, 1, 0.44);
    this.spineMesh.position.set(0, 0, -this.maxStackDepth - 0.032);
    this.spineMesh.castShadow = true;
    this.bookGroup.add(this.spineMesh);

    // Compact, cleanly tucked woven cloth headband (top) & tailband (bottom) strictly behind the spine fold
    const bandGeo = new THREE.CylinderGeometry(
      0.048,
      0.048,
      0.036,
      16,
      1,
      true,
      0,
      Math.PI
    );
    this.disposables.push(bandGeo);

    this.bottomHeadbandMesh = new THREE.Mesh(bandGeo, headbandMat);
    this.bottomHeadbandMesh.rotation.z = Math.PI;
    this.bottomHeadbandMesh.scale.set(1.18, 1, 0.65);
    this.bottomHeadbandMesh.position.set(
      0,
      -(this.pageH / 2 - 0.012),
      -this.maxStackDepth * 0.72
    );
    this.bookGroup.add(this.bottomHeadbandMesh);

    this.topHeadbandMesh = new THREE.Mesh(bandGeo, headbandMat);
    this.topHeadbandMesh.rotation.z = Math.PI;
    this.topHeadbandMesh.scale.set(1.18, 1, 0.65);
    this.topHeadbandMesh.position.set(
      0,
      this.pageH / 2 - 0.012,
      -this.maxStackDepth * 0.72
    );
    this.bookGroup.add(this.topHeadbandMesh);

    // Sculpted Curved Fanned Page Stacks resting flush on the flat hardcover boards
    const initLeftGeo = createCurvedPageStackGeometry(
      'left',
      this.pageW,
      this.pageH,
      0.08,
      this.maxStackDepth
    );
    const initRightGeo = createCurvedPageStackGeometry(
      'right',
      this.pageW,
      this.pageH,
      this.maxStackDepth,
      this.maxStackDepth
    );
    this.leftStackMesh = new THREE.Mesh(initLeftGeo, this.stackEdgeMat);
    this.leftStackMesh.castShadow = true;
    this.leftStackMesh.receiveShadow = true;
    this.bookGroup.add(this.leftStackMesh);

    this.rightStackMesh = new THREE.Mesh(initRightGeo, this.stackEdgeMat);
    this.rightStackMesh.castShadow = true;
    this.rightStackMesh.receiveShadow = true;
    this.bookGroup.add(this.rightStackMesh);

    // Smooth RGSS Resting Left & Right Open Pages with subtle tactile laid-paper micro-bump
    this.leftPageGeo = this.createCurvedRestingPageGeometry('left');
    this.baseLeftPositions = new Float32Array(
      this.leftPageGeo.attributes.position.array as ArrayLike<number>
    );
    this.leftPageMat = new THREE.MeshStandardMaterial({
      map: this.coverEndpaperTex,
      bumpMap: this.paperMicroBumpTex,
      bumpScale: 0.0028,
      roughness: 0.96,
      metalness: 0.0,
      envMapIntensity: 0.14,
    });
    this.sharpUniforms.push(applyRgssSharpTextShader(this.leftPageMat));
    this.disposables.push(this.leftPageGeo, this.leftPageMat);
    this.leftPageMesh = new THREE.Mesh(this.leftPageGeo, this.leftPageMat);
    this.leftPageMesh.receiveShadow = true;
    this.bookGroup.add(this.leftPageMesh);

    this.rightPageGeo = this.createCurvedRestingPageGeometry('right');
    this.baseRightPositions = new Float32Array(
      this.rightPageGeo.attributes.position.array as ArrayLike<number>
    );
    this.rightPageMat = new THREE.MeshStandardMaterial({
      map: this.blankPaperTex,
      bumpMap: this.paperMicroBumpTex,
      bumpScale: 0.0028,
      roughness: 0.96,
      metalness: 0.0,
      envMapIntensity: 0.14,
    });
    this.sharpUniforms.push(applyRgssSharpTextShader(this.rightPageMat));
    this.disposables.push(this.rightPageGeo, this.rightPageMat);
    this.rightPageMesh = new THREE.Mesh(this.rightPageGeo, this.rightPageMat);
    this.rightPageMesh.receiveShadow = true;
    this.bookGroup.add(this.rightPageMesh);

    // Turning Sheet (double-face curved mesh with smooth RGSS shader, tactile paper bump & non-mirrored back UV)
    this.turningFrontGeo = new THREE.PlaneGeometry(
      this.pageW,
      this.pageH,
      this.sheetSegX,
      this.sheetSegY
    );
    this.turningBackGeo = new THREE.PlaneGeometry(
      this.pageW,
      this.pageH,
      this.sheetSegX,
      this.sheetSegY
    );

    const backUv = this.turningBackGeo.attributes.uv;
    for (let i = 0; i < backUv.count; i++) {
      backUv.setX(i, 1 - backUv.getX(i));
    }
    backUv.needsUpdate = true;

    this.turningFrontMat = new THREE.MeshStandardMaterial({
      map: this.blankPaperTex,
      bumpMap: this.paperMicroBumpTex,
      bumpScale: 0.0026,
      roughness: 0.95,
      metalness: 0.0,
      envMapIntensity: 0.14,
      side: THREE.FrontSide,
    });
    this.sharpUniforms.push(applyRgssSharpTextShader(this.turningFrontMat));

    this.turningBackMat = new THREE.MeshStandardMaterial({
      map: this.blankPaperTex,
      bumpMap: this.paperMicroBumpTex,
      bumpScale: 0.0026,
      roughness: 0.95,
      metalness: 0.0,
      envMapIntensity: 0.14,
      side: THREE.BackSide,
    });
    this.sharpUniforms.push(applyRgssSharpTextShader(this.turningBackMat));

    this.disposables.push(
      this.turningFrontGeo,
      this.turningBackGeo,
      this.turningFrontMat,
      this.turningBackMat
    );

    this.turningFrontMesh = new THREE.Mesh(
      this.turningFrontGeo,
      this.turningFrontMat
    );
    this.turningFrontMesh.castShadow = true;
    this.turningFrontMesh.receiveShadow = true;

    this.turningBackMesh = new THREE.Mesh(
      this.turningBackGeo,
      this.turningBackMat
    );
    this.turningBackMesh.castShadow = true;
    this.turningBackMesh.receiveShadow = true;

    this.turningGroup.add(this.turningFrontMesh);
    this.turningGroup.add(this.turningBackMesh);
    this.turningGroup.visible = false;
    this.bookGroup.add(this.turningGroup);

    // Moving soft shadow across resting pages during a turn
    const shadowGeo = new THREE.PlaneGeometry(this.pageW * 0.42, this.pageH);
    this.turnShadowMat = new THREE.MeshBasicMaterial({
      color: 0x160e08,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.disposables.push(shadowGeo, this.turnShadowMat);
    this.turnShadowMesh = new THREE.Mesh(shadowGeo, this.turnShadowMat);
    this.turnShadowMesh.position.set(0, 0, 0.155);
    this.turnShadowMesh.visible = false;
    this.bookGroup.add(this.turnShadowMesh);
  }

  private get isRtl(): boolean {
    return this.readingDirection === 'rtl';
  }

  private isPhysicalRightToLeft(direction: 'next' | 'prev'): boolean {
    return this.isRtl ? direction === 'prev' : direction === 'next';
  }

  private getSinglePageSide(): PageSide {
    return this.isRtl ? 'single-rtl' : 'single';
  }

  private createCurvedRestingPageGeometry(
    side: 'left' | 'right'
  ): THREE.PlaneGeometry {
    const geo = new THREE.PlaneGeometry(
      this.pageW,
      this.pageH,
      this.restSegX,
      this.restSegY
    );
    const pos = geo.attributes.position;

    for (let i = 0; i < pos.count; i++) {
      const origX = pos.getX(i);
      const x = side === 'right' ? origX + this.pageW / 2 : origX - this.pageW / 2;
      const u = Math.abs(x) / this.pageW;
      const z = organicPageArch(u);
      pos.setXYZ(i, x, pos.getY(i), z);
    }

    pos.needsUpdate = true;
    geo.computeVertexNormals();
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    return geo;
  }

  private updateTurningSheetGeometry(t: number, cornerBias: number): void {
    const clampedT = clamp(t, 0, 1);
    const curlStrength = Math.sin(clampedT * Math.PI);
    const pivotAngle = clampedT * Math.PI;
    const motionSign = this.turnMotionSign;

    // Symmetric aerodynamic air-cushion wave as the sheet approaches whichever side it is landing on
    const landingProximity =
      motionSign > 0
        ? clamp((clampedT - 0.62) / 0.38, 0, 1)
        : clamp((0.38 - clampedT) / 0.38, 0, 1);
    const airCushionWave =
      Math.sin(landingProximity * Math.PI) * (1 - landingProximity * 0.25);

    const frontPos = this.turningFrontGeo.attributes.position;
    const backPos = this.turningBackGeo.attributes.position;
    const cols = this.sheetSegX + 1;
    const rows = this.sheetSegY + 1;

    for (let row = 0; row < rows; row++) {
      const vNorm = row / this.sheetSegY;
      const y = (0.5 - vNorm) * this.pageH;
      const cornerSkew =
        motionSign * cornerBias * (vNorm - 0.5) * 0.24 * curlStrength;
      const edgeRipple = Math.sin(vNorm * Math.PI) * 0.65 + 0.35;

      for (let col = 0; col < cols; col++) {
        const u = col / this.sheetSegX;
        const idx = row * cols + col;

        // Symmetric paper flexibility: outer edge ALWAYS trails naturally behind the motion direction!
        const flexLag =
          motionSign *
          (Math.pow(u, 1.35) * 0.36 * curlStrength +
            Math.pow(u, 1.55) * 0.2 * airCushionWave);
        const angle = clamp(pivotAngle - flexLag - cornerSkew, 0, Math.PI);
        const radius = u * this.pageW;

        const x = Math.cos(angle) * radius;
        const cushionLift =
          Math.sin(Math.pow(u, 0.78) * Math.PI) *
          airCushionWave *
          edgeRipple *
          0.088;
        const liftArch =
          Math.sin(angle) * radius * 0.82 +
          organicPageArch(u) * (1 - curlStrength * 0.58) +
          cushionLift +
          0.012;

        const nx = Math.sin(angle);
        const nz = Math.cos(angle);

        frontPos.setXYZ(idx, x + nx * 0.0018, y, liftArch + nz * 0.0018);
        backPos.setXYZ(idx, x - nx * 0.0018, y, liftArch - nz * 0.0018);
      }
    }

    frontPos.needsUpdate = true;
    backPos.needsUpdate = true;
    this.turningFrontGeo.computeVertexNormals();
    this.turningBackGeo.computeVertexNormals();

    this.turnShadowMesh.visible = curlStrength > 0.02;
    this.turnShadowMesh.position.x = Math.cos(pivotAngle) * this.pageW * 0.46;
    this.turnShadowMat.opacity = curlStrength * 0.2;
  }

  public getSpreadPages(page = this.currentPage): {
    leftPage: number | null;
    rightPage: number | null;
  } {
    const safe = clamp(page, 1, this.pageCount);
    if (this.layoutMode === 'single') {
      return this.isRtl
        ? { leftPage: safe, rightPage: null }
        : { leftPage: null, rightPage: safe };
    }
    if (safe === 1) {
      return this.isRtl
        ? { leftPage: 1, rightPage: null }
        : { leftPage: null, rightPage: 1 };
    }
    const evenPage = safe % 2 === 0 ? safe : safe - 1;
    const oddPage = evenPage + 1 <= this.pageCount ? evenPage + 1 : null;
    return this.isRtl
      ? { leftPage: oddPage, rightPage: evenPage }
      : { leftPage: evenPage, rightPage: oddPage };
  }

  private getNextTargetPage(): number | null {
    if (this.layoutMode === 'single') {
      return this.currentPage < this.pageCount ? this.currentPage + 1 : null;
    }
    const { leftPage, rightPage } = this.getSpreadPages(this.currentPage);
    const leadingPage = this.isRtl ? leftPage : rightPage;
    if (leadingPage === null || leadingPage >= this.pageCount) return null;
    return leadingPage + 1;
  }

  private getPrevTargetPage(): number | null {
    if (this.layoutMode === 'single') {
      return this.currentPage > 1 ? this.currentPage - 1 : null;
    }
    const { leftPage, rightPage } = this.getSpreadPages(this.currentPage);
    const trailingPage = this.isRtl ? rightPage : leftPage;
    if (trailingPage === null) return null;
    if (trailingPage <= 2) return 1;
    return trailingPage - 2;
  }

  private updateCurvedStacks(
    leftDepth: number,
    rightDepth: number,
    boardRestDepth: number
  ): void {
    if (Math.abs(leftDepth - this.lastLeftDepth) > 0.015) {
      const nextGeo = createCurvedPageStackGeometry(
        'left',
        this.pageW,
        this.pageH,
        leftDepth,
        boardRestDepth
      );
      this.leftStackMesh.geometry.dispose();
      this.leftStackMesh.geometry = nextGeo;
      this.lastLeftDepth = leftDepth;
    }

    if (Math.abs(rightDepth - this.lastRightDepth) > 0.015) {
      const nextGeo = createCurvedPageStackGeometry(
        'right',
        this.pageW,
        this.pageH,
        rightDepth,
        boardRestDepth
      );
      this.rightStackMesh.geometry.dispose();
      this.rightStackMesh.geometry = nextGeo;
      this.lastRightDepth = rightDepth;
    }
  }

  private syncLayoutVisuals(): void {
    const progress =
      this.pageCount > 1 ? (this.currentPage - 1) / (this.pageCount - 1) : 0;
    const boardRestDepth = this.maxStackDepth;

    if (this.layoutMode === 'single') {
      this.topHeadbandMesh.visible = false;
      this.bottomHeadbandMesh.visible = false;
      this.deskShadowMesh.scale.x = 0.56;
      this.deskShadowMesh.position.z = -boardRestDepth - 0.068;

      const activeDepth = Math.max(
        0.04,
        (1 - progress * 0.6) * this.maxStackDepth
      );

      if (this.isRtl) {
        this.bookGroup.position.x = this.pageW / 2;
        this.leftBoardMesh.visible = true;
        this.leftStackMesh.visible = true;
        this.leftPageMesh.visible = true;
        this.rightBoardMesh.visible = false;
        this.rightStackMesh.visible = false;
        this.rightPageMesh.visible = false;
        this.deskShadowMesh.position.x = -this.pageW / 2;

        this.updateCurvedStacks(activeDepth, 0.03, boardRestDepth);
        this.leftBoardMesh.position.z = -boardRestDepth - 0.028;
        this.spineMesh.visible = true;
        this.spineMesh.position.set(0.02, 0, -boardRestDepth - 0.032);
      } else {
        this.bookGroup.position.x = -this.pageW / 2;
        this.leftBoardMesh.visible = false;
        this.leftStackMesh.visible = false;
        this.leftPageMesh.visible = false;
        this.rightBoardMesh.visible = true;
        this.rightStackMesh.visible = true;
        this.rightPageMesh.visible = true;
        this.deskShadowMesh.position.x = this.pageW / 2;

        this.updateCurvedStacks(0.03, activeDepth, boardRestDepth);
        this.rightBoardMesh.position.z = -boardRestDepth - 0.028;
        this.spineMesh.visible = true;
        this.spineMesh.position.set(-0.02, 0, -boardRestDepth - 0.032);
      }
    } else {
      this.bookGroup.position.x = 0;
      this.leftBoardMesh.visible = true;
      this.rightBoardMesh.visible = true;
      this.spineMesh.visible = true;
      this.spineMesh.position.x = 0;
      this.leftPageMesh.visible = true;
      this.rightPageMesh.visible = true;
      this.topHeadbandMesh.visible = true;
      this.bottomHeadbandMesh.visible = true;
      this.deskShadowMesh.position.x = 0.06;
      this.deskShadowMesh.scale.x = 1;

      const leftDepth = this.isRtl
        ? Math.max(0.035, (1 - progress) * this.maxStackDepth)
        : Math.max(0.035, progress * this.maxStackDepth);
      const rightDepth = this.isRtl
        ? Math.max(0.035, progress * this.maxStackDepth)
        : Math.max(0.035, (1 - progress) * this.maxStackDepth);
      this.updateCurvedStacks(leftDepth, rightDepth, boardRestDepth);

      this.leftStackMesh.visible = true;
      this.rightStackMesh.visible = true;

      // Both hardcover boards always rest flat and level on the desk at the exact same Z
      this.leftBoardMesh.position.z = -boardRestDepth - 0.028;
      this.rightBoardMesh.position.z = -boardRestDepth - 0.028;
      this.spineMesh.position.z = -boardRestDepth - 0.032;
      this.bottomHeadbandMesh.position.z = -boardRestDepth * 0.72;
      this.topHeadbandMesh.position.z = -boardRestDepth * 0.72;
      this.deskShadowMesh.position.z = -boardRestDepth - 0.068;
    }
    this.renderer.shadowMap.needsUpdate = true;
  }

  private async refreshVisibleTextures(): Promise<void> {
    const { leftPage, rightPage } = this.getSpreadPages(this.currentPage);
    const singleSide = this.getSinglePageSide();
    const pendingVisible: Promise<void>[] = [];

    if (this.layoutMode === 'single') {
      const activePage = this.isRtl ? leftPage : rightPage;
      const targetMat = this.isRtl ? this.leftPageMat : this.rightPageMat;
      if (activePage !== null) {
        const peek = this.session.peekTexture(activePage, singleSide);
        if (peek) {
          targetMat.map = peek;
          targetMat.needsUpdate = true;
        } else {
          pendingVisible.push(
            this.session.getPageTexture(activePage, singleSide).then((tex) => {
              if (this.isDisposed || !tex) return;
              const latest = this.getSpreadPages(this.currentPage);
              const latestActive = this.isRtl
                ? latest.leftPage
                : latest.rightPage;
              if (latestActive === activePage && !this.isFlipping) {
                targetMat.map = tex;
                targetMat.needsUpdate = true;
                this.requestRender();
              }
            })
          );
        }
      } else {
        targetMat.map = this.blankPaperTex;
        targetMat.needsUpdate = true;
      }
    } else {
      if (leftPage !== null) {
        const peek = this.session.peekTexture(leftPage, 'left');
        if (peek) {
          this.leftPageMat.map = peek;
          this.leftPageMat.needsUpdate = true;
        } else {
          pendingVisible.push(
            this.session.getPageTexture(leftPage, 'left').then((tex) => {
              if (this.isDisposed || !tex) return;
              const latest = this.getSpreadPages(this.currentPage);
              if (latest.leftPage === leftPage && !this.isFlipping) {
                this.leftPageMat.map = tex;
                this.leftPageMat.needsUpdate = true;
                this.requestRender();
              }
            })
          );
        }
      } else {
        this.leftPageMat.map = this.isRtl
          ? this.blankPaperTex
          : this.coverEndpaperTex;
        this.leftPageMat.needsUpdate = true;
      }

      if (rightPage !== null) {
        const peek = this.session.peekTexture(rightPage, 'right');
        if (peek) {
          this.rightPageMat.map = peek;
          this.rightPageMat.needsUpdate = true;
        } else {
          pendingVisible.push(
            this.session.getPageTexture(rightPage, 'right').then((tex) => {
              if (this.isDisposed || !tex) return;
              const latest = this.getSpreadPages(this.currentPage);
              if (latest.rightPage === rightPage && !this.isFlipping) {
                this.rightPageMat.map = tex;
                this.rightPageMat.needsUpdate = true;
                this.requestRender();
              }
            })
          );
        }
      } else {
        this.rightPageMat.map = this.isRtl
          ? this.coverEndpaperTex
          : this.blankPaperTex;
        this.rightPageMat.needsUpdate = true;
      }
    }

    if (pendingVisible.length > 0) {
      await Promise.all(pendingVisible);
    }

    const prefetchList: Array<{ page: number; side: PageSide }> = [];
    if (this.layoutMode === 'single') {
      prefetchList.push(
        { page: this.currentPage + 1, side: singleSide },
        { page: this.currentPage - 1, side: singleSide }
      );
      if (!this.isMobileDevice) {
        prefetchList.push({ page: this.currentPage + 2, side: singleSide });
      }
    } else if (this.isRtl) {
      const base = leftPage ?? rightPage ?? 1;
      prefetchList.push(
        { page: base + 1, side: 'right' },
        { page: base + 2, side: 'left' },
        { page: base + 3, side: 'right' },
        { page: base + 4, side: 'left' },
        { page: Math.max(1, base - 2), side: 'right' },
        { page: Math.max(1, base - 1), side: 'left' }
      );
    } else {
      const base = rightPage ?? leftPage ?? 1;
      prefetchList.push(
        { page: base + 1, side: 'left' },
        { page: base + 2, side: 'right' },
        { page: base + 3, side: 'left' },
        { page: base + 4, side: 'right' },
        { page: Math.max(1, base - 2), side: 'left' },
        { page: Math.max(1, base - 1), side: 'right' }
      );
    }
    this.session.prefetchPages(prefetchList);
    this.requestRender();
  }

  private startTurnAnimation(target: number): void {
    this.turnStartProgress = this.turnProgress;
    this.turnTarget = target;
    const dist = Math.abs(target - this.turnProgress);
    this.turnMotionSign = target >= this.turnProgress ? 1 : -1;
    this.turnAnimElapsed = 0;
    // Symmetric duration so both Right->Left and Left->Right flips glide with identical natural weight
    this.turnAnimDuration = clamp(dist * 0.64, 0.22, 0.66);
  }

  private beginTurnVisuals(
    direction: 'next' | 'prev',
    targetPage: number,
    initialProgress: number,
    cornerBias = 0
  ): void {
    this.clearHoverCurl();
    this.isFlipping = true;
    this.flipDirection = direction;
    this.pendingTargetPage = targetPage;
    this.turnProgress = clamp(initialProgress, 0, 1);
    this.turnStartProgress = this.turnProgress;
    this.cornerBias = clamp(cornerBias, -1, 1);

    const physicalRightToLeft = this.isPhysicalRightToLeft(direction);
    this.turnMotionSign = physicalRightToLeft ? 1 : -1;

    const cur = this.getSpreadPages(this.currentPage);
    const next = this.getSpreadPages(targetPage);

    if (this.layoutMode === 'single') {
      const singleSide = this.getSinglePageSide();
      if (this.isRtl) {
        const outgoing = direction === 'next' ? cur.leftPage : next.leftPage;
        const underneath = direction === 'next' ? next.leftPage : cur.leftPage;

        this.turningBackMat.map =
          (outgoing ? this.session.peekTexture(outgoing, singleSide) : null) ??
          this.leftPageMat.map ??
          this.blankPaperTex;
        this.turningBackMat.needsUpdate = true;
        this.turningFrontMat.map = this.blankPaperTex;
        this.turningFrontMat.needsUpdate = true;

        if (underneath) {
          const peekUnder = this.session.peekTexture(underneath, singleSide);
          if (peekUnder) {
            this.leftPageMat.map = peekUnder;
            this.leftPageMat.needsUpdate = true;
          } else {
            void this.session
              .getPageTexture(underneath, singleSide)
              .then((tex) => {
                if (!this.isDisposed && tex) {
                  this.leftPageMat.map = tex;
                  this.leftPageMat.needsUpdate = true;
                  this.requestRender();
                }
              });
          }
        }
        if (outgoing && !this.session.peekTexture(outgoing, singleSide)) {
          void this.session.getPageTexture(outgoing, singleSide).then((tex) => {
            if (!this.isDisposed && tex) {
              this.turningBackMat.map = tex;
              this.turningBackMat.needsUpdate = true;
              this.requestRender();
            }
          });
        }
      } else {
        const outgoing = direction === 'next' ? cur.rightPage : next.rightPage;
        const underneath = direction === 'next' ? next.rightPage : cur.rightPage;

        this.turningFrontMat.map =
          (outgoing ? this.session.peekTexture(outgoing, singleSide) : null) ??
          this.rightPageMat.map ??
          this.blankPaperTex;
        this.turningFrontMat.needsUpdate = true;
        this.turningBackMat.map = this.blankPaperTex;
        this.turningBackMat.needsUpdate = true;

        if (underneath) {
          const peekUnder = this.session.peekTexture(underneath, singleSide);
          if (peekUnder) {
            this.rightPageMat.map = peekUnder;
            this.rightPageMat.needsUpdate = true;
          } else {
            void this.session
              .getPageTexture(underneath, singleSide)
              .then((tex) => {
                if (!this.isDisposed && tex) {
                  this.rightPageMat.map = tex;
                  this.rightPageMat.needsUpdate = true;
                  this.requestRender();
                }
              });
          }
        }
        if (outgoing && !this.session.peekTexture(outgoing, singleSide)) {
          void this.session.getPageTexture(outgoing, singleSide).then((tex) => {
            if (!this.isDisposed && tex) {
              this.turningFrontMat.map = tex;
              this.turningFrontMat.needsUpdate = true;
              this.requestRender();
            }
          });
        }
      }
    } else if (physicalRightToLeft) {
      // Physical Right -> Left flip (t: 0 -> 1): LTR Next OR RTL Prev
      const frontTex = cur.rightPage
        ? this.session.peekTexture(cur.rightPage, 'right')
        : null;
      const backTex = next.leftPage
        ? this.session.peekTexture(next.leftPage, 'left')
        : null;
      const underRightTex = next.rightPage
        ? this.session.peekTexture(next.rightPage, 'right')
        : null;

      this.turningFrontMat.map =
        frontTex ?? this.rightPageMat.map ?? this.blankPaperTex;
      this.turningFrontMat.needsUpdate = true;

      this.turningBackMat.map = backTex ?? this.blankPaperTex;
      this.turningBackMat.needsUpdate = true;

      this.rightPageMat.map =
        next.rightPage === null
          ? this.isRtl
            ? this.coverEndpaperTex
            : this.blankPaperTex
          : underRightTex ?? this.blankPaperTex;
      this.rightPageMat.needsUpdate = true;

      if (next.leftPage && !backTex) {
        void this.session.getPageTexture(next.leftPage, 'left').then((tex) => {
          if (!this.isDisposed && tex && this.isFlipping) {
            this.turningBackMat.map = tex;
            this.turningBackMat.needsUpdate = true;
            this.requestRender();
          }
        });
      }
      if (next.rightPage && !underRightTex) {
        void this.session.getPageTexture(next.rightPage, 'right').then((tex) => {
          if (!this.isDisposed && tex) {
            this.rightPageMat.map = tex;
            this.rightPageMat.needsUpdate = true;
            this.requestRender();
          }
        });
      }
    } else {
      // Physical Left -> Right flip (t: 1 -> 0): LTR Prev OR RTL Next
      const backTex = cur.leftPage
        ? this.session.peekTexture(cur.leftPage, 'left')
        : null;
      const frontTex = next.rightPage
        ? this.session.peekTexture(next.rightPage, 'right')
        : null;
      const underLeftTex = next.leftPage
        ? this.session.peekTexture(next.leftPage, 'left')
        : null;

      this.turningBackMat.map =
        backTex ?? this.leftPageMat.map ?? this.blankPaperTex;
      this.turningBackMat.needsUpdate = true;

      this.turningFrontMat.map = frontTex ?? this.blankPaperTex;
      this.turningFrontMat.needsUpdate = true;

      this.leftPageMat.map =
        next.leftPage === null
          ? this.isRtl
            ? this.blankPaperTex
            : this.coverEndpaperTex
          : underLeftTex ?? this.blankPaperTex;
      this.leftPageMat.needsUpdate = true;

      if (next.rightPage && !frontTex) {
        void this.session.getPageTexture(next.rightPage, 'right').then((tex) => {
          if (!this.isDisposed && tex && this.isFlipping) {
            this.turningFrontMat.map = tex;
            this.turningFrontMat.needsUpdate = true;
            this.requestRender();
          }
        });
      }
      if (next.leftPage && !underLeftTex) {
        void this.session.getPageTexture(next.leftPage, 'left').then((tex) => {
          if (!this.isDisposed && tex) {
            this.leftPageMat.map = tex;
            this.leftPageMat.needsUpdate = true;
            this.requestRender();
          }
        });
      }
    }

    this.turningGroup.visible = true;
    this.updateTurningSheetGeometry(this.turnProgress, this.cornerBias);
    this.emitState();
    this.requestRender();
  }

  public turnNext(cornerBias = 0.25): boolean {
    if (this.isFlipping) return false;
    const target = this.getNextTargetPage();
    if (target === null) return false;

    ambientAudio.playPageFlip();
    const startP = this.isRtl ? 1 : 0;
    const endP = this.isRtl ? 0 : 1;
    this.beginTurnVisuals('next', target, startP, cornerBias);
    this.startTurnAnimation(endP);
    return true;
  }

  public turnPrev(cornerBias = 0.25): boolean {
    if (this.isFlipping) return false;
    const target = this.getPrevTargetPage();
    if (target === null) return false;

    ambientAudio.playPageFlip();
    const startP = this.isRtl ? 0 : 1;
    const endP = this.isRtl ? 1 : 0;
    this.beginTurnVisuals('prev', target, startP, cornerBias);
    this.startTurnAnimation(endP);
    return true;
  }

  public goToPage(page: number, animate = true): void {
    const safeTarget = clamp(Math.round(page), 1, this.pageCount);
    const curSpread = this.getSpreadPages(this.currentPage);
    const targetSpread = this.getSpreadPages(safeTarget);

    const sameView =
      curSpread.leftPage === targetSpread.leftPage &&
      curSpread.rightPage === targetSpread.rightPage;

    if (sameView) {
      this.currentPage = safeTarget;
      this.emitState();
      return;
    }

    if (!animate || this.isFlipping) {
      this.isFlipping = false;
      this.isDraggingTurn = false;
      this.turningGroup.visible = false;
      this.turnShadowMesh.visible = false;
      this.pendingTargetPage = null;
      this.currentPage = safeTarget;
      this.syncLayoutVisuals();
      void this.refreshVisibleTextures();
      this.emitState();
      return;
    }

    ambientAudio.playPageFlip();
    const dir: 'next' | 'prev' = safeTarget > this.currentPage ? 'next' : 'prev';
    const physicalRightToLeft = this.isPhysicalRightToLeft(dir);
    this.beginTurnVisuals(dir, safeTarget, physicalRightToLeft ? 0 : 1, 0.2);
    this.startTurnAnimation(physicalRightToLeft ? 1 : 0);
  }

  public setReadingDirection(direction: ReadingDirection): void {
    if (this.readingDirection === direction) return;
    this.readingDirection = direction;
    this.isFlipping = false;
    this.isDraggingTurn = false;
    this.turningGroup.visible = false;
    this.turnShadowMesh.visible = false;
    this.pendingTargetPage = null;
    this.clearHoverCurl();
    this.syncLayoutVisuals();
    void this.refreshVisibleTextures();
    this.emitState();
    this.requestRender();
  }

  public setLayoutMode(mode: ReaderLayoutMode): void {
    this.autoLayout = false;
    if (this.layoutMode === mode) return;
    this.layoutMode = mode;
    this.isFlipping = false;
    this.turningGroup.visible = false;
    this.turnShadowMesh.visible = false;
    this.resetZoom();
    this.syncLayoutVisuals();
    this.ambienceRig.applyMode(
      this.lightingMode,
      this.layoutMode,
      this.pageW,
      this.roomLight,
      this.theme,
      this.pageH
    );
    this.updateCameraFraming(
      Math.max(this.container.clientWidth, 320),
      Math.max(this.container.clientHeight, 360)
    );
    void this.refreshVisibleTextures();
    this.emitState();
    this.requestRender();
  }

  public setLightingMode(mode: LightingMode): void {
    this.lightingMode = mode;
    this.ambienceRig.applyMode(
      this.lightingMode,
      this.layoutMode,
      this.pageW,
      this.roomLight,
      this.theme,
      this.pageH
    );
    this.updateCameraFraming(
      Math.max(this.container.clientWidth, 320),
      Math.max(this.container.clientHeight, 360)
    );
    this.renderer.shadowMap.needsUpdate = true;
    this.requestRender();
  }

  public setZoom(nextZoom: number): void {
    this.targetZoom = clamp(nextZoom, 1, 2.2);
    if (this.targetZoom <= 1.02) {
      this.targetPanX = 0;
      this.targetPanY = 0;
    }
    this.emitState();
    this.requestRender();
  }

  public resetZoom(): void {
    this.targetZoom = 1;
    this.targetPanX = 0;
    this.targetPanY = 0;
    this.emitState();
    this.requestRender();
  }

  public applyReadingComfort(paperWarmth: number, roomLight: number): void {
    this.paperWarmth = clamp(paperWarmth, 0, 1);
    this.roomLight = clamp(roomLight, 0, 1);
    const isBrightStudio = this.theme === 'bright-paper';
    const isIvoryStudio = this.theme === 'ivory-studio';

    // Preserve authentic paper texture while tuning warmth cleanly across all 3 themes
    const warmthScale = isBrightStudio ? 0.68 : isIvoryStudio ? 0.92 : 1.0;
    const paperColor = new THREE.Color().setRGB(
      1,
      1 - this.paperWarmth * 0.045 * warmthScale,
      1 - this.paperWarmth * 0.125 * warmthScale
    );
    this.leftPageMat.color.copy(paperColor);
    this.rightPageMat.color.copy(paperColor);
    this.turningFrontMat.color.copy(paperColor);
    this.turningBackMat.color.copy(paperColor);

    this.ambienceRig.applyMode(
      this.lightingMode,
      this.layoutMode,
      this.pageW,
      this.roomLight,
      this.theme,
      this.pageH
    );

    // Calibrated exposure per theme tier: Warm Wood (cozy dark), Ivory Studio (balanced medium), Bright Studio (bright paper with deep jet-black ink)
    const themeExposureBias = isBrightStudio
      ? 0.025
      : isIvoryStudio
        ? 0.015
        : -0.02;
    this.renderer.toneMappingExposure =
      0.8 + this.roomLight * 0.34 + themeExposureBias;

    const sharpenVal =
      0.28 + this.roomLight * 0.4 + (isBrightStudio ? 0.14 : 0);
    const paperBrightVal =
      Math.max(0, this.roomLight - 0.48) * 0.14 + (isBrightStudio ? 0.05 : 0);
    const inkDarkenVal =
      0.32 + this.roomLight * 0.44 + (isBrightStudio ? 0.44 : 0.06);

    for (const u of this.sharpUniforms) {
      u.uSharpen.value = sharpenVal;
      u.uPaperBright.value = paperBrightVal;
      u.uInkDarken.value = inkDarkenVal;
    }

    this.renderer.shadowMap.needsUpdate = true;
    this.requestRender();
  }

  /**
   * Close, crisp full-viewport book framing aligned right near the top edge of the screen
   * with zero page cropping and zero wasted top gap, keeping the book centered on desktop Candlelight
   * and lifted cleanly on mobile portrait Candlelight.
   */
  private updateCameraFraming(width: number, height: number): void {
    const aspect = width / Math.max(height, 1);
    this.camera.aspect = aspect;

    const candleMarginW =
      this.lightingMode === 'candle' && this.layoutMode === 'spread'
        ? 1.3
        : 0;
    const candleMarginH =
      this.lightingMode === 'candle' && this.layoutMode === 'single'
        ? 0.52
        : 0;
    const targetW =
      this.layoutMode === 'single'
        ? this.pageW * 1.035
        : this.pageW * 2.04 + candleMarginW;
    const targetH = this.pageH * 1.028 + candleMarginH;

    const vFov = THREE.MathUtils.degToRad(this.camera.fov);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect);

    const distH = (targetH * 0.5) / Math.tan(vFov / 2);
    const distW = (targetW * 0.5) / Math.tan(hFov / 2);
    this.baseCamZ = clamp(Math.max(distH, distW), 3.05, 10.6);

    this.applyCameraTransform();
    this.camera.updateProjectionMatrix();
  }

  private applyCameraTransform(): void {
    const z = this.baseCamZ / this.zoom;
    // Desktop Candlelight: balanced book framing with clear wood gap so candle never slips under the cover
    const candleShiftX =
      this.lightingMode === 'candle' &&
      this.layoutMode === 'spread' &&
      this.zoom <= 1.05
        ? -0.28
        : 0;
    // Mobile Candlelight: keep candle higher and book lifted nicely upward
    const candleShiftY =
      this.lightingMode === 'candle' &&
      this.layoutMode === 'single' &&
      this.zoom <= 1.05
        ? 0.16
        : 0;
    this.camera.position.set(
      this.panX + candleShiftX,
      this.panY + candleShiftY - 0.022 / this.zoom,
      z
    );
    this.camera.lookAt(
      this.panX + candleShiftX,
      this.panY + candleShiftY,
      0
    );
  }

  /**
   * Exact 3D raycast against the open resting page meshes.
   * Only returns 'next' or 'prev' when the pointer is directly over the actual outer edge band
   * of a real page — never in the middle of the page text and never off the book onto the empty desk!
   */
  private detectBookEdgeHit(
    clientX: number,
    clientY: number,
    edgeFraction = 0.2
  ): { edge: 'none' | 'next' | 'prev'; side: 'none' | 'left' | 'right'; pageY: number } {
    const dom = this.renderer.domElement;
    const rect = dom.getBoundingClientRect();
    const nx = ((clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1;
    const ny = -((clientY - rect.top) / Math.max(rect.height, 1)) * 2 + 1;

    this.pointerNdc.set(nx, ny);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);

    const targets =
      this.layoutMode === 'spread'
        ? [this.rightPageMesh, this.leftPageMesh]
        : this.isRtl
          ? [this.leftPageMesh]
          : [this.rightPageMesh];

    const hits = this.raycaster.intersectObjects(targets, false);
    if (hits.length === 0) {
      return { edge: 'none', side: 'none', pageY: 0 };
    }

    const hit = hits[0];
    this.localHitPt.copy(hit.point);
    this.bookGroup.worldToLocal(this.localHitPt);

    const pageY = clamp(
      this.localHitPt.y / Math.max(this.pageH * 0.5, 0.01),
      -1,
      1
    );
    const outerThreshold = 1 - edgeFraction;

    if (hit.object === this.rightPageMesh) {
      const u = clamp(this.localHitPt.x / Math.max(this.pageW, 0.01), 0, 1);
      if (u >= outerThreshold) {
        const edge: 'next' | 'prev' = this.isRtl ? 'prev' : 'next';
        const canTurn =
          edge === 'next'
            ? this.getNextTargetPage() !== null
            : this.getPrevTargetPage() !== null;
        if (canTurn) return { edge, side: 'right', pageY };
      }
      if (this.layoutMode === 'single' && !this.isRtl && u <= edgeFraction) {
        if (this.getPrevTargetPage() !== null) {
          return { edge: 'prev', side: 'none', pageY };
        }
      }
      return { edge: 'none', side: 'none', pageY };
    }

    if (hit.object === this.leftPageMesh) {
      const u = clamp(-this.localHitPt.x / Math.max(this.pageW, 0.01), 0, 1);
      if (u >= outerThreshold) {
        const edge: 'next' | 'prev' = this.isRtl ? 'next' : 'prev';
        const canTurn =
          edge === 'next'
            ? this.getNextTargetPage() !== null
            : this.getPrevTargetPage() !== null;
        if (canTurn) return { edge, side: 'left', pageY };
      }
      if (this.layoutMode === 'single' && this.isRtl && u <= edgeFraction) {
        if (this.getPrevTargetPage() !== null) {
          return { edge: 'prev', side: 'none', pageY };
        }
      }
    }

    return { edge: 'none', side: 'none', pageY };
  }

  private clearHoverCurl(): void {
    const hadCurl =
      this.hoverCurlNext > 0.0005 || this.hoverCurlPrev > 0.0005;
    this.hoverCurlNext = 0;
    this.targetHoverCurlNext = 0;
    this.hoverCurlPrev = 0;
    this.targetHoverCurlPrev = 0;
    if (hadCurl) {
      this.applyHoverCurlDeformation('right', 0, 0);
      this.applyHoverCurlDeformation('left', 0, 0);
    }
  }

  /**
   * Gently bends the hovered outer edge / corner of a resting page upward in 3D,
   * giving an authentic physical "hand feel" before the user clicks or drags to turn.
   */
  private applyHoverCurlDeformation(
    side: 'left' | 'right',
    amount: number,
    hoverY: number
  ): void {
    const geo = side === 'right' ? this.rightPageGeo : this.leftPageGeo;
    const base =
      side === 'right' ? this.baseRightPositions : this.baseLeftPositions;
    if (!geo || !base) return;

    const pos = geo.attributes.position;
    const arr = pos.array as Float32Array;

    if (amount <= 0.0005) {
      arr.set(base);
      pos.needsUpdate = true;
      geo.computeVertexNormals();
      return;
    }

    const halfH = Math.max(this.pageH * 0.5, 0.01);
    const sign = side === 'right' ? 1 : -1;

    for (let i = 0; i < pos.count; i++) {
      const idx = i * 3;
      const bx = base[idx];
      const by = base[idx + 1];
      const bz = base[idx + 2];

      const u = clamp(Math.abs(bx) / this.pageW, 0, 1);
      if (u <= 0.66) {
        arr[idx] = bx;
        arr[idx + 1] = by;
        arr[idx + 2] = bz;
        continue;
      }

      // Smooth parabolic peel across outer 34% of the page width, focused around cursor Y
      const edgeT = (u - 0.66) / 0.34;
      const edgeMask = edgeT * edgeT * (1.25 - 0.25 * edgeT);
      const v = clamp(by / halfH, -1, 1);
      const dy = v - hoverY;
      const verticalWeight = 0.44 + 0.56 * Math.exp(-(dy * dy) / 0.85);
      const curl = amount * edgeMask * verticalWeight;

      // Lift upward in +Z and curve slightly inward along X (paper bends without stretching)
      arr[idx] = bx - sign * curl * 0.072;
      arr[idx + 1] = by;
      arr[idx + 2] = bz + curl * 0.23;
    }

    pos.needsUpdate = true;
    geo.computeVertexNormals();
  }

  private handlePointerLeave = (): void => {
    this.renderer.domElement.style.cursor = 'default';
    if (this.targetHoverCurlNext > 0 || this.targetHoverCurlPrev > 0) {
      this.targetHoverCurlNext = 0;
      this.targetHoverCurlPrev = 0;
      this.requestRender();
    }
  };

  private handlePointerDown = (e: PointerEvent): void => {
    this.callbacks.onUserActivity?.();
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    this.activePointerId = e.pointerId;
    this.pointerDownX = e.clientX;
    this.pointerDownY = e.clientY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.pointerDownTime = performance.now();

    if (this.zoom > 1.05) {
      this.isPanning = true;
      this.renderer.domElement.style.cursor = 'grabbing';
      this.renderer.domElement.setPointerCapture(e.pointerId);
      return;
    }

    if (this.isFlipping) return;
    this.renderer.domElement.setPointerCapture(e.pointerId);
  };

  private handlePointerMove = (e: PointerEvent): void => {
    this.callbacks.onUserActivity?.();

    const dom = this.renderer.domElement;
    const rect = dom.getBoundingClientRect();
    const relY = clamp((e.clientY - rect.top) / Math.max(rect.height, 1), 0, 1);

    // Pure hover feedback (mouse only, no button pressed): exact outer-edge raycast hand cursor + 3D page bend
    if (this.activePointerId === null) {
      if (e.pointerType === 'touch') return;

      if (this.zoom > 1.05) {
        dom.style.cursor = 'grab';
        if (this.targetHoverCurlNext > 0 || this.targetHoverCurlPrev > 0) {
          this.targetHoverCurlNext = 0;
          this.targetHoverCurlPrev = 0;
          this.requestRender();
        }
        return;
      }

      if (this.isFlipping) {
        dom.style.cursor = 'default';
        return;
      }

      const { edge, side, pageY } = this.detectBookEdgeHit(
        e.clientX,
        e.clientY,
        0.2
      );

      let rightTarget = 0;
      let leftTarget = 0;
      let nextCursor = 'default';

      if (edge !== 'none') {
        nextCursor = 'pointer';
        if (side === 'right') {
          rightTarget = 1;
          this.hoverYNext = pageY;
        } else if (side === 'left') {
          leftTarget = 1;
          this.hoverYPrev = pageY;
        }
      }

      dom.style.cursor = nextCursor;

      if (
        rightTarget !== this.targetHoverCurlNext ||
        leftTarget !== this.targetHoverCurlPrev ||
        rightTarget > 0 ||
        leftTarget > 0
      ) {
        this.targetHoverCurlNext = rightTarget;
        this.targetHoverCurlPrev = leftTarget;
        this.requestRender();
      }
      return;
    }

    if (this.activePointerId !== e.pointerId) return;

    if (this.isPanning) {
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;

      const panScale = 0.0042 / this.zoom;
      const maxPanX = this.pageW * (this.zoom - 1) * 0.72;
      const maxPanY = this.pageH * (this.zoom - 1) * 0.55;
      this.targetPanX = clamp(this.targetPanX - dx * panScale, -maxPanX, maxPanX);
      this.targetPanY = clamp(this.targetPanY + dy * panScale, -maxPanY, maxPanY);
      this.requestRender();
      return;
    }

    const totalDx = e.clientX - this.pointerDownX;
    const bias = (relY - 0.5) * 2;

    if (!this.isDraggingTurn && !this.isFlipping && Math.abs(totalDx) > 12) {
      // Drag Right->Left (totalDx < 0) = LTR Next / RTL Prev; Drag Left->Right (totalDx > 0) = LTR Prev / RTL Next
      const physicalRightToLeft = totalDx < 0;
      const dir: 'next' | 'prev' = physicalRightToLeft
        ? this.isRtl
          ? 'prev'
          : 'next'
        : this.isRtl
          ? 'next'
          : 'prev';
      const targetPage =
        dir === 'next' ? this.getNextTargetPage() : this.getPrevTargetPage();
      if (targetPage !== null) {
        this.isDraggingTurn = true;
        dom.style.cursor = 'grabbing';
        this.beginTurnVisuals(
          dir,
          targetPage,
          physicalRightToLeft ? 0.02 : 0.98,
          bias
        );
      }
    }

    if (this.isDraggingTurn) {
      const dragSpan = Math.max(rect.width * 0.48, 160);
      const physicalRightToLeft = this.isPhysicalRightToLeft(
        this.flipDirection
      );
      if (physicalRightToLeft) {
        this.turnProgress = clamp(-totalDx / dragSpan, 0.01, 0.99);
      } else {
        this.turnProgress = clamp(1 - totalDx / dragSpan, 0.01, 0.99);
      }
      this.cornerBias = bias;
      this.updateTurningSheetGeometry(this.turnProgress, this.cornerBias);
      this.requestRender();
    }

    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (this.activePointerId !== e.pointerId) return;
    this.activePointerId = null;

    if (this.renderer.domElement.hasPointerCapture(e.pointerId)) {
      this.renderer.domElement.releasePointerCapture(e.pointerId);
    }

    if (this.isPanning) {
      this.isPanning = false;
      this.renderer.domElement.style.cursor =
        this.zoom > 1.05 ? 'grab' : 'default';
      return;
    }

    const totalDx = e.clientX - this.pointerDownX;
    const totalDy = e.clientY - this.pointerDownY;
    const elapsed = Math.max(1, performance.now() - this.pointerDownTime);
    const rect = this.renderer.domElement.getBoundingClientRect();
    const relY = (e.clientY - rect.top) / Math.max(rect.height, 1);
    const bias = (relY - 0.5) * 2;

    if (this.isDraggingTurn) {
      this.isDraggingTurn = false;
      this.renderer.domElement.style.cursor = 'default';
      const flickSpeed = Math.abs(totalDx) / elapsed;
      const physicalRightToLeft = this.isPhysicalRightToLeft(
        this.flipDirection
      );
      if (physicalRightToLeft) {
        const commit =
          this.turnProgress > 0.28 || (totalDx < -35 && flickSpeed > 0.35);
        this.startTurnAnimation(commit ? 1 : 0);
        if (commit) ambientAudio.playPageFlip();
      } else {
        const commit =
          this.turnProgress < 0.72 || (totalDx > 35 && flickSpeed > 0.35);
        this.startTurnAnimation(commit ? 0 : 1);
        if (commit) ambientAudio.playPageFlip();
      }
      this.requestRender();
      return;
    }

    // Single tap/click flips when clicking near the actual outer left/right edge of the open book
    if (Math.hypot(totalDx, totalDy) < 12 && !this.isFlipping) {
      const { edge } = this.detectBookEdgeHit(e.clientX, e.clientY, 0.24);
      if (edge === 'next') {
        this.turnNext(bias);
      } else if (edge === 'prev') {
        this.turnPrev(bias);
      }
    }
  };

  private handleWheel = (e: WheelEvent): void => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      this.setZoom(this.targetZoom - e.deltaY * 0.002);
    }
  };

  private handleResize(): void {
    if (this.isDisposed) return;
    const width = Math.max(this.container.clientWidth, 320);
    const height = Math.max(this.container.clientHeight, 360);
    this.renderer.setSize(width, height);

    if (this.autoLayout) {
      const preferred: ReaderLayoutMode = width < 760 ? 'single' : 'spread';
      if (preferred !== this.layoutMode) {
        this.layoutMode = preferred;
        this.syncLayoutVisuals();
        this.ambienceRig.applyMode(
          this.lightingMode,
          this.layoutMode,
          this.pageW,
          this.roomLight,
          this.theme,
          this.pageH
        );
        void this.refreshVisibleTextures();
        this.emitState();
      }
    }

    this.updateCameraFraming(width, height);
    this.requestRender();
  }

  private emitState(): void {
    const { leftPage, rightPage } = this.getSpreadPages(this.currentPage);
    this.callbacks.onStateChange?.({
      currentPage: this.currentPage,
      leftPage,
      rightPage,
      pageCount: this.pageCount,
      layoutMode: this.layoutMode,
      readingDirection: this.readingDirection,
      zoom: this.targetZoom,
      isFlipping: this.isFlipping,
    });
  }

  private idleTimerId: number | null = null;

  public setAnimationPaused(paused: boolean): void {
    if (this.idleAnimationPaused === paused) return;
    this.idleAnimationPaused = paused;
    if (paused) {
      if (this.idleTimerId !== null) {
        window.clearTimeout(this.idleTimerId);
        this.idleTimerId = null;
      }
      if (this.rafId !== null && !this.isFlipping && !this.isDraggingTurn) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
    } else {
      this.requestRender();
    }
  }

  private requestRender(): void {
    if (this.isDisposed) return;
    if (this.idleTimerId !== null) {
      window.clearTimeout(this.idleTimerId);
      this.idleTimerId = null;
    }
    if (this.rafId !== null) return;
    this.lastFrameTime = performance.now();
    this.rafId = requestAnimationFrame(this.tick);
  }

  private tick = (now: number): void => {
    this.rafId = null;
    if (this.isDisposed) return;

    const dt = Math.min((now - this.lastFrameTime) / 1000, 0.05);
    this.lastFrameTime = now;

    const ambienceAnimating = this.idleAnimationPaused
      ? false
      : this.ambienceRig.update(now * 0.001);

    let needsImmediateFrame = false;

    // Silky book-settle opening entrance animation (~440ms cubic ease-out)
    if (this.openEntrance < 1) {
      this.openEntrance = Math.min(1, this.openEntrance + dt / 0.44);
      const ease = 1 - Math.pow(1 - this.openEntrance, 3);
      this.bookGroup.rotation.x = THREE.MathUtils.lerp(-0.16, -0.042, ease);
      this.bookGroup.position.y = THREE.MathUtils.lerp(-0.08, 0.014, ease);
      this.bookGroup.position.z = THREE.MathUtils.lerp(-0.28, 0, ease);
      this.bookGroup.scale.setScalar(THREE.MathUtils.lerp(0.92, 1.0, ease));
      if (this.openEntrance < 1) {
        needsImmediateFrame = true;
      }
    }

    // Smoothly animate tactile 3D edge-hover curl on left / right resting pages
    if (!this.isFlipping && !this.isDraggingTurn) {
      const hoverLerp = Math.min(1, dt * 13);
      if (
        this.rightPageMesh.visible &&
        (Math.abs(this.targetHoverCurlNext - this.hoverCurlNext) > 0.002 ||
          this.hoverCurlNext > 0.002)
      ) {
        this.hoverCurlNext +=
          (this.targetHoverCurlNext - this.hoverCurlNext) * hoverLerp;
        if (
          this.targetHoverCurlNext === 0 &&
          this.hoverCurlNext < 0.003
        ) {
          this.hoverCurlNext = 0;
        }
        this.applyHoverCurlDeformation(
          'right',
          this.hoverCurlNext,
          this.hoverYNext
        );
        if (Math.abs(this.targetHoverCurlNext - this.hoverCurlNext) > 0.002) {
          needsImmediateFrame = true;
        }
      }

      if (
        this.leftPageMesh.visible &&
        (Math.abs(this.targetHoverCurlPrev - this.hoverCurlPrev) > 0.002 ||
          this.hoverCurlPrev > 0.002)
      ) {
        this.hoverCurlPrev +=
          (this.targetHoverCurlPrev - this.hoverCurlPrev) * hoverLerp;
        if (
          this.targetHoverCurlPrev === 0 &&
          this.hoverCurlPrev < 0.003
        ) {
          this.hoverCurlPrev = 0;
        }
        this.applyHoverCurlDeformation(
          'left',
          this.hoverCurlPrev,
          this.hoverYPrev
        );
        if (Math.abs(this.targetHoverCurlPrev - this.hoverCurlPrev) > 0.002) {
          needsImmediateFrame = true;
        }
      }
    }

    const zoomDiff = this.targetZoom - this.zoom;
    const panXDiff = this.targetPanX - this.panX;
    const panYDiff = this.targetPanY - this.panY;
    if (
      Math.abs(zoomDiff) > 0.001 ||
      Math.abs(panXDiff) > 0.001 ||
      Math.abs(panYDiff) > 0.001
    ) {
      const k = Math.min(1, dt * 10);
      this.zoom += zoomDiff * k;
      this.panX += panXDiff * k;
      this.panY += panYDiff * k;
      this.applyCameraTransform();
      needsImmediateFrame = true;
    }

    if (this.isFlipping && !this.isDraggingTurn) {
      // 100% Symmetric ease-in-out timing curve: lifting right->left and landing left->right
      // move with identical unhurried grace on both single-page and 2-page spread views!
      this.turnAnimElapsed += dt;
      const rawP = clamp(
        this.turnAnimElapsed / Math.max(this.turnAnimDuration, 0.001),
        0,
        1
      );
      const cubicEase =
        rawP < 0.5
          ? 4 * rawP * rawP * rawP
          : 1 - Math.pow(-2 * rawP + 2, 3) / 2;
      const sineEase = 0.5 - 0.5 * Math.cos(rawP * Math.PI);
      const eased = cubicEase * 0.65 + sineEase * 0.35;

      this.turnProgress = clamp(
        THREE.MathUtils.lerp(this.turnStartProgress, this.turnTarget, eased),
        0,
        1
      );
      this.updateTurningSheetGeometry(this.turnProgress, this.cornerBias);

      if (rawP < 1 && Math.abs(this.turnTarget - this.turnProgress) > 0.0015) {
        needsImmediateFrame = true;
      } else {
        const physicalRightToLeft = this.isPhysicalRightToLeft(
          this.flipDirection
        );
        const committed = physicalRightToLeft
          ? this.turnTarget === 1
          : this.turnTarget === 0;

        if (committed && this.pendingTargetPage !== null) {
          this.currentPage = this.pendingTargetPage;
        }

        this.isFlipping = false;
        this.pendingTargetPage = null;
        this.turningGroup.visible = false;
        this.turnShadowMesh.visible = false;
        this.syncLayoutVisuals();
        void this.refreshVisibleTextures();
        this.emitState();
        needsImmediateFrame = true;
      }
    }

    const renderStart = performance.now();
    this.renderer.render(this.scene, this.camera);
    const renderMs = performance.now() - renderStart;

    if (needsImmediateFrame || this.isDraggingTurn) {
      this.rafId = requestAnimationFrame(this.tick);
    } else if (ambienceAnimating && !this.idleAnimationPaused) {
      // Adaptive GPU-breathing interval for idle Window Daylight / Candlelight:
      // keeps mobile phones cool & UI touches 100% instant while running silky 60fps during interactions!
      const minGap = this.isMobileDevice ? 48 : 34;
      const waitMs = Math.min(320, Math.max(minGap, Math.round(renderMs * 2.4)));
      this.idleTimerId = window.setTimeout(() => {
        this.idleTimerId = null;
        this.requestRender();
      }, waitMs);
    }
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    if (this.idleTimerId !== null) {
      window.clearTimeout(this.idleTimerId);
      this.idleTimerId = null;
    }
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  };

  private handleContextRestored = (): void => {
    if (this.isDisposed) return;
    this.renderer.shadowMap.needsUpdate = true;
    this.requestRender();
  };

  public dispose(): void {
    this.isDisposed = true;
    if (this.idleTimerId !== null) {
      window.clearTimeout(this.idleTimerId);
      this.idleTimerId = null;
    }
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.resizeObserver.disconnect();

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    dom.removeEventListener('pointermove', this.handlePointerMove);
    dom.removeEventListener('pointerup', this.handlePointerUp);
    dom.removeEventListener('pointercancel', this.handlePointerUp);
    dom.removeEventListener('pointerleave', this.handlePointerLeave);
    dom.removeEventListener('wheel', this.handleWheel);
    dom.removeEventListener('webglcontextlost', this.handleContextLost);
    dom.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.ambienceRig.dispose();
    this.envRT.dispose();
    this.leftStackMesh.geometry.dispose();
    this.rightStackMesh.geometry.dispose();

    for (const item of this.disposables) {
      item.dispose();
    }
    this.disposables = [];

    this.renderer.dispose();
    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }
}
