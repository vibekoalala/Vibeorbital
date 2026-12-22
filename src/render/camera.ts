import type { Container } from 'pixi.js';
import type { CelestialBody, Vec2 } from '../simulation/body';

export interface CameraCallbacks {
  getBodies: () => CelestialBody[];
  getScreenSize: () => { width: number; height: number };
  onTogglePause: () => void;
  onSelectionChange?: (selectedId: string | null, isFollowing: boolean) => void;
}

const MIN_ZOOM = 0.015;
const MAX_ZOOM = 4.5;
const DRAG_THRESHOLD_PX = 5;
const KEY_PAN_PX_PER_SEC = 650;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export class CameraController {
  public x = 0;
  public y = 0;
  public zoom = 0.022;
  public selectedBodyId: string | null = null;
  public isFollowing = false;

  private readonly canvas: HTMLCanvasElement;
  private readonly callbacks: CameraCallbacks;
  private readonly pressedKeys = new Set<string>();

  private activePointerId: number | null = null;
  private pointerButton = -1;
  private downX = 0;
  private downY = 0;
  private lastX = 0;
  private lastY = 0;
  private isDragging = false;

  private readonly onPointerDownBound: (e: PointerEvent) => void;
  private readonly onPointerMoveBound: (e: PointerEvent) => void;
  private readonly onPointerUpBound: (e: PointerEvent) => void;
  private readonly onWheelBound: (e: WheelEvent) => void;
  private readonly onContextMenuBound: (e: MouseEvent) => void;
  private readonly onKeyDownBound: (e: KeyboardEvent) => void;
  private readonly onKeyUpBound: (e: KeyboardEvent) => void;
  private readonly onBlurBound: () => void;

  constructor(canvas: HTMLCanvasElement, callbacks: CameraCallbacks) {
    this.canvas = canvas;
    this.callbacks = callbacks;

    this.onPointerDownBound = (e) => this.handlePointerDown(e);
    this.onPointerMoveBound = (e) => this.handlePointerMove(e);
    this.onPointerUpBound = (e) => this.handlePointerUp(e);
    this.onWheelBound = (e) => this.handleWheel(e);
    this.onContextMenuBound = (e) => e.preventDefault();
    this.onKeyDownBound = (e) => this.handleKeyDown(e);
    this.onKeyUpBound = (e) => this.handleKeyUp(e);
    this.onBlurBound = () => this.pressedKeys.clear();

    this.canvas.addEventListener('pointerdown', this.onPointerDownBound);
    window.addEventListener('pointermove', this.onPointerMoveBound);
    window.addEventListener('pointerup', this.onPointerUpBound);
    window.addEventListener('pointercancel', this.onPointerUpBound);
    this.canvas.addEventListener('wheel', this.onWheelBound, { passive: false });
    this.canvas.addEventListener('contextmenu', this.onContextMenuBound);
    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    window.addEventListener('blur', this.onBlurBound);
  }

  public dispose(): void {
    this.canvas.removeEventListener('pointerdown', this.onPointerDownBound);
    window.removeEventListener('pointermove', this.onPointerMoveBound);
    window.removeEventListener('pointerup', this.onPointerUpBound);
    window.removeEventListener('pointercancel', this.onPointerUpBound);
    this.canvas.removeEventListener('wheel', this.onWheelBound);
    this.canvas.removeEventListener('contextmenu', this.onContextMenuBound);
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    window.removeEventListener('blur', this.onBlurBound);
  }

  public frameGalaxy(screenW: number, screenH: number): void {
    this.x = 0;
    this.y = 0;
    this.isFollowing = false;
    const minDim = Math.max(Math.min(screenW, screenH), 320);
    // Fit galactic disk radius (~29,000) with comfortable margin inside viewport.
    this.zoom = clamp(minDim / 60_000, MIN_ZOOM, MAX_ZOOM);
    this.callbacks.onSelectionChange?.(this.selectedBodyId, this.isFollowing);
  }

  public selectAndFollow(bodyId: string): void {
    this.selectedBodyId = bodyId;
    this.isFollowing = true;
    this.callbacks.onSelectionChange?.(this.selectedBodyId, this.isFollowing);
  }

  public followSelectedOrCenter(): void {
    if (this.selectedBodyId) {
      this.isFollowing = true;
    } else {
      const bh = this.callbacks.getBodies().find((b) => b.type === 'black_hole');
      if (bh) {
        this.x = bh.position.x;
        this.y = bh.position.y;
      } else {
        this.x = 0;
        this.y = 0;
      }
    }
    this.callbacks.onSelectionChange?.(this.selectedBodyId, this.isFollowing);
  }

  public clearSelection(): void {
    this.selectedBodyId = null;
    this.isFollowing = false;
    this.callbacks.onSelectionChange?.(this.selectedBodyId, this.isFollowing);
  }

  public handleSelectionRemap(
    idRemap: Map<string, string>,
    destroyedIds: Set<string>,
  ): void {
    if (!this.selectedBodyId) return;

    let currentId = this.selectedBodyId;
    let remapped = false;
    // Follow chain in case multiple mergers occurred in the same step.
    for (let guard = 0; guard < 10 && idRemap.has(currentId); guard++) {
      currentId = idRemap.get(currentId)!;
      remapped = true;
    }

    if (remapped) {
      this.selectedBodyId = currentId;
      this.callbacks.onSelectionChange?.(this.selectedBodyId, this.isFollowing);
      return;
    }

    if (destroyedIds.has(this.selectedBodyId)) {
      this.selectedBodyId = null;
      this.isFollowing = false;
      this.callbacks.onSelectionChange?.(this.selectedBodyId, this.isFollowing);
    }
  }

  public update(realDt: number, bodies: CelestialBody[]): void {
    // Keyboard continuous panning switches to free camera while preserving selection.
    let panX = 0;
    let panY = 0;
    if (this.pressedKeys.has('KeyA') || this.pressedKeys.has('KeyQ') || this.pressedKeys.has('ArrowLeft')) {
      panX -= 1;
    }
    if (this.pressedKeys.has('KeyD') || this.pressedKeys.has('ArrowRight')) {
      panX += 1;
    }
    if (this.pressedKeys.has('KeyW') || this.pressedKeys.has('KeyZ') || this.pressedKeys.has('ArrowUp')) {
      panY -= 1;
    }
    if (this.pressedKeys.has('KeyS') || this.pressedKeys.has('ArrowDown')) {
      panY += 1;
    }

    if (panX !== 0 || panY !== 0) {
      const len = Math.hypot(panX, panY);
      const speed = (KEY_PAN_PX_PER_SEC / this.zoom) * realDt;
      this.x += (panX / len) * speed;
      this.y += (panY / len) * speed;
      if (this.isFollowing) {
        this.isFollowing = false;
        this.callbacks.onSelectionChange?.(this.selectedBodyId, this.isFollowing);
      }
    }

    // Track followed body.
    if (this.isFollowing && this.selectedBodyId) {
      const target = bodies.find((b) => b.id === this.selectedBodyId);
      if (target) {
        this.x = target.position.x;
        this.y = target.position.y;
      } else {
        this.selectedBodyId = null;
        this.isFollowing = false;
        this.callbacks.onSelectionChange?.(this.selectedBodyId, this.isFollowing);
      }
    }
  }

  public applyToContainer(world: Container, screenW: number, screenH: number): void {
    world.scale.set(this.zoom);
    world.position.set(screenW * 0.5 - this.x * this.zoom, screenH * 0.5 - this.y * this.zoom);
  }

  public screenToWorld(sx: number, sy: number, screenW: number, screenH: number): Vec2 {
    return {
      x: this.x + (sx - screenW * 0.5) / this.zoom,
      y: this.y + (sy - screenH * 0.5) / this.zoom,
    };
  }

  public worldToScreen(wx: number, wy: number, screenW: number, screenH: number): Vec2 {
    return {
      x: (wx - this.x) * this.zoom + screenW * 0.5,
      y: (wy - this.y) * this.zoom + screenH * 0.5,
    };
  }

  public getViewportWorldBounds(
    screenW: number,
    screenH: number,
    paddingPx = 120,
  ): { minX: number; maxX: number; minY: number; maxY: number } {
    const halfW = (screenW * 0.5 + paddingPx) / this.zoom;
    const halfH = (screenH * 0.5 + paddingPx) / this.zoom;
    return {
      minX: this.x - halfW,
      maxX: this.x + halfW,
      minY: this.y - halfH,
      maxY: this.y + halfH,
    };
  }

  private getCanvasLocalPos(e: { clientX: number; clientY: number }): Vec2 {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  }

  private handlePointerDown(e: PointerEvent): void {
    if (this.activePointerId !== null) return;
    this.activePointerId = e.pointerId;
    this.pointerButton = e.button;

    const pos = this.getCanvasLocalPos(e);
    this.downX = pos.x;
    this.downY = pos.y;
    this.lastX = pos.x;
    this.lastY = pos.y;
    this.isDragging = e.button === 1 || e.button === 2;
  }

  private handlePointerMove(e: PointerEvent): void {
    if (e.pointerId !== this.activePointerId) return;

    const pos = this.getCanvasLocalPos(e);
    if (!this.isDragging) {
      const dist = Math.hypot(pos.x - this.downX, pos.y - this.downY);
      if (dist >= DRAG_THRESHOLD_PX) {
        this.isDragging = true;
      }
    }

    if (this.isDragging) {
      const dx = pos.x - this.lastX;
      const dy = pos.y - this.lastY;
      this.x -= dx / this.zoom;
      this.y -= dy / this.zoom;
      // Preserve selectedBodyId when manually panning the camera!
      if (this.isFollowing) {
        this.isFollowing = false;
        this.callbacks.onSelectionChange?.(this.selectedBodyId, this.isFollowing);
      }
    }

    this.lastX = pos.x;
    this.lastY = pos.y;
  }

  private handlePointerUp(e: PointerEvent): void {
    if (e.pointerId !== this.activePointerId) return;
    const wasDragging = this.isDragging;
    const button = this.pointerButton;
    const pos = this.getCanvasLocalPos(e);

    this.activePointerId = null;
    this.pointerButton = -1;
    this.isDragging = false;

    if (!wasDragging && button === 0) {
      const hit = this.hitTestBody(pos.x, pos.y);
      if (hit) {
        this.selectedBodyId = hit.id;
        this.isFollowing = true;
      } else {
        this.selectedBodyId = null;
        this.isFollowing = false;
      }
      this.callbacks.onSelectionChange?.(this.selectedBodyId, this.isFollowing);
    }
  }

  private hitTestBody(screenX: number, screenY: number): CelestialBody | null {
    const bodies = this.callbacks.getBodies();
    const { width, height } = this.callbacks.getScreenSize();

    let bestBody: CelestialBody | null = null;
    let bestScore = Infinity;

    for (let i = 0; i < bodies.length; i++) {
      const body = bodies[i];
      const sp = this.worldToScreen(body.position.x, body.position.y, width, height);
      const dist = Math.hypot(screenX - sp.x, screenY - sp.y);
      const visualRadius = body.radius * this.zoom;
      const hitRadius = Math.max(visualRadius + 4, 12);

      if (dist <= hitRadius) {
        // Favor exact cursor overlap and smaller bodies (e.g. moons next to planets).
        const typeBias =
          body.type === 'moon' ? 0 : body.type === 'planet' ? 2 : body.type === 'sun' ? 4 : 6;
        const score = dist + typeBias;
        if (score < bestScore) {
          bestScore = score;
          bestBody = body;
        }
      }
    }

    return bestBody;
  }

  private handleWheel(e: WheelEvent): void {
    e.preventDefault();
    const factor = Math.exp(-e.deltaY * 0.0012);
    const oldZoom = this.zoom;
    const newZoom = clamp(oldZoom * factor, MIN_ZOOM, MAX_ZOOM);
    if (Math.abs(newZoom - oldZoom) < 1e-7) return;

    if (this.isFollowing && this.selectedBodyId) {
      // Zoom smoothly around the followed body.
      this.zoom = newZoom;
    } else {
      // Zoom keeping world point under cursor stationary.
      const { width, height } = this.callbacks.getScreenSize();
      const pos = this.getCanvasLocalPos(e);
      const worldBefore = this.screenToWorld(pos.x, pos.y, width, height);
      this.zoom = newZoom;
      this.x = worldBefore.x - (pos.x - width * 0.5) / newZoom;
      this.y = worldBefore.y - (pos.y - height * 0.5) / newZoom;
    }
  }

  private handleKeyDown(e: KeyboardEvent): void {
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'BUTTON')
    ) {
      return;
    }

    if (e.code === 'Space') {
      e.preventDefault();
      this.callbacks.onTogglePause();
      return;
    }

    if (e.code === 'KeyF') {
      this.followSelectedOrCenter();
      return;
    }

    if (e.code === 'Escape') {
      this.clearSelection();
      return;
    }

    this.pressedKeys.add(e.code);
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.pressedKeys.delete(e.code);
  }
}
