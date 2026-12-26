import * as THREE from 'three';
import type { BookRecord, ShelfTheme } from '../types/book';
import { clamp } from '../utils/format';
import {
  createBookSpineTexture,
  createFallbackCoverTexture,
  createPaperEdgeTexture,
  createPaperSurfaceTexture,
  createWoodTexture,
  loadCoverBlobTexture,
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
  currentHover: number; // 0..1
  targetHover: number; // 0..1
  disposables: Array<{ dispose: () => void }>;
}

const ROW_HEIGHT = 2.68;
const BOOK_HEIGHT = 1.92;
const SHELF_DEPTH = 1.35;
const SHELF_THICKNESS = 0.14;

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export class BookshelfScene {
  private container: HTMLElement;
  private callbacks: BookshelfSceneCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;

  private shelfGroup = new THREE.Group();
  private booksGroup = new THREE.Group();

  // Lights
  private ambientLight: THREE.HemisphereLight;
  private keyLight: THREE.DirectionalLight;
  private fillLight: THREE.DirectionalLight;
  private rimLight: THREE.PointLight;

  // Shared materials & textures
  private woodTex: THREE.CanvasTexture;
  private backPanelTex: THREE.CanvasTexture;
  private woodMat: THREE.MeshStandardMaterial;
  private backPanelMat: THREE.MeshStandardMaterial;
  private paperEdgeTex: THREE.CanvasTexture;
  private paperSurfaceTex: THREE.CanvasTexture;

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

  private scrollY = 0;
  private targetScrollY = 0;
  private maxScrollY = 0;

  // Opening animation state
  private openingEntry: BookMeshEntry | null = null;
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
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'pan-x';
    container.appendChild(this.renderer.domElement);

    const palette = SHELF_THEME_PALETTES[initialTheme];
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(palette.background);

    this.camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 60);
    this.updateCameraFraming(width, height);

    // Lighting setup
    this.ambientLight = new THREE.HemisphereLight(
      palette.ambientColor,
      palette.background,
      palette.ambientIntensity
    );
    this.scene.add(this.ambientLight);

    this.keyLight = new THREE.DirectionalLight(
      palette.keyLightColor,
      palette.keyLightIntensity
    );
    this.keyLight.position.set(3.2, 6.2, 6.4);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 24;
    this.keyLight.shadow.camera.left = -7;
    this.keyLight.shadow.camera.right = 7;
    this.keyLight.shadow.camera.top = 7;
    this.keyLight.shadow.camera.bottom = -12;
    this.keyLight.shadow.bias = -0.0005;
    this.scene.add(this.keyLight);

    this.fillLight = new THREE.DirectionalLight(
      palette.fillLightColor,
      palette.fillLightIntensity
    );
    this.fillLight.position.set(-5.5, 2.2, 4.5);
    this.scene.add(this.fillLight);

    this.rimLight = new THREE.PointLight(
      palette.rimLightColor,
      palette.rimLightIntensity,
      14
    );
    this.rimLight.position.set(0, 3.5, 2.8);
    this.scene.add(this.rimLight);

    // Shared procedural textures & materials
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
      metalness: 0.06,
    });
    this.backPanelMat = new THREE.MeshStandardMaterial({
      map: this.backPanelTex,
      roughness: 0.85,
      metalness: 0.02,
    });
    this.paperEdgeTex = createPaperEdgeTexture(0.25);
    this.paperSurfaceTex = createPaperSurfaceTexture();

    this.scene.add(this.shelfGroup);
    this.scene.add(this.booksGroup);

    // Bind events
    const dom = this.renderer.domElement;
    dom.addEventListener('pointermove', this.handlePointerMove);
    dom.addEventListener('pointerdown', this.handlePointerDown);
    dom.addEventListener('pointerup', this.handlePointerUp);
    dom.addEventListener('pointerleave', this.handlePointerLeave);
    dom.addEventListener('wheel', this.handleWheel, { passive: false });

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.rebuildLayout();
    this.requestRender();
  }

  private computeColumns(width: number): number {
    if (width < 560) return 2;
    if (width < 840) return 3;
    if (width < 1140) return 4;
    return 5;
  }

  private updateCameraFraming(width: number, height: number): void {
    const aspect = width / Math.max(height, 1);
    this.camera.aspect = aspect;

    const cols = this.computeColumns(width);
    const shelfContentWidth = cols * 1.88 + 0.9;
    const vFovRad = THREE.MathUtils.degToRad(this.camera.fov);
    const hFovRad = 2 * Math.atan(Math.tan(vFovRad / 2) * aspect);

    // Ensure full bookcase width fits comfortably with breathing margin
    const distForWidth = (shelfContentWidth * 0.56) / Math.tan(hFovRad / 2);
    const distZ = clamp(distForWidth, 5.4, 10.6);

    this.camera.position.set(0, -this.scrollY, distZ);
    this.camera.lookAt(0, -this.scrollY - 0.15, 0);
    this.camera.updateProjectionMatrix();
  }

  public setTheme(theme: ShelfTheme): void {
    if (this.theme === theme) return;
    this.theme = theme;
    const palette = SHELF_THEME_PALETTES[theme];

    this.scene.background = new THREE.Color(palette.background);
    this.ambientLight.color.setHex(palette.ambientColor);
    this.ambientLight.groundColor.setHex(palette.background);
    this.ambientLight.intensity = palette.ambientIntensity;

    this.keyLight.color.setHex(palette.keyLightColor);
    this.keyLight.intensity = palette.keyLightIntensity;
    this.fillLight.color.setHex(palette.fillLightColor);
    this.fillLight.intensity = palette.fillLightIntensity;
    this.rimLight.color.setHex(palette.rimLightColor);
    this.rimLight.intensity = palette.rimLightIntensity;

    // Regenerate wood textures for the selected theme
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

    this.backPanelMat.map = this.backPanelTex;
    this.backPanelMat.needsUpdate = true;

    oldWood.dispose();
    oldBack.dispose();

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

  /**
   * Triggers the smooth 3D fly-out and front-cover opening animation for a book.
   */
  public triggerOpenBook(bookId: string): void {
    if (this.openingActive) return;
    const entry = this.entries.find((e) => e.book.id === bookId);
    if (!entry) return;

    this.openingEntry = entry;
    this.openingActive = true;
    this.openingCompleted = false;
    this.openingProgress = 0;
    this.hoveredId = null;
    this.callbacks.onHoverChange?.(null);
    this.callbacks.onBookOpeningStart?.(entry.book);
    this.requestRender();
  }

  /**
   * Resets any opened book smoothly back onto its shelf slot.
   */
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

    const colSpacing = 1.88;
    const innerWidth = this.booksPerRow * colSpacing + 0.55;
    const frameThickness = 0.22;
    const totalRows = Math.max(2, Math.ceil(this.books.length / this.booksPerRow));

    const topY = 1.45;
    const totalCabinetHeight = totalRows * ROW_HEIGHT + 0.55;
    const bottomY = topY - totalCabinetHeight;

    // Back recessed cabinet wall
    const backGeo = new THREE.BoxGeometry(
      innerWidth + frameThickness * 2,
      totalCabinetHeight + 0.3,
      0.12
    );
    const backMesh = new THREE.Mesh(backGeo, this.backPanelMat);
    backMesh.position.set(
      0,
      topY - totalCabinetHeight / 2,
      -SHELF_DEPTH / 2 - 0.04
    );
    backMesh.receiveShadow = true;
    this.shelfGroup.add(backMesh);

    // Left & Right side cabinet pillars
    const sideGeo = new THREE.BoxGeometry(
      frameThickness,
      totalCabinetHeight + 0.3,
      SHELF_DEPTH + 0.14
    );
    const leftSide = new THREE.Mesh(sideGeo, this.woodMat);
    leftSide.position.set(
      -(innerWidth / 2 + frameThickness / 2),
      topY - totalCabinetHeight / 2,
      0
    );
    leftSide.castShadow = true;
    leftSide.receiveShadow = true;
    this.shelfGroup.add(leftSide);

    const rightSide = new THREE.Mesh(sideGeo.clone(), this.woodMat);
    rightSide.position.set(
      innerWidth / 2 + frameThickness / 2,
      topY - totalCabinetHeight / 2,
      0
    );
    rightSide.castShadow = true;
    rightSide.receiveShadow = true;
    this.shelfGroup.add(rightSide);

    // Top crown molding plank
    const crownGeo = new THREE.BoxGeometry(
      innerWidth + frameThickness * 2 + 0.22,
      0.24,
      SHELF_DEPTH + 0.28
    );
    const crown = new THREE.Mesh(crownGeo, this.woodMat);
    crown.position.set(0, topY + 0.12, 0.06);
    crown.castShadow = true;
    crown.receiveShadow = true;
    this.shelfGroup.add(crown);

    // Horizontal wooden shelf planks
    const plankGeo = new THREE.BoxGeometry(
      innerWidth + 0.04,
      SHELF_THICKNESS,
      SHELF_DEPTH + 0.12
    );

    for (let row = 0; row < totalRows; row++) {
      const plankY = topY - (row + 1) * ROW_HEIGHT;
      const plank = new THREE.Mesh(plankGeo.clone(), this.woodMat);
      plank.position.set(0, plankY, 0.02);
      plank.castShadow = true;
      plank.receiveShadow = true;
      this.shelfGroup.add(plank);

      // Subtle front bevel trim strip for classic library woodwork
      const trimGeo = new THREE.BoxGeometry(innerWidth + 0.04, 0.035, 0.04);
      const trim = new THREE.Mesh(trimGeo, this.woodMat);
      trim.position.set(0, plankY + SHELF_THICKNESS / 2 - 0.02, SHELF_DEPTH / 2 + 0.09);
      this.shelfGroup.add(trim);
    }

    // Bottom plinth base
    const baseGeo = new THREE.BoxGeometry(
      innerWidth + frameThickness * 2 + 0.16,
      0.26,
      SHELF_DEPTH + 0.2
    );
    const basePlinth = new THREE.Mesh(baseGeo, this.woodMat);
    basePlinth.position.set(0, bottomY - 0.06, 0.04);
    basePlinth.receiveShadow = true;
    this.shelfGroup.add(basePlinth);

    // Place 3D Book Meshes on their respective wooden shelf planks
    const maxAnisotropy = Math.min(this.renderer.capabilities.getMaxAnisotropy(), 8);

    this.books.forEach((book, index) => {
      const row = Math.floor(index / this.booksPerRow);
      const col = index % this.booksPerRow;
      const rowCount = Math.min(
        this.booksPerRow,
        this.books.length - row * this.booksPerRow
      );

      // Center books nicely on partially filled rows (or left-align cleanly)
      const rowWidth = (rowCount - 1) * colSpacing;
      const startX = -rowWidth / 2;
      const x = startX + col * colSpacing;
      const shelfTopSurfaceY =
        topY - (row + 1) * ROW_HEIGHT + SHELF_THICKNESS / 2;

      const entry = this.createBookMesh(book, x, shelfTopSurfaceY, maxAnisotropy);
      this.entries.push(entry);
      this.hitMeshes.push(entry.hitMesh);
      this.booksGroup.add(entry.root);
    });

    // Compute smooth vertical scroll limits
    this.maxScrollY = Math.max(0, (totalRows - 2) * ROW_HEIGHT + 0.25);
    this.scrollY = clamp(this.scrollY, 0, this.maxScrollY);
    this.targetScrollY = clamp(this.targetScrollY, 0, this.maxScrollY);
    this.updateCameraFraming(width, height);
    this.notifyScroll();
  }

  private createBookMesh(
    book: BookRecord,
    x: number,
    shelfSurfaceY: number,
    maxAnisotropy: number
  ): BookMeshEntry {
    const disposables: Array<{ dispose: () => void }> = [];

    const aspect = clamp(book.coverAspectRatio || 0.72, 0.62, 0.82);
    const bookH = BOOK_HEIGHT;
    const bookW = bookH * aspect;
    // Proportional spine thickness based on PDF page count
    const bookDepth = clamp(
      0.13 + Math.log10(Math.max(book.pageCount, 1) + 1) * 0.11,
      0.14,
      0.42
    );

    const coverBoardThick = 0.028;
    const pagesDepth = Math.max(0.08, bookDepth - coverBoardThick * 2);
    const palette = pickBookBindingPalette(book.id + book.title);

    const root = new THREE.Group();
    const basePos = new THREE.Vector3(x, shelfSurfaceY + bookH / 2 + 0.008, 0.12);
    const baseRotY = -0.15; // Gentle 3D angle showing both front cover & spine depth
    root.position.copy(basePos);
    root.rotation.y = baseRotY;

    // 1. Page block core (cream edges + interior first page)
    const pagesGeo = new THREE.BoxGeometry(bookW - 0.05, bookH - 0.05, pagesDepth);
    const pageEdgeMat = new THREE.MeshStandardMaterial({
      map: this.paperEdgeTex,
      roughness: 0.9,
      metalness: 0.0,
    });
    const innerPageMat = new THREE.MeshStandardMaterial({
      map: this.paperSurfaceTex,
      roughness: 0.92,
      metalness: 0.0,
    });
    disposables.push(pagesGeo, pageEdgeMat, innerPageMat);

    const pagesMesh = new THREE.Mesh(pagesGeo, [
      pageEdgeMat, // +x (fore-edge pages)
      pageEdgeMat, // -x (spine side)
      pageEdgeMat, // +y (top edge)
      pageEdgeMat, // -y (bottom edge)
      innerPageMat, // +z (front page visible when cover opens!)
      innerPageMat, // -z
    ]);
    pagesMesh.position.set(0.015, 0, 0);
    pagesMesh.castShadow = true;
    pagesMesh.receiveShadow = true;
    root.add(pagesMesh);

    // 2. Back hardcover board
    const backBoardGeo = new THREE.BoxGeometry(bookW, bookH, coverBoardThick);
    const bindingMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(palette.bg),
      roughness: 0.72,
      metalness: 0.08,
    });
    disposables.push(backBoardGeo, bindingMat);

    const backBoard = new THREE.Mesh(backBoardGeo, bindingMat);
    backBoard.position.set(0, 0, -(pagesDepth / 2 + coverBoardThick / 2));
    backBoard.castShadow = true;
    backBoard.receiveShadow = true;
    root.add(backBoard);

    // 3. Left Spine with embossed title & gold ribs
    const spineTex = createBookSpineTexture(book.title, palette);
    const spineGeo = new THREE.BoxGeometry(coverBoardThick * 1.15, bookH, bookDepth);
    const spineMat = new THREE.MeshStandardMaterial({
      map: spineTex,
      roughness: 0.62,
      metalness: 0.14,
    });
    disposables.push(spineTex, spineGeo, spineMat);

    const spineMesh = new THREE.Mesh(spineGeo, spineMat);
    spineMesh.position.set(-bookW / 2 - coverBoardThick * 0.4, 0, 0);
    spineMesh.castShadow = true;
    spineMesh.receiveShadow = true;
    root.add(spineMesh);

    // 4. Front Cover Pivot (hinged at left spine so it physically swings open!)
    const frontCoverPivot = new THREE.Group();
    frontCoverPivot.position.set(-bookW / 2, 0, pagesDepth / 2 + coverBoardThick / 2);
    root.add(frontCoverPivot);

    const fallbackTex = createFallbackCoverTexture(book.title, book.author, palette);
    const frontFaceMat = new THREE.MeshStandardMaterial({
      map: fallbackTex,
      roughness: 0.42,
      metalness: 0.05,
    });
    const insideCoverMat = new THREE.MeshStandardMaterial({
      color: 0xefe5d2,
      roughness: 0.88,
      metalness: 0.0,
    });
    const frontBoardGeo = new THREE.BoxGeometry(bookW, bookH, coverBoardThick);
    disposables.push(fallbackTex, frontFaceMat, insideCoverMat, frontBoardGeo);

    const frontBoard = new THREE.Mesh(frontBoardGeo, [
      bindingMat, // +x edge
      bindingMat, // -x edge
      bindingMat, // +y edge
      bindingMat, // -y edge
      frontFaceMat, // +z outside cover (molat)
      insideCoverMat, // -z inside cover
    ]);
    frontBoard.position.set(bookW / 2, 0, 0);
    frontBoard.castShadow = true;
    frontBoard.receiveShadow = true;
    frontBoard.userData.bookId = book.id;
    frontCoverPivot.add(frontBoard);

    // Load actual PDF Page 1 cover image asynchronously onto frontFaceMat
    if (book.coverBlob) {
      void loadCoverBlobTexture(book.coverBlob, maxAnisotropy)
        .then((coverTex) => {
          if (this.isDisposed) {
            coverTex.dispose();
            return;
          }
          frontFaceMat.map = coverTex;
          frontFaceMat.needsUpdate = true;
          disposables.push(coverTex);
          this.requestRender();
        })
        .catch(() => {
          // Keep classic leather fallback cover
        });
    }

    // Invisible slightly padded hitbox for reliable mouse/touch picking
    const hitGeo = new THREE.BoxGeometry(bookW + 0.08, bookH + 0.06, bookDepth + 0.14);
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

    // Touch drag scrolling for multi-row shelves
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

    // Treat short movement as a deliberate book tap/click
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
      this.camera.position.y = -this.scrollY;
      this.camera.lookAt(0, -this.scrollY - 0.15, 0);
      this.rimLight.position.y = 3.5 - this.scrollY;
      this.notifyScroll();
      needsMoreFrames = true;
    }

    // Hover slide-out & subtle tilt animation for shelf books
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
      entry.root.position.set(
        entry.basePos.x,
        entry.basePos.y + h * 0.11,
        entry.basePos.z + h * 0.36
      );
      entry.root.rotation.y = entry.baseRotY + h * 0.19;
      entry.root.rotation.x = -h * 0.05;
    }

    // Cinematic 3D Book Fly-Out & Cover-Opening Animation
    if (this.openingActive && this.openingEntry) {
      this.openingProgress = Math.min(1, this.openingProgress + dt / 0.72);
      const flyT = easeInOutCubic(clamp(this.openingProgress / 0.6, 0, 1));
      const coverT = easeInOutCubic(
        clamp((this.openingProgress - 0.34) / 0.66, 0, 1)
      );

      const entry = this.openingEntry;
      // Target point centered right in front of the camera
      const targetPos = new THREE.Vector3(
        0.35 * coverT,
        -this.scrollY - 0.08,
        this.camera.position.z - 2.75
      );

      entry.root.position.lerpVectors(entry.basePos, targetPos, flyT);
      entry.root.rotation.y = THREE.MathUtils.lerp(entry.baseRotY, 0, flyT);
      entry.root.rotation.x = THREE.MathUtils.lerp(0, -0.06, flyT);
      entry.root.scale.setScalar(THREE.MathUtils.lerp(1, 1.18, flyT));

      // Swing hardcover front cover open around left spine hinge!
      entry.frontCoverPivot.rotation.y = -coverT * Math.PI * 0.86;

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

    this.clearBooks();
    this.clearShelfGeometry();

    this.woodTex.dispose();
    this.backPanelTex.dispose();
    this.woodMat.dispose();
    this.backPanelMat.dispose();
    this.paperEdgeTex.dispose();
    this.paperSurfaceTex.dispose();

    this.renderer.dispose();
    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }
}
