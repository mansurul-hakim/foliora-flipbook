/*! Foliora Flipbook — Copyright (c) 2026 Mansurul Hakim Shakib <mansurulhakim@gmail.com> */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { BookRecord, ShelfTheme } from '../types/book';
import { clamp, isMobileGpuDevice } from '../utils/format';
import {
  applySharpTextMipBias,
  createBookSpineTexture,
  createFallbackCoverTexture,
  createHeadbandTexture,
  createLinenClothBumpTexture,
  createPaperEdgeTexture,
  createPaperSurfaceTexture,
  createSoftContactShadowTexture,
  createWoodTexture,
  loadCoverBlobWithPalette,
  pickBookBindingPalette,
  SHELF_THEME_PALETTES,
} from './textures';

export interface HoveredBookInfo {
  book: BookRecord;
  screenX: number;
  screenY: number;
  stageWidth: number;
}

export interface BookshelfSceneCallbacks {
  onHoverChange?: (info: HoveredBookInfo | null) => void;
  onBookOpeningStart?: (book: BookRecord) => void;
  onBookOpenComplete?: (book: BookRecord) => void;
  onScrollChange?: (scrollRatio: number, canScroll: boolean) => void;
}

interface BookMeshEntry {
  book: BookRecord;
  root: THREE.Group;
  frontCoverPivot: THREE.Group;
  hitMesh: THREE.Mesh;
  basePos: THREE.Vector3;
  baseRotY: number;
  currentHover: number;
  targetHover: number;
  disposables: Array<{ dispose: () => void }>;
}

const ROW_HEIGHT = 2.68;
const BOOK_HEIGHT = 2.04;
const SHELF_DEPTH = 1.62;
const SHELF_THICKNESS = 0.19;

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/**
 * Photorealistic Three.js 3D Bookshelf Controller.
 * Uses RoomEnvironment studio IBL, soft shadows, recessed gallery under-shelf lighting,
 * sculpted beveled wooden planks, page-count proportional hardcover thickness,
 * and tactile pull-out & cover-peek hover animations.
 */
export class BookshelfScene {
  private container: HTMLElement;
  private callbacks: BookshelfSceneCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private envRT: THREE.WebGLRenderTarget;

  private shelfGroup = new THREE.Group();
  private booksGroup = new THREE.Group();

  // Studio Lights
  private ambientLight: THREE.HemisphereLight;
  private keyLight: THREE.DirectionalLight;
  private fillLight: THREE.DirectionalLight;

  // Shared PBR materials & textures
  private woodTex: THREE.CanvasTexture;
  private backPanelTex: THREE.CanvasTexture;
  private woodMat: THREE.MeshStandardMaterial;
  private lipWoodMat: THREE.MeshStandardMaterial;
  private backPanelMat: THREE.MeshStandardMaterial;
  private linenBumpTex: THREE.CanvasTexture;
  private paperEdgeTex: THREE.CanvasTexture;
  private paperSurfaceTex: THREE.CanvasTexture;
  private contactShadowTex: THREE.CanvasTexture;

  // Dynamic state
  private theme: ShelfTheme;
  private books: BookRecord[] = [];
  private entries: BookMeshEntry[] = [];
  private hitMeshes: THREE.Mesh[] = [];
  private booksPerRow = 4;

  // Interaction & camera scroll
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2(-99, -99);
  private hoveredId: string | null = null;
  private pointerDownPos: { x: number; y: number } | null = null;
  private pointerDownBookId: string | null = null;
  private isTouchDragging = false;
  private lastTouchY = 0;

  private baseLookY = -0.16;
  private scrollY = 0;
  private targetScrollY = 0;
  private maxScrollY = 0;

  // Opening animation state (captured live from current hover pose for zero-snap continuity)
  private openingEntry: BookMeshEntry | null = null;
  private openingStartPos = new THREE.Vector3();
  private openingStartRotY = 0;
  private openingStartRotX = 0;
  private openingStartCoverRotY = 0;
  private openingProgress = 0;
  private openingActive = false;
  private openingCompleted = false;

  // Render loop (on-demand)
  private rafId: number | null = null;
  private lastFrameTime = 0;
  private isDisposed = false;
  private resizeObserver: ResizeObserver;

