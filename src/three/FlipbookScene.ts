import * as THREE from 'three';
import { ambientAudio } from '../services/ambientAudio';
import {
  PdfBookSession,
  type PageSide,
} from '../services/pdfPageRenderer';
import type { BookRecord, LightingMode, ShelfTheme } from '../types/book';
import { clamp } from '../utils/format';
import { AmbienceRig } from './ambienceRig';
import {
  createPaperEdgeTexture,
  createPaperSurfaceTexture,
  createWoodTexture,
  pickBookBindingPalette,
  SHELF_THEME_PALETTES,
} from './textures';

export type ReaderLayoutMode = 'spread' | 'single';

export interface FlipbookStateSnapshot {
  currentPage: number;
  leftPage: number | null;
  rightPage: number | null;
  pageCount: number;
  layoutMode: ReaderLayoutMode;
  zoom: number;
  isFlipping: boolean;
}

export interface FlipbookSceneCallbacks {
  onStateChange?: (snapshot: FlipbookStateSnapshot) => void;
  onUserActivity?: () => void;
}

const SHEET_SEG_X = 32;
const SHEET_SEG_Y = 12;
const REST_SEG_X = 26;
const REST_SEG_Y = 10;

function organicPageArch(u: number): number {
  // u in [0, 1] from spine (0) to outer fore-edge (1)
  return Math.sin(Math.pow(clamp(u, 0, 1), 0.72) * Math.PI) * 0.125 + 0.012;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

/**
 * Modular Three.js 3D Flipbook Engine.
 * Supports adaptive 2-page spread (desktop/landscape) and 1-page curved focus view (mobile/portrait),
 * interactive drag-to-curl physics, dynamic left/right paper stack thickness, and smooth zoom/pan.
 */
export class FlipbookScene {
  private container: HTMLElement;
  private book: BookRecord;
  private session: PdfBookSession;
  private callbacks: FlipbookSceneCallbacks;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;

  // Lighting (cleanly exposed for Phase 4 Candle/Window/Lamp/Dark modes)
  private ambientLight: THREE.HemisphereLight;
  private keyLight: THREE.DirectionalLight;
  private fillLight: THREE.DirectionalLight;
  private deskMesh: THREE.Mesh;
  private deskWoodTex: THREE.CanvasTexture;
  private deskMat: THREE.MeshStandardMaterial;
  private ambienceRig: AmbienceRig;

  // Book geometry & materials
  private bookGroup = new THREE.Group();
  private pageW = 2.0;
  private pageH = 2.75;
  private maxStackDepth = 0.24;

  private paperEdgeTex: THREE.CanvasTexture;
  private blankPaperTex: THREE.CanvasTexture;
  private coverEndpaperTex: THREE.CanvasTexture;

  private leftBoardMesh!: THREE.Mesh;
  private rightBoardMesh!: THREE.Mesh;
  private spineMesh!: THREE.Mesh;
  private leftStackMesh!: THREE.Mesh;
  private rightStackMesh!: THREE.Mesh;

  private leftPageMesh!: THREE.Mesh;
  private rightPageMesh!: THREE.Mesh;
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
  private pageCount: number;
  private currentPage: number;
  private layoutMode: ReaderLayoutMode;
  private autoLayout = true;
  private lightingMode: LightingMode = 'lamp';
  private paperWarmth = 0.22;
  private deskDimness = 0.2;

  // Camera zoom & pan
  private zoom = 1;
  private targetZoom = 1;
  private panX = 0;
  private panY = 0;
  private targetPanX = 0;
  private targetPanY = 0;
  private baseCamZ = 5.2;

  // Interactive page turn / drag state
  private isFlipping = false;
  private isDraggingTurn = false;
  private isPanning = false;
  private flipDirection: 'next' | 'prev' = 'next';
  private turnProgress = 0; // 0 = sitting on right side, 1 = sitting on left side
  private turnTarget = 0;
  private turnVelocity = 0;
  private cornerBias = 0; // -1 (top) .. +1 (bottom)
  private pendingTargetPage: number | null = null;

  private pointerDownX = 0;
  private pointerDownY = 0;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private pointerDownTime = 0;
  private activePointerId: number | null = null;

  // Render loop (on-demand)
  private rafId: number | null = null;
  private lastFrameTime = 0;
  private isDisposed = false;
  private resizeObserver: ResizeObserver;
  private disposables: Array<{ dispose: () => void }> = [];

  constructor(
    container: HTMLElement,
    book: BookRecord,
    session: PdfBookSession,
    initialTheme: ShelfTheme,
    initialPage: number,
    callbacks: FlipbookSceneCallbacks = {}
  ) {
    this.container = container;
    this.book = book;
    this.session = session;
    this.callbacks = callbacks;
    this.pageCount = Math.max(1, session.pageCount || book.pageCount);
    this.currentPage = clamp(initialPage, 1, this.pageCount);

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 360);
    this.layoutMode = width < 760 ? 'single' : 'spread';

    const aspect = clamp(
      session.pageAspectRatio || book.coverAspectRatio || 0.72,
      0.58,
      0.88
    );
    this.pageH = 2.86;
    this.pageW = this.pageH * aspect;
    this.maxStackDepth = clamp(
      0.08 + Math.log10(this.pageCount + 1) * 0.085,
      0.09,
      0.28
    );

    // Renderer
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);

    const palette = SHELF_THEME_PALETTES[initialTheme];
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(palette.background);

    this.camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 40);

    // Warm desk study lighting
    this.ambientLight = new THREE.HemisphereLight(0xfff1dc, 0x261810, 0.92);
    this.scene.add(this.ambientLight);

    this.keyLight = new THREE.DirectionalLight(0xffe5be, 1.55);
    this.keyLight.position.set(1.8, 3.6, 6.2);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 18;
    this.keyLight.shadow.camera.left = -4.5;
    this.keyLight.shadow.camera.right = 4.5;
    this.keyLight.shadow.camera.top = 3.5;
    this.keyLight.shadow.camera.bottom = -3.5;
    this.keyLight.shadow.bias = -0.0005;
    this.scene.add(this.keyLight);

    this.fillLight = new THREE.DirectionalLight(0xdfe8f5, 0.48);
    this.fillLight.position.set(-4.2, -1.5, 4.4);
    this.scene.add(this.fillLight);

    // Wooden desk surface behind/under the open book
    this.deskWoodTex = createWoodTexture(
      palette.backPanelBase,
      palette.backPanelGrain,
      palette.woodBase,
      true
    );
    this.deskWoodTex.repeat.set(3, 3);
    this.deskMat = new THREE.MeshStandardMaterial({
      map: this.deskWoodTex,
      roughness: 0.78,
      metalness: 0.04,
      color: new THREE.Color(0xc8b8a4),
    });
    const deskGeo = new THREE.PlaneGeometry(24, 18);
    this.disposables.push(deskGeo, this.deskWoodTex, this.deskMat);
    this.deskMesh = new THREE.Mesh(deskGeo, this.deskMat);
    this.deskMesh.position.set(0, 0, -0.34);
    this.deskMesh.receiveShadow = true;
    this.scene.add(this.deskMesh);

    this.ambienceRig = new AmbienceRig(
      this.scene,
      this.deskMat,
      this.ambientLight,
      this.keyLight,
      this.fillLight
    );

    this.paperEdgeTex = createPaperEdgeTexture(this.paperWarmth);
    this.blankPaperTex = createPaperSurfaceTexture();
    this.coverEndpaperTex = createPaperSurfaceTexture(this.book.title);
    this.disposables.push(
      this.paperEdgeTex,
      this.blankPaperTex,
      this.coverEndpaperTex
    );

    this.buildBookGeometry();
    this.scene.add(this.bookGroup);

    // Subtle organic reading tilt so the open book looks tactile & three-dimensional
    this.bookGroup.rotation.x = -0.045;

    this.updateCameraFraming(width, height);
    this.setLightingMode(this.lightingMode);
    this.applyReadingComfort(this.paperWarmth, this.deskDimness);
    this.syncLayoutVisuals();
    void this.refreshVisibleTextures();

    // Pointer listeners for drag-to-flip, click-to-turn, and zoomed pan
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.handlePointerDown);
    dom.addEventListener('pointermove', this.handlePointerMove);
    dom.addEventListener('pointerup', this.handlePointerUp);
    dom.addEventListener('pointercancel', this.handlePointerUp);
    dom.addEventListener('wheel', this.handleWheel, { passive: false });

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.emitState();
    this.requestRender();
  }

  private buildBookGeometry(): void {
    const palette = pickBookBindingPalette(this.book.id + this.book.title);
    const boardMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(palette.bg),
      roughness: 0.68,
      metalness: 0.08,
    });
    const stackEdgeMat = new THREE.MeshStandardMaterial({
      map: this.paperEdgeTex,
      roughness: 0.9,
      metalness: 0.0,
    });
    this.disposables.push(boardMat, stackEdgeMat);

    const boardPadW = 0.09;
    const boardPadH = 0.12;
    const boardThick = 0.04;

    // Hardcover Boards
    const boardGeo = new THREE.BoxGeometry(
      this.pageW + boardPadW,
      this.pageH + boardPadH,
      boardThick
    );
    this.disposables.push(boardGeo);

    this.leftBoardMesh = new THREE.Mesh(boardGeo, boardMat);
    this.leftBoardMesh.position.set(
      -(this.pageW + boardPadW) / 2,
      0,
      -this.maxStackDepth - boardThick / 2
    );
    this.leftBoardMesh.castShadow = true;
    this.leftBoardMesh.receiveShadow = true;
    this.bookGroup.add(this.leftBoardMesh);

    this.rightBoardMesh = new THREE.Mesh(boardGeo, boardMat);
    this.rightBoardMesh.position.set(
      (this.pageW + boardPadW) / 2,
      0,
      -this.maxStackDepth - boardThick / 2
    );
    this.rightBoardMesh.castShadow = true;
    this.rightBoardMesh.receiveShadow = true;
    this.bookGroup.add(this.rightBoardMesh);

    // Central leather spine
    const spineGeo = new THREE.BoxGeometry(0.16, this.pageH + boardPadH, 0.05);
    this.disposables.push(spineGeo);
    this.spineMesh = new THREE.Mesh(spineGeo, boardMat);
    this.spineMesh.position.set(0, 0, -this.maxStackDepth - 0.025);
    this.spineMesh.castShadow = true;
    this.bookGroup.add(this.spineMesh);

    // Dynamic Left & Right Paper Stacks (unit Z scaled dynamically by reading progress)
    const stackGeo = new THREE.BoxGeometry(this.pageW - 0.02, this.pageH - 0.02, 1);
    this.disposables.push(stackGeo);

    this.leftStackMesh = new THREE.Mesh(stackGeo, stackEdgeMat);
    this.leftStackMesh.castShadow = true;
    this.leftStackMesh.receiveShadow = true;
    this.bookGroup.add(this.leftStackMesh);

    this.rightStackMesh = new THREE.Mesh(stackGeo, stackEdgeMat);
    this.rightStackMesh.castShadow = true;
    this.rightStackMesh.receiveShadow = true;
    this.bookGroup.add(this.rightStackMesh);

    // Curved Resting Left Page (x in [-pageW, 0])
    const leftGeo = this.createCurvedRestingPageGeometry('left');
    this.leftPageMat = new THREE.MeshStandardMaterial({
      map: this.coverEndpaperTex,
      roughness: 0.88,
      metalness: 0.0,
    });
    this.disposables.push(leftGeo, this.leftPageMat);
    this.leftPageMesh = new THREE.Mesh(leftGeo, this.leftPageMat);
    this.leftPageMesh.receiveShadow = true;
    this.bookGroup.add(this.leftPageMesh);

    // Curved Resting Right Page (x in [0, pageW])
    const rightGeo = this.createCurvedRestingPageGeometry('right');
    this.rightPageMat = new THREE.MeshStandardMaterial({
      map: this.blankPaperTex,
      roughness: 0.88,
      metalness: 0.0,
    });
    this.disposables.push(rightGeo, this.rightPageMat);
    this.rightPageMesh = new THREE.Mesh(rightGeo, this.rightPageMat);
    this.rightPageMesh.receiveShadow = true;
    this.bookGroup.add(this.rightPageMesh);

    // Turning Sheet (double-face curved mesh)
    this.turningFrontGeo = new THREE.PlaneGeometry(
      this.pageW,
      this.pageH,
      SHEET_SEG_X,
      SHEET_SEG_Y
    );
    this.turningBackGeo = new THREE.PlaneGeometry(
      this.pageW,
      this.pageH,
      SHEET_SEG_X,
      SHEET_SEG_Y
    );

    // Flip horizontal UV on the back face so when turned 180deg onto the left side, text reads upright!
    const backUv = this.turningBackGeo.attributes.uv;
    for (let i = 0; i < backUv.count; i++) {
      backUv.setX(i, 1 - backUv.getX(i));
    }
    backUv.needsUpdate = true;

    this.turningFrontMat = new THREE.MeshStandardMaterial({
      map: this.blankPaperTex,
      roughness: 0.86,
      metalness: 0.0,
      side: THREE.FrontSide,
    });
    this.turningBackMat = new THREE.MeshStandardMaterial({
      map: this.blankPaperTex,
      roughness: 0.86,
      metalness: 0.0,
      side: THREE.BackSide,
    });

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

    // Soft cast shadow plane moving across resting pages during a turn
    const shadowGeo = new THREE.PlaneGeometry(this.pageW * 0.42, this.pageH);
    this.turnShadowMat = new THREE.MeshBasicMaterial({
      color: 0x120a05,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.disposables.push(shadowGeo, this.turnShadowMat);
    this.turnShadowMesh = new THREE.Mesh(shadowGeo, this.turnShadowMat);
    this.turnShadowMesh.position.set(0, 0, 0.145);
    this.turnShadowMesh.visible = false;
    this.bookGroup.add(this.turnShadowMesh);
  }

  private createCurvedRestingPageGeometry(
    side: 'left' | 'right'
  ): THREE.PlaneGeometry {
    const geo = new THREE.PlaneGeometry(
      this.pageW,
      this.pageH,
      REST_SEG_X,
      REST_SEG_Y
    );
    const pos = geo.attributes.position;

    for (let i = 0; i < pos.count; i++) {
      const origX = pos.getX(i); // [-pageW/2, +pageW/2]
      const x = side === 'right' ? origX + this.pageW / 2 : origX - this.pageW / 2;
      const u = Math.abs(x) / this.pageW; // 0 at spine, 1 at outer fore-edge
      const z = organicPageArch(u);
      pos.setXYZ(i, x, pos.getY(i), z);
    }

    pos.needsUpdate = true;
    geo.computeVertexNormals();
    return geo;
  }

  /**
   * Computes real-time 3D curved page-curl vertices for the turning sheet.
   * t = 0 lies flush on right side; t = 1 lies flush on left side.
   */
  private updateTurningSheetGeometry(t: number, cornerBias: number): void {
    const clampedT = clamp(t, 0, 1);
    const curlStrength = Math.sin(clampedT * Math.PI);
    const pivotAngle = clampedT * Math.PI;

    const frontPos = this.turningFrontGeo.attributes.position;
    const backPos = this.turningBackGeo.attributes.position;
    const cols = SHEET_SEG_X + 1;
    const rows = SHEET_SEG_Y + 1;

    for (let row = 0; row < rows; row++) {
      const vNorm = row / SHEET_SEG_Y; // 0 (top) .. 1 (bottom)
      const y = (0.5 - vNorm) * this.pageH;
      // Subtle vertical corner lead/lag when dragging from top or bottom corner
      const cornerSkew = cornerBias * (vNorm - 0.5) * 0.32 * curlStrength;

      for (let col = 0; col < cols; col++) {
        const u = col / SHEET_SEG_X; // 0 at spine .. 1 at outer fore-edge
        const idx = row * cols + col;

        // Flexible paper bend: outer edge trails behind the spine angle mid-flip
        const flexLag = Math.pow(u, 1.35) * 0.44 * curlStrength;
        const angle = clamp(pivotAngle - flexLag - cornerSkew, 0, Math.PI);
        const radius = u * this.pageW;

        const x = Math.cos(angle) * radius;
        const liftArch =
          Math.sin(angle) * radius * 0.86 +
          organicPageArch(u) * (1 - curlStrength * 0.62) +
          0.014;

        // Tiny normal offset prevents any Z-fighting between front and back faces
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

    // Update moving soft shadow across resting pages underneath
    this.turnShadowMesh.visible = curlStrength > 0.02;
    this.turnShadowMesh.position.x = Math.cos(pivotAngle) * this.pageW * 0.46;
    this.turnShadowMat.opacity = curlStrength * 0.22;
  }

  /**
   * Computes which PDF page numbers belong on the left and right sides for a given currentPage.
   * Spread mode follows true physical book pagination:
   * Page 1 (Cover/Title) sits on the right; Page 2-3, 4-5, etc. form facing spreads.
   */
  public getSpreadPages(page = this.currentPage): {
    leftPage: number | null;
    rightPage: number | null;
  } {
    const safe = clamp(page, 1, this.pageCount);
    if (this.layoutMode === 'single') {
      return { leftPage: null, rightPage: safe };
    }
    if (safe === 1) {
      return { leftPage: null, rightPage: 1 };
    }
    const leftPage = safe % 2 === 0 ? safe : safe - 1;
    const rightPage = leftPage + 1 <= this.pageCount ? leftPage + 1 : null;
    return { leftPage, rightPage };
  }

  private getNextTargetPage(): number | null {
    if (this.layoutMode === 'single') {
      return this.currentPage < this.pageCount ? this.currentPage + 1 : null;
    }
    const { rightPage } = this.getSpreadPages(this.currentPage);
    if (rightPage === null || rightPage >= this.pageCount) return null;
    return rightPage + 1;
  }

  private getPrevTargetPage(): number | null {
    if (this.layoutMode === 'single') {
      return this.currentPage > 1 ? this.currentPage - 1 : null;
    }
    const { leftPage } = this.getSpreadPages(this.currentPage);
    if (leftPage === null) return null;
    if (leftPage <= 2) return 1;
    return leftPage - 2;
  }

  /**
   * Updates book group centering & dynamic paper stack thickness based on layout & progress.
   */
  private syncLayoutVisuals(): void {
    const progress =
      this.pageCount > 1 ? (this.currentPage - 1) / (this.pageCount - 1) : 0;

    if (this.layoutMode === 'single') {
      // Center the right/active single page right in the middle of the screen
      this.bookGroup.position.x = -this.pageW / 2;
      this.leftBoardMesh.visible = false;
      this.leftStackMesh.visible = false;
      this.leftPageMesh.visible = false;
      this.spineMesh.visible = true;
      this.spineMesh.position.x = -0.04;

      const rightThickness = Math.max(0.025, (1 - progress * 0.65) * this.maxStackDepth);
      this.rightStackMesh.visible = true;
      this.rightStackMesh.scale.z = rightThickness;
      this.rightStackMesh.position.set(
        this.pageW / 2,
        0,
        -rightThickness / 2
      );
      this.rightBoardMesh.visible = true;
      this.rightBoardMesh.position.z = -rightThickness - 0.025;
      this.spineMesh.position.z = -rightThickness - 0.02;
    } else {
      // True 2-page spread centered at spine x = 0
      this.bookGroup.position.x = 0;
      this.leftBoardMesh.visible = true;
      this.rightBoardMesh.visible = true;
      this.spineMesh.visible = true;
      this.spineMesh.position.x = 0;
      this.leftPageMesh.visible = true;
      this.rightPageMesh.visible = true;

      const leftThickness = Math.max(0.02, progress * this.maxStackDepth);
      const rightThickness = Math.max(0.02, (1 - progress) * this.maxStackDepth);

      this.leftStackMesh.visible = true;
      this.leftStackMesh.scale.z = leftThickness;
      this.leftStackMesh.position.set(
        -this.pageW / 2,
        0,
        -leftThickness / 2
      );

      this.rightStackMesh.visible = true;
      this.rightStackMesh.scale.z = rightThickness;
      this.rightStackMesh.position.set(
        this.pageW / 2,
        0,
        -rightThickness / 2
      );

      this.leftBoardMesh.position.z = -leftThickness - 0.025;
      this.rightBoardMesh.position.z = -rightThickness - 0.025;
      this.spineMesh.position.z = -Math.max(leftThickness, rightThickness) - 0.02;
    }
  }

  private async refreshVisibleTextures(): Promise<void> {
    const { leftPage, rightPage } = this.getSpreadPages(this.currentPage);
    const sideRight: PageSide = this.layoutMode === 'single' ? 'single' : 'right';

    // Apply immediately if cached, else render asynchronously
    if (this.layoutMode === 'spread') {
      if (leftPage !== null) {
        const peek = this.session.peekTexture(leftPage, 'left');
        if (peek) {
          this.leftPageMat.map = peek;
          this.leftPageMat.needsUpdate = true;
        } else {
          void this.session.getPageTexture(leftPage, 'left').then((tex) => {
            if (this.isDisposed || !tex) return;
            const latest = this.getSpreadPages(this.currentPage);
            if (latest.leftPage === leftPage && !this.isFlipping) {
              this.leftPageMat.map = tex;
              this.leftPageMat.needsUpdate = true;
              this.requestRender();
            }
          });
        }
      } else {
        this.leftPageMat.map = this.coverEndpaperTex;
        this.leftPageMat.needsUpdate = true;
      }
    }

    if (rightPage !== null) {
      const peek = this.session.peekTexture(rightPage, sideRight);
      if (peek) {
        this.rightPageMat.map = peek;
        this.rightPageMat.needsUpdate = true;
      } else {
        void this.session.getPageTexture(rightPage, sideRight).then((tex) => {
          if (this.isDisposed || !tex) return;
          const latest = this.getSpreadPages(this.currentPage);
          if (latest.rightPage === rightPage && !this.isFlipping) {
            this.rightPageMat.map = tex;
            this.rightPageMat.needsUpdate = true;
            this.requestRender();
          }
        });
      }
    } else {
      this.rightPageMat.map = this.blankPaperTex;
      this.rightPageMat.needsUpdate = true;
    }

    // Background prefetch adjacent pages so next/prev turns are instantaneous
    const prefetchList: Array<{ page: number; side: PageSide }> = [];
    if (this.layoutMode === 'single') {
      prefetchList.push(
        { page: this.currentPage + 1, side: 'single' },
        { page: this.currentPage + 2, side: 'single' },
        { page: this.currentPage - 1, side: 'single' }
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

  /**
   * Prepares textures for a smooth forward or backward page turn without visual popping.
   */
  private beginTurnVisuals(
    direction: 'next' | 'prev',
    targetPage: number,
    initialProgress: number,
    cornerBias = 0
  ): void {
    this.isFlipping = true;
    this.flipDirection = direction;
    this.pendingTargetPage = targetPage;
    this.turnProgress = clamp(initialProgress, 0, 1);
    this.cornerBias = clamp(cornerBias, -1, 1);

    const cur = this.getSpreadPages(this.currentPage);
    const next = this.getSpreadPages(targetPage);

    if (this.layoutMode === 'single') {
      const outgoing = direction === 'next' ? cur.rightPage : next.rightPage;
      const underneath = direction === 'next' ? next.rightPage : cur.rightPage;

      this.turningFrontMat.map =
        (outgoing ? this.session.peekTexture(outgoing, 'single') : null) ??
        this.rightPageMat.map ??
        this.blankPaperTex;
      this.turningFrontMat.needsUpdate = true;
      this.turningBackMat.map = this.blankPaperTex;
      this.turningBackMat.needsUpdate = true;

      if (underneath) {
        const peekUnder = this.session.peekTexture(underneath, 'single');
        if (peekUnder) {
          this.rightPageMat.map = peekUnder;
          this.rightPageMat.needsUpdate = true;
        } else {
          void this.session.getPageTexture(underneath, 'single').then((tex) => {
            if (!this.isDisposed && tex) {
              this.rightPageMat.map = tex;
              this.rightPageMat.needsUpdate = true;
              this.requestRender();
            }
          });
        }
      }
      if (outgoing && !this.session.peekTexture(outgoing, 'single')) {
        void this.session.getPageTexture(outgoing, 'single').then((tex) => {
          if (!this.isDisposed && tex) {
            this.turningFrontMat.map = tex;
            this.turningFrontMat.needsUpdate = true;
            this.requestRender();
          }
        });
      }
    } else if (direction === 'next') {
      // Forward spread turn: right page peels over to left!
      // Front of turning sheet = cur.rightPage
      // Back of turning sheet = next.leftPage
      // Underneath right resting page = next.rightPage
      const frontTex = cur.rightPage
        ? this.session.peekTexture(cur.rightPage, 'right')
        : null;
      const backTex = next.leftPage
        ? this.session.peekTexture(next.leftPage, 'left')
        : null;
      const underRightTex = next.rightPage
        ? this.session.peekTexture(next.rightPage, 'right')
        : null;

      this.turningFrontMat.map = frontTex ?? this.rightPageMat.map ?? this.blankPaperTex;
      this.turningFrontMat.needsUpdate = true;

      this.turningBackMat.map = backTex ?? this.blankPaperTex;
      this.turningBackMat.needsUpdate = true;

      this.rightPageMat.map =
        next.rightPage === null
          ? this.blankPaperTex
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
      // Backward spread turn: left page peels back to right!
      // Back of turning sheet (visible at t=1 on left) = cur.leftPage
      // Front of turning sheet (lands at t=0 on right) = next.rightPage
      // Underneath left resting page = next.leftPage (or coverEndpaper)
      const backTex = cur.leftPage
        ? this.session.peekTexture(cur.leftPage, 'left')
        : null;
      const frontTex = next.rightPage
        ? this.session.peekTexture(next.rightPage, 'right')
        : null;
      const underLeftTex = next.leftPage
        ? this.session.peekTexture(next.leftPage, 'left')
        : null;

      this.turningBackMat.map = backTex ?? this.leftPageMat.map ?? this.blankPaperTex;
      this.turningBackMat.needsUpdate = true;

      this.turningFrontMat.map = frontTex ?? this.blankPaperTex;
      this.turningFrontMat.needsUpdate = true;

      this.leftPageMat.map =
        next.leftPage === null
          ? this.coverEndpaperTex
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
    this.beginTurnVisuals('next', target, 0, cornerBias);
    this.turnTarget = 1;
    this.turnVelocity = 0;
    return true;
  }

  public turnPrev(cornerBias = 0.25): boolean {
    if (this.isFlipping) return false;
    const target = this.getPrevTargetPage();
    if (target === null) return false;

    ambientAudio.playPageFlip();
    this.beginTurnVisuals('prev', target, 1, cornerBias);
    this.turnTarget = 0;
    this.turnVelocity = 0;
    return true;
  }

  /**
   * Jumps to any target page (e.g. from Table of Contents or scrubber) with a
   * crisp 3D page-turn animation in the appropriate direction.
   */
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
    this.beginTurnVisuals(dir, safeTarget, dir === 'next' ? 0 : 1, 0.2);
    this.turnTarget = dir === 'next' ? 1 : 0;
    this.turnVelocity = 0;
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
      this.deskDimness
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
      this.deskDimness
    );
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

  /**
   * Adjusts warm paper tint and ambient room dimness while preserving the active lighting mode.
   */
  public applyReadingComfort(paperWarmth: number, deskDimness: number): void {
    this.paperWarmth = clamp(paperWarmth, 0, 1);
    this.deskDimness = clamp(deskDimness, 0, 1);

    const paperColor = new THREE.Color().setRGB(
      1,
      1 - this.paperWarmth * 0.065,
      1 - this.paperWarmth * 0.16
    );
    this.leftPageMat.color.copy(paperColor);
    this.rightPageMat.color.copy(paperColor);
    this.turningFrontMat.color.copy(paperColor);
    this.turningBackMat.color.copy(paperColor);

    this.ambienceRig.applyMode(
      this.lightingMode,
      this.layoutMode,
      this.pageW,
      this.deskDimness
    );

    this.requestRender();
  }

  private updateCameraFraming(width: number, height: number): void {
    const aspect = width / Math.max(height, 1);
    this.camera.aspect = aspect;

    const targetW =
      this.layoutMode === 'single' ? this.pageW * 1.18 : this.pageW * 2.16;
    const targetH = this.pageH * 1.18;

    const vFov = THREE.MathUtils.degToRad(this.camera.fov);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect);

    const distH = (targetH * 0.54) / Math.tan(vFov / 2);
    const distW = (targetW * 0.54) / Math.tan(hFov / 2);
    this.baseCamZ = clamp(Math.max(distH, distW), 3.6, 10.2);

    this.applyCameraTransform();
    this.camera.updateProjectionMatrix();
  }

  private applyCameraTransform(): void {
    const z = this.baseCamZ / this.zoom;
    this.camera.position.set(this.panX, this.panY - 0.12 / this.zoom, z);
    this.camera.lookAt(this.panX, this.panY, 0);
  }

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
      this.renderer.domElement.setPointerCapture(e.pointerId);
      return;
    }

    if (this.isFlipping) return;
    this.renderer.domElement.setPointerCapture(e.pointerId);
  };

  private handlePointerMove = (e: PointerEvent): void => {
    this.callbacks.onUserActivity?.();

    if (this.activePointerId !== e.pointerId) return;

    // Zoomed panning
    if (this.isPanning) {
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;

      const panScale = 0.0045 / this.zoom;
      const maxPanX = this.pageW * (this.zoom - 1) * 0.72;
      const maxPanY = this.pageH * (this.zoom - 1) * 0.55;
      this.targetPanX = clamp(this.targetPanX - dx * panScale, -maxPanX, maxPanX);
      this.targetPanY = clamp(this.targetPanY + dy * panScale, -maxPanY, maxPanY);
      this.requestRender();
      return;
    }

    const totalDx = e.clientX - this.pointerDownX;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const relY = clamp((e.clientY - rect.top) / Math.max(rect.height, 1), 0, 1);
    const bias = (relY - 0.5) * 2; // -1 top .. +1 bottom

    // Begin live interactive page curl drag once horizontal motion exceeds threshold
    if (!this.isDraggingTurn && !this.isFlipping && Math.abs(totalDx) > 12) {
      if (totalDx < 0) {
        const nextTarget = this.getNextTargetPage();
        if (nextTarget !== null) {
          this.isDraggingTurn = true;
          this.beginTurnVisuals('next', nextTarget, 0.02, bias);
        }
      } else {
        const prevTarget = this.getPrevTargetPage();
        if (prevTarget !== null) {
          this.isDraggingTurn = true;
          this.beginTurnVisuals('prev', prevTarget, 0.98, bias);
        }
      }
    }

    if (this.isDraggingTurn) {
      const dragSpan = Math.max(rect.width * 0.48, 160);
      if (this.flipDirection === 'next') {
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
      return;
    }

    const totalDx = e.clientX - this.pointerDownX;
    const totalDy = e.clientY - this.pointerDownY;
    const elapsed = Math.max(1, performance.now() - this.pointerDownTime);
    const rect = this.renderer.domElement.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / Math.max(rect.width, 1);
    const relY = (e.clientY - rect.top) / Math.max(rect.height, 1);
    const bias = (relY - 0.5) * 2;

    if (this.isDraggingTurn) {
      this.isDraggingTurn = false;
      const flickSpeed = Math.abs(totalDx) / elapsed;
      if (this.flipDirection === 'next') {
        const commit = this.turnProgress > 0.28 || (totalDx < -35 && flickSpeed > 0.35);
        this.turnTarget = commit ? 1 : 0;
        if (commit) ambientAudio.playPageFlip();
      } else {
        const commit = this.turnProgress < 0.72 || (totalDx > 35 && flickSpeed > 0.35);
        this.turnTarget = commit ? 0 : 1;
        if (commit) ambientAudio.playPageFlip();
      }
      this.requestRender();
      return;
    }

    // Tap / Click on right or left page zone turns page cleanly
    if (Math.hypot(totalDx, totalDy) < 12 && !this.isFlipping) {
      if (relX > 0.56) {
        this.turnNext(bias);
      } else if (relX < 0.44) {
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
          this.deskDimness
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
      zoom: this.targetZoom,
      isFlipping: this.isFlipping,
    });
  }

  private requestRender(): void {
    if (this.isDisposed || this.rafId !== null) return;
    this.lastFrameTime = performance.now();
    this.rafId = requestAnimationFrame(this.tick);
  }

  private tick = (now: number): void => {
    this.rafId = null;
    if (this.isDisposed) return;

    const dt = Math.min((now - this.lastFrameTime) / 1000, 0.05);
    this.lastFrameTime = now;
    let needsMoreFrames = this.ambienceRig.update(now * 0.001);

    // Smooth zoom & pan damping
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
      needsMoreFrames = true;
    }

    // Smooth curved page-turn completion or spring-back
    if (this.isFlipping && !this.isDraggingTurn) {
      const diff = this.turnTarget - this.turnProgress;
      const speed = 2.45; // ~450-520ms organic physical page flip
      const step = Math.sign(diff) * Math.min(Math.abs(diff), dt * speed * (0.65 + easeOutCubic(1 - Math.abs(diff)) * 0.55));
      this.turnProgress = clamp(this.turnProgress + step, 0, 1);
      this.turnVelocity = step / Math.max(dt, 0.001);

      this.updateTurningSheetGeometry(this.turnProgress, this.cornerBias);

      if (Math.abs(this.turnTarget - this.turnProgress) > 0.004) {
        needsMoreFrames = true;
      } else {
        // Turn finished! Commit or revert page cleanly
        const committed =
          (this.flipDirection === 'next' && this.turnTarget === 1) ||
          (this.flipDirection === 'prev' && this.turnTarget === 0);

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
        needsMoreFrames = true; // One final crisp settle frame
      }
    }

    this.renderer.render(this.scene, this.camera);

    if (needsMoreFrames || this.isDraggingTurn || Math.abs(this.turnVelocity) > 999) {
      this.rafId = requestAnimationFrame(this.tick);
    }
  };

  public dispose(): void {
    this.isDisposed = true;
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
    dom.removeEventListener('wheel', this.handleWheel);

    this.ambienceRig.dispose();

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