  constructor(
    container: HTMLElement,
    initialTheme: ShelfTheme,
    callbacks: BookshelfSceneCallbacks = {}
  ) {
    this.container = container;
    this.theme = initialTheme;
    this.callbacks = callbacks;

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 360);
    const isMobileDevice = isMobileGpuDevice(width);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'default',
    });
    this.renderer.setClearColor(0x000000, 0);
    const maxPixelRatio = isMobileDevice ? (width < 760 ? 2.5 : 1.5) : 1.5;
    this.renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, maxPixelRatio)
    );
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = isMobileDevice
      ? THREE.PCFShadowMap
      : THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 0.94;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'pan-x';
    container.appendChild(this.renderer.domElement);

    const palette = SHELF_THEME_PALETTES[initialTheme];
    this.scene = new THREE.Scene();
    this.scene.background = null;

    // Physical studio IBL reflections (RoomEnvironment -> PMREM) calibrated for rich matte-satin covers
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRT = pmrem.fromScene(roomEnv, 0.04);
    roomEnv.dispose();
    pmrem.dispose();
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = palette.envIntensity;

    this.camera = new THREE.PerspectiveCamera(35, width / height, 0.1, 60);
    this.updateCameraFraming(width, height);

    // Clean, even ambient + directional studio lighting (no overhead glowing bulb or LED strip!)
    this.ambientLight = new THREE.HemisphereLight(
      palette.ambientColor,
      palette.background,
      palette.ambientIntensity * 1.12
    );
    this.scene.add(this.ambientLight);

    this.keyLight = new THREE.DirectionalLight(
      palette.keyLightColor,
      palette.keyLightIntensity * 1.06
    );
    this.keyLight.position.set(-4.2, 6.2, 7.2);
    this.keyLight.castShadow = true;
    const shelfShadowSize = isMobileDevice ? 512 : 1024;
    this.keyLight.shadow.mapSize.set(shelfShadowSize, shelfShadowSize);
    this.keyLight.shadow.radius = isMobileDevice ? 2 : 3;
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 26;
    this.keyLight.shadow.camera.left = -8.5;
    this.keyLight.shadow.camera.right = 8.5;
    this.keyLight.shadow.camera.top = 7;
    this.keyLight.shadow.camera.bottom = -12;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.015;
    this.scene.add(this.keyLight);

    this.fillLight = new THREE.DirectionalLight(
      palette.fillLightColor,
      palette.fillLightIntensity * 1.08
    );
    this.fillLight.position.set(5.4, 2.4, 5.8);
    this.scene.add(this.fillLight);

    // Shared procedural PBR textures & materials (plain natural woody back panel across all 3 themes!)
    this.woodTex = createWoodTexture(
      palette.woodBase,
      palette.woodGrain,
      palette.woodHighlight,
      true
    );
    this.backPanelTex = createWoodTexture(
      palette.backPanelBase,
      palette.backPanelGrain,
      palette.woodBase,
      false
    );
    this.woodMat = new THREE.MeshStandardMaterial({
      map: this.woodTex,
      roughness: palette.woodRoughness,
      metalness: 0.04,
    });
    this.lipWoodMat = new THREE.MeshStandardMaterial({
      map: this.woodTex,
      color: new THREE.Color(palette.woodHighlight),
      roughness: Math.max(0.36, palette.woodRoughness - 0.12),
      metalness: 0.06,
    });
    this.backPanelMat = new THREE.MeshStandardMaterial({
      map: this.backPanelTex,
      roughness: 0.82,
      metalness: 0.02,
    });

    this.linenBumpTex = createLinenClothBumpTexture();
    this.paperEdgeTex = createPaperEdgeTexture(0.2);
    this.paperSurfaceTex = createPaperSurfaceTexture();
    this.contactShadowTex = createSoftContactShadowTexture();

    this.scene.add(this.shelfGroup);
    this.scene.add(this.booksGroup);

    // Bind events
    const dom = this.renderer.domElement;
    dom.addEventListener('pointermove', this.handlePointerMove);
    dom.addEventListener('pointerdown', this.handlePointerDown);
    dom.addEventListener('pointerup', this.handlePointerUp);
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

    this.rebuildLayout();
    this.requestRender();
  }

  private computeColumns(width: number): number {
    if (width < 520) return 2;
    if (width < 800) return 3;
    return 4;
  }

  private updateCameraFraming(width: number, height: number): void {
    const aspect = width / Math.max(height, 1);
    this.camera.aspect = aspect;

    const cols = this.computeColumns(width);
    const colSpacing = 1.9;
    const innerWidth = cols * colSpacing + 0.88;
    // Include left & right wooden side frames, pilasters, cornice overhang, and subtle breathing room
    const outerCabinetWidth = innerWidth + 1.56;
    const vFovRad = THREE.MathUtils.degToRad(this.camera.fov);
    const hFovRad = 2 * Math.atan(Math.tan(vFovRad / 2) * aspect);

    // Add +1.18 depth offset so the protruding front cabinet pillars & crown stay 100% un-cropped!
    const distForWidth =
      (outerCabinetWidth * 0.5) / Math.tan(hFovRad / 2) + 1.18;
    const distZ = clamp(distForWidth, 6.2, 12.8);

    // Align the top edge of the viewport cleanly right above the wooden crown (topY 1.56 + 0.28 = 1.84)
    // so neither mobile nor desktop ever shows a large empty gap above the bookcase!
    const frontHalfH = Math.max(1.2, (distZ - 0.6) * Math.tan(vFovRad / 2));
    this.baseLookY = 1.84 + 0.06 - frontHalfH;

    this.camera.position.set(0, this.baseLookY - this.scrollY + 0.14, distZ);
    this.camera.lookAt(0, this.baseLookY - this.scrollY, 0);
    this.camera.updateProjectionMatrix();
  }

  public setTheme(theme: ShelfTheme): void {
    if (this.theme === theme) return;
    this.theme = theme;
    const palette = SHELF_THEME_PALETTES[theme];

    this.scene.background = null;
    this.scene.environmentIntensity = palette.envIntensity;

    this.ambientLight.color.setHex(palette.ambientColor);
    this.ambientLight.groundColor.setHex(palette.background);
    this.ambientLight.intensity = palette.ambientIntensity * 1.12;

    this.keyLight.color.setHex(palette.keyLightColor);
    this.keyLight.intensity = palette.keyLightIntensity * 1.06;
    this.fillLight.color.setHex(palette.fillLightColor);
    this.fillLight.intensity = palette.fillLightIntensity * 1.08;

    const oldWood = this.woodTex;
    const oldBack = this.backPanelTex;
    this.woodTex = createWoodTexture(
      palette.woodBase,
      palette.woodGrain,
      palette.woodHighlight,
      true
    );
    this.backPanelTex = createWoodTexture(
      palette.backPanelBase,
      palette.backPanelGrain,
      palette.woodBase,
      false
    );
    this.woodMat.map = this.woodTex;
    this.woodMat.roughness = palette.woodRoughness;
    this.woodMat.needsUpdate = true;

    this.lipWoodMat.map = this.woodTex;
    this.lipWoodMat.color.set(palette.woodHighlight);
    this.lipWoodMat.roughness = Math.max(0.36, palette.woodRoughness - 0.12);
    this.lipWoodMat.needsUpdate = true;

    this.backPanelMat.map = this.backPanelTex;
    this.backPanelMat.needsUpdate = true;

    oldWood.dispose();
    oldBack.dispose();

    this.renderer.shadowMap.needsUpdate = true;
    this.requestRender();
  }

  public setBooks(books: BookRecord[]): void {
    this.books = books;
    this.hoveredId = null;
    this.openingEntry = null;
    this.openingActive = false;
    this.openingCompleted = false;
    this.openingProgress = 0;
    this.callbacks.onHoverChange?.(null);
    this.rebuildLayout();
    this.requestRender();
  }

  public triggerOpenBook(bookId: string): void {
    if (this.openingActive) return;
    const entry = this.entries.find((e) => e.book.id === bookId);
    if (!entry) return;

    this.openingEntry = entry;
    this.openingStartPos.copy(entry.root.position);
    this.openingStartRotY = entry.root.rotation.y;
    this.openingStartRotX = entry.root.rotation.x;
    this.openingStartCoverRotY = entry.frontCoverPivot.rotation.y;
    this.openingActive = true;
    this.openingCompleted = false;
    this.openingProgress = 0;
    this.hoveredId = null;
    this.callbacks.onHoverChange?.(null);
    this.callbacks.onBookOpeningStart?.(entry.book);
    this.requestRender();
  }

  public resetOpenState(): void {
    if (this.openingEntry) {
      this.openingEntry.root.position.copy(this.openingEntry.basePos);
      this.openingEntry.root.rotation.set(0, this.openingEntry.baseRotY, 0);
      this.openingEntry.root.scale.setScalar(1);
      this.openingEntry.frontCoverPivot.rotation.y = 0;
      this.openingEntry.currentHover = 0;
      this.openingEntry.targetHover = 0;
    }
    this.openingEntry = null;
    this.openingActive = false;
    this.openingCompleted = false;
    this.openingProgress = 0;
    this.renderer.shadowMap.needsUpdate = true;
    this.requestRender();
  }

  public scrollByRows(deltaRows: number): void {
    this.targetScrollY = clamp(
      this.targetScrollY + deltaRows * ROW_HEIGHT,
      0,
      this.maxScrollY
    );
    this.requestRender();
  }

  private clearBooks(): void {
    for (const entry of this.entries) {
      this.booksGroup.remove(entry.root);
      for (const item of entry.disposables) {
        item.dispose();
      }
    }
    this.entries = [];
    this.hitMeshes = [];
  }

  private clearShelfGeometry(): void {
    while (this.shelfGroup.children.length > 0) {
      const child = this.shelfGroup.children[0];
      this.shelfGroup.remove(child);
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
      }
    }
  }

  private rebuildLayout(): void {
    this.clearBooks();
    this.clearShelfGeometry();

    const width = Math.max(this.container.clientWidth, 320);
    const height = Math.max(this.container.clientHeight, 360);
    this.booksPerRow = this.computeColumns(width);

    const colSpacing = 1.9;
    const innerWidth = this.booksPerRow * colSpacing + 0.88;
    const frameThickness = 0.34;
    const aspect = width / Math.max(height, 1);
    const outerCabinetWidth = innerWidth + 1.56;
    const vFovRad = THREE.MathUtils.degToRad(this.camera.fov);
    const hFovRad = 2 * Math.atan(Math.tan(vFovRad / 2) * aspect);
    const distZ = clamp(
      (outerCabinetWidth * 0.5) / Math.tan(hFovRad / 2) + 1.18,
      6.2,
      12.8
    );
    const frontHalfH = Math.max(1.2, (distZ - 0.6) * Math.tan(vFovRad / 2));
    this.baseLookY = 1.84 + 0.06 - frontHalfH;

    // Guarantee enough wooden shelf rows to fill the entire viewport height (zero floating gap under the bottom shelf!)
    const minRowsForViewport = Math.max(
      2,
      Math.ceil((frontHalfH * 2 - 0.28) / ROW_HEIGHT)
    );
    const totalRows = Math.max(
      minRowsForViewport,
      Math.ceil(this.books.length / this.booksPerRow)
    );

    const topY = 1.56;
    const totalCabinetHeight = totalRows * ROW_HEIGHT + 0.16;
    const bottomY = topY - totalCabinetHeight;

    // Back recessed cabinet wall with warm depth
    const backGeo = new THREE.BoxGeometry(
      innerWidth + frameThickness * 2,
      totalCabinetHeight + 0.35,
      0.14
    );
    const backMesh = new THREE.Mesh(backGeo, this.backPanelMat);
    backMesh.position.set(
      0,
      topY - totalCabinetHeight / 2,
      -SHELF_DEPTH / 2 - 0.05
    );
    backMesh.receiveShadow = true;
    this.shelfGroup.add(backMesh);

    // Sculpted side cabinet pillars with clearly visible front pilaster trim
    const sideGeo = new THREE.BoxGeometry(
      frameThickness,
      totalCabinetHeight + 0.35,
      SHELF_DEPTH + 0.24
    );
    const pilasterGeo = new THREE.BoxGeometry(
      0.11,
      totalCabinetHeight + 0.35,
      0.1
    );

    const leftSide = new THREE.Mesh(sideGeo, this.woodMat);
    leftSide.position.set(
      -(innerWidth / 2 + frameThickness / 2),
      topY - totalCabinetHeight / 2,
      0.02
    );
    leftSide.castShadow = true;
    leftSide.receiveShadow = true;
    this.shelfGroup.add(leftSide);

    const leftPilaster = new THREE.Mesh(pilasterGeo, this.lipWoodMat);
    leftPilaster.position.set(
      -(innerWidth / 2 + frameThickness * 0.42),
      topY - totalCabinetHeight / 2,
      SHELF_DEPTH / 2 + 0.14
    );
    this.shelfGroup.add(leftPilaster);

    const rightSide = new THREE.Mesh(sideGeo.clone(), this.woodMat);
    rightSide.position.set(
      innerWidth / 2 + frameThickness / 2,
      topY - totalCabinetHeight / 2,
      0.02
    );
    rightSide.castShadow = true;
    rightSide.receiveShadow = true;
    this.shelfGroup.add(rightSide);

    const rightPilaster = new THREE.Mesh(pilasterGeo.clone(), this.lipWoodMat);
    rightPilaster.position.set(
      innerWidth / 2 + frameThickness * 0.42,
      topY - totalCabinetHeight / 2,
      SHELF_DEPTH / 2 + 0.14
    );
    this.shelfGroup.add(rightPilaster);

    // Architectural stepped top cornice crown
    const crownGeo = new THREE.BoxGeometry(
      innerWidth + frameThickness * 2 + 0.32,
      0.28,
      SHELF_DEPTH + 0.36
    );
    const crown = new THREE.Mesh(crownGeo, this.woodMat);
    crown.position.set(0, topY + 0.14, 0.08);
    crown.castShadow = true;
    crown.receiveShadow = true;
    this.shelfGroup.add(crown);

    const crownLipGeo = new THREE.BoxGeometry(
      innerWidth + frameThickness * 2 + 0.36,
      0.055,
      0.07
    );
    const crownLip = new THREE.Mesh(crownLipGeo, this.lipWoodMat);
    crownLip.position.set(0, topY + 0.25, SHELF_DEPTH / 2 + 0.26);
    this.shelfGroup.add(crownLip);

    // Horizontal solid wooden shelf planks with highlighted front bullnose trim (clean, natural wood without LED strip glare!)
    const plankGeo = new THREE.BoxGeometry(
      innerWidth + 0.06,
      SHELF_THICKNESS,
      SHELF_DEPTH + 0.2
    );

    for (let row = 0; row < totalRows; row++) {
      const plankY = topY - (row + 1) * ROW_HEIGHT;
      const plank = new THREE.Mesh(plankGeo.clone(), this.woodMat);
      plank.position.set(0, plankY, 0.04);
      plank.castShadow = true;
      plank.receiveShadow = true;
      this.shelfGroup.add(plank);

      // Sunlit contrasting front bullnose trim so every shelf edge pops cleanly across all 3 themes
      const trimGeo = new THREE.BoxGeometry(innerWidth + 0.08, 0.062, 0.065);
      const trim = new THREE.Mesh(trimGeo, this.lipWoodMat);
      trim.position.set(
        0,
        plankY + SHELF_THICKNESS / 2 - 0.032,
        SHELF_DEPTH / 2 + 0.145
      );
      this.shelfGroup.add(trim);
    }

    // Bottom architectural plinth flush under the lowest shelf plank
    const baseGeo = new THREE.BoxGeometry(
      innerWidth + frameThickness * 2 + 0.24,
      0.26,
      SHELF_DEPTH + 0.28
    );
    const basePlinth = new THREE.Mesh(baseGeo, this.woodMat);
    basePlinth.position.set(0, bottomY - 0.03, 0.05);
    basePlinth.receiveShadow = true;
    this.shelfGroup.add(basePlinth);

    // Place sculpted 3D hardcover books on their wooden shelves
    const maxAnisotropy = Math.min(
      this.renderer.capabilities.getMaxAnisotropy(),
      isMobileGpuDevice(width) ? 8 : 16
    );

    this.books.forEach((book, index) => {
      const row = Math.floor(index / this.booksPerRow);
      const col = index % this.booksPerRow;
      const rowCount = Math.min(
        this.booksPerRow,
        this.books.length - row * this.booksPerRow
      );

      const rowWidth = (rowCount - 1) * colSpacing;
      const startX = -rowWidth / 2;
      const x = startX + col * colSpacing;
      const shelfTopSurfaceY =
        topY - (row + 1) * ROW_HEIGHT + SHELF_THICKNESS / 2;

      const entry = this.createSculptedBookMesh(
        book,
        x,
        shelfTopSurfaceY,
        maxAnisotropy
      );
      this.entries.push(entry);
      this.hitMeshes.push(entry.hitMesh);
      this.booksGroup.add(entry.root);
    });

    // Stop vertical scroll cleanly flush with the bottom plinth edge (zero empty gap beneath the shelf!)
    const bottomVisibleAtTop = this.baseLookY - frontHalfH;
    const plinthBottomY = bottomY - 0.16;

    this.maxScrollY = Math.max(0, bottomVisibleAtTop - plinthBottomY);
    this.scrollY = clamp(this.scrollY, 0, this.maxScrollY);
    this.targetScrollY = clamp(this.targetScrollY, 0, this.maxScrollY);
    this.updateCameraFraming(width, height);
    this.renderer.shadowMap.needsUpdate = true;
    this.notifyScroll();
  }

  /**
   * Builds a sculpted, museum-grade 3D hardcover book:
   * - True page-count proportional thickness (thin booklets vs thick heirloom tomes!)
   * - Overhanging cloth-bumped front & back hardcover boards
   * - Rounded cylindrical bookbinder's spine with embossed typography
   * - Recessed ivory page block with fine stacked sheet lines
   * - Woven striped cloth headband at the top of the spine
   * - Grounded soft studio contact shadow on the wooden shelf
   */
  private createSculptedBookMesh(
    book: BookRecord,
    x: number,
    shelfSurfaceY: number,
    maxAnisotropy: number
  ): BookMeshEntry {
    const disposables: Array<{ dispose: () => void }> = [];

    const aspect = clamp(book.coverAspectRatio || 0.71, 0.62, 0.82);
    // Subtle natural edition height variance so books on a real shelf feel alive & organic
    let idHash = 0;
    for (let i = 0; i < book.id.length; i++) {
      idHash = (idHash * 31 + book.id.charCodeAt(i)) | 0;
    }
    const heightJitter = ((Math.abs(idHash) % 9) - 4) * 0.016;
    const bookH = BOOK_HEIGHT + heightJitter;
    const bookW = bookH * aspect;

    // Distinct, physically believable book thickness proportional to pageCount
    const pageScale = clamp(
      (Math.log10(Math.max(book.pageCount, 2)) - 0.5) / 2.35,
      0,
      1
    );
    const bookDepth = clamp(0.11 + pageScale * 0.45, 0.11, 0.56);

    const coverBoardThick = 0.03;
    const boardOverhang = 0.044;
    const pagesDepth = Math.max(0.052, bookDepth - coverBoardThick * 2);
    const palette = pickBookBindingPalette(book.id + book.title);
    const isRtl = book.readingDirection === 'rtl';
    const spineSign = isRtl ? 1 : -1; // -1 = left spine (LTR), +1 = right spine (RTL / Quran)

    const root = new THREE.Group();
    const basePos = new THREE.Vector3(
      x,
      shelfSurfaceY + bookH / 2 + 0.004,
      0.22
    );
    // Natural 3/4 gallery angle showing the binding spine cleanly (left spine for LTR, right spine for RTL!)
    const baseRotY =
      (isRtl ? 0.22 : -0.22) + ((Math.abs(idHash) % 5) - 2) * 0.016;
    root.position.copy(basePos);
    root.rotation.y = baseRotY;

    // 0. Grounded Soft Contact Shadow right on the wooden shelf beneath the book
    const contactGeo = new THREE.PlaneGeometry(bookW * 1.24, bookDepth * 2.15);
    const contactMat = new THREE.MeshBasicMaterial({
      map: this.contactShadowTex,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    disposables.push(contactGeo, contactMat);
    const contactMesh = new THREE.Mesh(contactGeo, contactMat);
    contactMesh.rotation.x = -Math.PI / 2;
    contactMesh.position.set(isRtl ? -0.04 : 0.04, -bookH / 2 + 0.002, 0.02);
    root.add(contactMesh);

    // 1. Recessed Cream Page Block Core (inset inside overhanging hardcover boards!)
    const pagesW = bookW - boardOverhang;
    const pagesH = bookH - boardOverhang * 1.7;
    const pagesGeo = new THREE.BoxGeometry(pagesW, pagesH, pagesDepth);
    const pageEdgeMat = new THREE.MeshStandardMaterial({
      map: this.paperEdgeTex,
      roughness: 0.92,
      metalness: 0.0,
    });
    const innerPageMat = new THREE.MeshStandardMaterial({
      map: this.paperSurfaceTex,
      roughness: 0.92,
      metalness: 0.0,
    });
    disposables.push(pagesGeo, pageEdgeMat, innerPageMat);

    const pagesMesh = new THREE.Mesh(pagesGeo, [
      pageEdgeMat, // +x edge
      pageEdgeMat, // -x edge
      pageEdgeMat, // +y top edge
      pageEdgeMat, // -y bottom edge
      innerPageMat, // +z interior front page
      innerPageMat, // -z
    ]);
    pagesMesh.position.set(spineSign * boardOverhang * 0.25, 0, 0);
    pagesMesh.castShadow = true;
    pagesMesh.receiveShadow = true;
    root.add(pagesMesh);

    // 2. Woven Striped Cloth Headband at the top of the spine recess (left for LTR, right for RTL)
    const headbandTex = createHeadbandTexture(palette.bg);
    const headbandGeo = new THREE.CylinderGeometry(
      pagesDepth * 0.52,
      pagesDepth * 0.52,
      0.036,
      16,
      1,
      true,
      isRtl ? 0 : Math.PI,
      Math.PI
    );
    const headbandMat = new THREE.MeshStandardMaterial({
      map: headbandTex,
      roughness: 0.82,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    disposables.push(headbandTex, headbandGeo, headbandMat);
    const headbandMesh = new THREE.Mesh(headbandGeo, headbandMat);
    headbandMesh.position.set(
      spineSign * (bookW / 2 - 0.01),
      pagesH / 2 - 0.008,
      0
    );
    root.add(headbandMesh);

    // 3. Cloth-Bumped Back Hardcover Board
    const bindingMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(palette.bg),
      bumpMap: this.linenBumpTex,
      bumpScale: 0.012,
      roughness: 0.78,
      metalness: 0.05,
    });
    const backBoardGeo = new THREE.BoxGeometry(bookW, bookH, coverBoardThick);
    disposables.push(bindingMat, backBoardGeo);

    const backBoard = new THREE.Mesh(backBoardGeo, bindingMat);
    backBoard.position.set(0, 0, -(pagesDepth / 2 + coverBoardThick / 2));
    backBoard.castShadow = true;
    backBoard.receiveShadow = true;
    root.add(backBoard);

    // 4. Sculpted Rounded Cylindrical Spine wrapping the binding seamlessly (left for LTR, right for RTL!)
    const spineTex = createBookSpineTexture(book.title, palette);
    spineTex.anisotropy = maxAnisotropy;
    const spineRadius = bookDepth / 2;
    const spineGeo = new THREE.CylinderGeometry(
      spineRadius,
      spineRadius,
      bookH,
      20,
      1,
      false,
      isRtl ? 0 : Math.PI,
      Math.PI
    );
    const spineMat = new THREE.MeshStandardMaterial({
      map: spineTex,
      bumpMap: this.linenBumpTex,
      bumpScale: 0.01,
      roughness: 0.72,
      metalness: 0.08,
    });
    applySharpTextMipBias(spineMat, -0.75);
    disposables.push(spineTex, spineGeo, spineMat);

    const spineMesh = new THREE.Mesh(spineGeo, spineMat);
    // Slightly compress horizontal curvature for an authentic classic book spine profile
    spineMesh.scale.set(0.62, 1, 1);
    spineMesh.position.set(spineSign * (bookW / 2), 0, 0);
    spineMesh.castShadow = true;
    spineMesh.receiveShadow = true;
    root.add(spineMesh);

    // 5. Front Hardcover Pivot (hinged at the left spine for LTR, right spine for RTL!)
    const frontCoverPivot = new THREE.Group();
    frontCoverPivot.position.set(
      spineSign * (bookW / 2),
      0,
      pagesDepth / 2 + coverBoardThick / 2
    );
    root.add(frontCoverPivot);

    const fallbackTex = createFallbackCoverTexture(
      book.title,
      book.author,
      palette
    );
    fallbackTex.anisotropy = maxAnisotropy;

    const frontFaceMat = new THREE.MeshStandardMaterial({
      map: fallbackTex,
      color: new THREE.Color(0xe6e1d8),
      bumpMap: this.linenBumpTex,
      bumpScale: 0.005,
      roughness: 0.8,
      metalness: 0.0,
      envMapIntensity: 0.18,
    });
    applySharpTextMipBias(frontFaceMat, -0.8);
    const insideCoverMat = new THREE.MeshStandardMaterial({
      color: 0xf4eee0,
      roughness: 0.9,
      metalness: 0.0,
    });
    const frontBoardGeo = new THREE.BoxGeometry(bookW, bookH, coverBoardThick);
    disposables.push(fallbackTex, frontFaceMat, insideCoverMat, frontBoardGeo);

    const frontBoard = new THREE.Mesh(frontBoardGeo, [
      bindingMat, // +x edge
      bindingMat, // -x edge
      bindingMat, // +y edge
      bindingMat, // -y edge
      frontFaceMat, // +z front cover (molat)
      insideCoverMat, // -z inside endpaper
    ]);
    frontBoard.position.set(-spineSign * (bookW / 2), 0, 0);
    frontBoard.castShadow = true;
    frontBoard.receiveShadow = true;
    frontBoard.userData.bookId = book.id;
    frontCoverPivot.add(frontBoard);

    // Load front cover image and sync spine, board edges, back cover & headband to its exact color!
    if (book.coverBlob) {
      void loadCoverBlobWithPalette(book.coverBlob, maxAnisotropy)
        .then(({ texture: coverTex, bindingPalette }) => {
          if (this.isDisposed) {
            coverTex.dispose();
            return;
          }
          frontFaceMat.map = coverTex;
          frontFaceMat.bumpScale = 0.005;
          frontFaceMat.needsUpdate = true;
          disposables.push(coverTex);

          if (bindingPalette) {
            bindingMat.color.set(bindingPalette.bg);
            bindingMat.needsUpdate = true;

            const matchedSpineTex = createBookSpineTexture(
              book.title,
              bindingPalette
            );
            matchedSpineTex.anisotropy = maxAnisotropy;
            spineMat.map = matchedSpineTex;
            spineMat.needsUpdate = true;
            disposables.push(matchedSpineTex);

            const matchedHeadbandTex = createHeadbandTexture(bindingPalette.bg);
            headbandMat.map = matchedHeadbandTex;
            headbandMat.needsUpdate = true;
            disposables.push(matchedHeadbandTex);
          }

          this.requestRender();
        })
        .catch(() => {
          // Keep classic linen hardcover fallback
        });
    }

    // Invisible padded raycast hitbox
    const hitGeo = new THREE.BoxGeometry(
      bookW + 0.1,
      bookH + 0.06,
      bookDepth + 0.16
    );
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    disposables.push(hitGeo, hitMat);
    const hitMesh = new THREE.Mesh(hitGeo, hitMat);
    hitMesh.userData.bookId = book.id;
    root.add(hitMesh);

    return {
      book,
      root,
      frontCoverPivot,
      hitMesh,
      basePos,
      baseRotY,
      currentHover: 0,
      targetHover: 0,
      disposables,
    };
  }

  private getNDC(clientX: number, clientY: number): THREE.Vector2 {
    const rect = this.renderer.domElement.getBoundingClientRect();
    return new THREE.Vector2(
      ((clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1,
      -((clientY - rect.top) / Math.max(rect.height, 1)) * 2 + 1
    );
  }

  private pickBookEntry(clientX: number, clientY: number): BookMeshEntry | null {
    this.pointer.copy(this.getNDC(clientX, clientY));
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.hitMeshes, false);
    if (hits.length === 0) return null;
    const bookId = hits[0].object.userData.bookId as string | undefined;
    if (!bookId) return null;
    return this.entries.find((e) => e.book.id === bookId) ?? null;
  }

  private handlePointerMove = (e: PointerEvent): void => {
    if (this.openingActive) return;

    if (this.isTouchDragging && e.pointerType === 'touch') {
      const dy = this.lastTouchY - e.clientY;
      this.lastTouchY = e.clientY;
      if (this.maxScrollY > 0) {
        this.targetScrollY = clamp(
          this.targetScrollY + dy * 0.012,
          0,
          this.maxScrollY
        );
        this.requestRender();
      }
      return;
    }

    const picked = this.pickBookEntry(e.clientX, e.clientY);
    const nextHoverId = picked?.book.id ?? null;

    if (nextHoverId !== this.hoveredId) {
      this.hoveredId = nextHoverId;
      for (const entry of this.entries) {
        entry.targetHover = entry.book.id === nextHoverId ? 1 : 0;
      }
      this.renderer.domElement.style.cursor = nextHoverId ? 'pointer' : 'default';
      this.requestRender();
    }

    if (picked) {
      const rect = this.renderer.domElement.getBoundingClientRect();
      this.callbacks.onHoverChange?.({
        book: picked.book,
        screenX: e.clientX - rect.left,
        screenY: e.clientY - rect.top,
        stageWidth: rect.width,
      });
    } else {
      this.callbacks.onHoverChange?.(null);
    }
  };

  private handlePointerDown = (e: PointerEvent): void => {
    if (this.openingActive) return;
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
    const picked = this.pickBookEntry(e.clientX, e.clientY);
    this.pointerDownBookId = picked?.book.id ?? null;
    if (e.pointerType === 'touch') {
      this.isTouchDragging = true;
      this.lastTouchY = e.clientY;
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    this.isTouchDragging = false;
    if (this.openingActive || !this.pointerDownPos) return;

    const dx = e.clientX - this.pointerDownPos.x;
    const dy = e.clientY - this.pointerDownPos.y;
    const downBookId = this.pointerDownBookId;
    this.pointerDownPos = null;
    this.pointerDownBookId = null;

    if (Math.hypot(dx, dy) < 12) {
      const picked = this.pickBookEntry(e.clientX, e.clientY);
      const targetId = picked?.book.id ?? downBookId;
      if (targetId) {
        this.triggerOpenBook(targetId);
      }
    }
  };

  private handlePointerLeave = (): void => {
    this.isTouchDragging = false;
    this.pointerDownPos = null;
    this.pointerDownBookId = null;
    if (this.hoveredId !== null) {
      this.hoveredId = null;
      for (const entry of this.entries) {
        entry.targetHover = 0;
      }
      this.renderer.domElement.style.cursor = 'default';
      this.callbacks.onHoverChange?.(null);
      this.requestRender();
    }
  };

  private handleWheel = (e: WheelEvent): void => {
    if (this.openingActive || this.maxScrollY <= 0.01) return;
    e.preventDefault();
    this.targetScrollY = clamp(
      this.targetScrollY + e.deltaY * 0.0045,
      0,
      this.maxScrollY
    );
    this.requestRender();
  };

  private handleResize(): void {
    if (this.isDisposed) return;
    const width = Math.max(this.container.clientWidth, 320);
    const height = Math.max(this.container.clientHeight, 360);
    this.renderer.setSize(width, height);

    const nextCols = this.computeColumns(width);
    if (nextCols !== this.booksPerRow) {
      this.rebuildLayout();
    } else {
      this.updateCameraFraming(width, height);
    }
    this.requestRender();
  }

  private notifyScroll(): void {
    const canScroll = this.maxScrollY > 0.05;
    const ratio = canScroll ? clamp(this.scrollY / this.maxScrollY, 0, 1) : 0;
    this.callbacks.onScrollChange?.(ratio, canScroll);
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
    let needsMoreFrames = false;

    // Smooth camera vertical scroll
    const scrollDiff = this.targetScrollY - this.scrollY;
    if (Math.abs(scrollDiff) > 0.002) {
      this.scrollY += scrollDiff * Math.min(1, dt * 11);
      this.camera.position.y = this.baseLookY - this.scrollY + 0.14;
      this.camera.lookAt(0, this.baseLookY - this.scrollY, 0);
      this.notifyScroll();
      needsMoreFrames = true;
    }

    // Hover pull-out & gentle sculptural turn
    for (const entry of this.entries) {
      if (entry === this.openingEntry) continue;

      const diff = entry.targetHover - entry.currentHover;
      if (Math.abs(diff) > 0.002) {
        entry.currentHover += diff * Math.min(1, dt * 12);
        needsMoreFrames = true;
      } else {
        entry.currentHover = entry.targetHover;
      }

      const h = easeOutCubic(entry.currentHover);
      const isRtl = entry.book.readingDirection === 'rtl';
      entry.root.position.set(
        entry.basePos.x,
        entry.basePos.y + h * 0.12,
        entry.basePos.z + h * 0.5
      );
      entry.root.rotation.y = entry.baseRotY + (isRtl ? -h * 0.22 : h * 0.22);
      entry.root.rotation.x = -h * 0.045;
      entry.frontCoverPivot.rotation.y = isRtl ? h * 0.085 : -h * 0.085;
    }

    // Silky, continuous 3D Book Pull-Out, Center Glide & Hardcover Opening Animation
    if (this.openingActive && this.openingEntry) {
      this.openingProgress = Math.min(1, this.openingProgress + dt / 0.68);
      const p = this.openingProgress;
      const glideT = easeOutCubic(clamp(p / 0.62, 0, 1));
      const coverT = easeInOutCubic(clamp((p - 0.26) / 0.68, 0, 1));
      const zoomPushT = easeInOutCubic(clamp((p - 0.65) / 0.35, 0, 1));

      const entry = this.openingEntry;
      const isRtl = entry.book.readingDirection === 'rtl';
      // Gentle forward arc off the wooden shelf, then glide smoothly straight toward reader center
      const centerTargetX = (isRtl ? -0.34 : 0.34) * coverT;
      const centerTargetY = this.baseLookY - this.scrollY - 0.04;
      const centerTargetZ = this.camera.position.z - 2.65 + zoomPushT * 0.42;
      const arcLiftZ = Math.sin(glideT * Math.PI) * 0.35;

      entry.root.position.set(
        THREE.MathUtils.lerp(this.openingStartPos.x, centerTargetX, glideT),
        THREE.MathUtils.lerp(this.openingStartPos.y, centerTargetY, glideT),
        THREE.MathUtils.lerp(this.openingStartPos.z, centerTargetZ, glideT) +
          arcLiftZ
      );
      entry.root.rotation.y = THREE.MathUtils.lerp(
        this.openingStartRotY,
        0,
        glideT
      );
      entry.root.rotation.x = THREE.MathUtils.lerp(
        this.openingStartRotX,
        -0.05,
        glideT
      );
      entry.root.scale.setScalar(
        THREE.MathUtils.lerp(1, 1.24, glideT) + zoomPushT * 0.08
      );

      entry.frontCoverPivot.rotation.y = THREE.MathUtils.lerp(
        this.openingStartCoverRotY,
        isRtl ? Math.PI * 0.92 : -Math.PI * 0.92,
        coverT
      );

      if (this.openingProgress < 1) {
        needsMoreFrames = true;
      } else if (!this.openingCompleted) {
        this.openingCompleted = true;
        this.openingActive = false;
        this.callbacks.onBookOpenComplete?.(entry.book);
      }
    }

    this.renderer.render(this.scene, this.camera);

    if (needsMoreFrames) {
      this.rafId = requestAnimationFrame(this.tick);
    }
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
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
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.resizeObserver.disconnect();

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointermove', this.handlePointerMove);
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    dom.removeEventListener('pointerup', this.handlePointerUp);
    dom.removeEventListener('pointerleave', this.handlePointerLeave);
    dom.removeEventListener('wheel', this.handleWheel);
    dom.removeEventListener('webglcontextlost', this.handleContextLost);
    dom.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.clearBooks();
    this.clearShelfGeometry();

    this.envRT.dispose();
    this.woodTex.dispose();
    this.backPanelTex.dispose();
    this.woodMat.dispose();
    this.lipWoodMat.dispose();
    this.backPanelMat.dispose();
    this.linenBumpTex.dispose();
    this.paperEdgeTex.dispose();
    this.paperSurfaceTex.dispose();
    this.contactShadowTex.dispose();

    this.renderer.dispose();
    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }
}
