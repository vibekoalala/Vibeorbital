import type { Container } from 'pixi.js';
import type { Vec2 } from '../simulation/body';

export interface CameraCallbacks {
  getScreenSize: () => { width: number; height: number };
}

const MIN_ZOOM = 0.015;
const MAX_ZOOM = 3.5;
const DEFAULT_FLIGHT_ZOOM = 0.85;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export class CameraController {
  public x = 0;
  public y = 0;
  public zoom = DEFAULT_FLIGHT_ZOOM;
  public followShip = true;
  public pointerX = 0;
  public pointerY = 0;
  public isFiring = false;
  public pointerOverCanvas = false;

  private readonly canvas: HTMLCanvasElement;
  private readonly callbacks: CameraCallbacks;

  private activePanPointerId: number | null = null;
  private lastPanX = 0;
  private lastPanY = 0;
  private savedFlightZoom = DEFAULT_FLIGHT_ZOOM;
  private isGalaxyView = false;
  private shakeIntensity = 0;
  private shakeOffsetX = 0;
  private shakeOffsetY = 0;

  private readonly onPointerDownBound: (e: PointerEvent) => void;
  private readonly onPointerMoveBound: (e: PointerEvent) => void;
  private readonly onPointerUpBound: (e: PointerEvent) => void;
  private readonly onPointerLeaveBound: () => void;
  private readonly onWheelBound: (e: WheelEvent) => void;
  private readonly onContextMenuBound: (e: MouseEvent) => void;
  private readonly onBlurBound: () => void;

  constructor(canvas: HTMLCanvasElement, callbacks: CameraCallbacks) {
    this.canvas = canvas;
    this.callbacks = callbacks;

    this.onPointerDownBound = (e) => this.handlePointerDown(e);
    this.onPointerMoveBound = (e) => this.handlePointerMove(e);
    this.onPointerUpBound = (e) => this.handlePointerUp(e);
    this.onPointerLeaveBound = () => {
      this.pointerOverCanvas = false;
    };
    this.onWheelBound = (e) => this.handleWheel(e);
    this.onContextMenuBound = (e) => e.preventDefault();
    this.onBlurBound = () => {
      this.isFiring = false;
      this.activePanPointerId = null;
    };

    this.canvas.addEventListener('pointerdown', this.onPointerDownBound);
    window.addEventListener('pointermove', this.onPointerMoveBound);
    window.addEventListener('pointerup', this.onPointerUpBound);
    window.addEventListener('pointercancel', this.onPointerUpBound);
    this.canvas.addEventListener('pointerleave', this.onPointerLeaveBound);
    this.canvas.addEventListener('wheel', this.onWheelBound, { passive: false });
    this.canvas.addEventListener('contextmenu', this.onContextMenuBound);
    window.addEventListener('blur', this.onBlurBound);
  }

  public dispose(): void {
    this.canvas.removeEventListener('pointerdown', this.onPointerDownBound);
    window.removeEventListener('pointermove', this.onPointerMoveBound);
    window.removeEventListener('pointerup', this.onPointerUpBound);
    window.removeEventListener('pointercancel', this.onPointerUpBound);
    this.canvas.removeEventListener('pointerleave', this.onPointerLeaveBound);
    this.canvas.removeEventListener('wheel', this.onWheelBound);
    this.canvas.removeEventListener('contextmenu', this.onContextMenuBound);
    window.removeEventListener('blur', this.onBlurBound);
  }

  public clearInputs(): void {
    this.isFiring = false;
    this.activePanPointerId = null;
  }

  public snapToShip(shipPos: Vec2, resetZoom = false): void {
    this.x = shipPos.x;
    this.y = shipPos.y;
    this.followShip = true;
    this.isGalaxyView = false;
    if (resetZoom) {
      this.zoom = DEFAULT_FLIGHT_ZOOM;
      this.savedFlightZoom = DEFAULT_FLIGHT_ZOOM;
    }
  }

  public recenterOnShip(shipPos: Vec2): void {
    this.x = shipPos.x;
    this.y = shipPos.y;
    this.followShip = true;
    if (this.isGalaxyView) {
      this.zoom = this.savedFlightZoom;
      this.isGalaxyView = false;
    }
  }

  public frameGalaxy(screenW: number, screenH: number): void {
    if (!this.isGalaxyView) {
      this.savedFlightZoom = Math.max(this.zoom, 0.25);
    }
    this.x = 0;
    this.y = 0;
    this.followShip = false;
    this.isGalaxyView = true;
    const minDim = Math.max(Math.min(screenW, screenH), 320);
    this.zoom = clamp(minDim / 60_000, MIN_ZOOM, MAX_ZOOM);
  }

  public isInGalaxyView(): boolean {
    return this.isGalaxyView;
  }

  public addShake(intensity: number): void {
    this.shakeIntensity = Math.min(28, this.shakeIntensity + Math.max(0, intensity));
  }

  public toggleGalaxyView(screenW: number, screenH: number, shipPos: Vec2): void {
    if (this.isGalaxyView) {
      this.recenterOnShip(shipPos);
    } else {
      this.frameGalaxy(screenW, screenH);
    }
  }

  public update(realDt: number, shipPos: Vec2): void {
    if (this.followShip) {
      const lerp = 1 - Math.exp(-realDt * 18);
      if (Math.hypot(shipPos.x - this.x, shipPos.y - this.y) > 400) {
        this.x = shipPos.x;
        this.y = shipPos.y;
      } else {
        this.x += (shipPos.x - this.x) * lerp;
        this.y += (shipPos.y - this.y) * lerp;
      }
    }

    this.shakeIntensity = Math.max(
      0,
      this.shakeIntensity - realDt * 24 - this.shakeIntensity * realDt * 5.5,
    );
    if (this.shakeIntensity < 0.1) {
      this.shakeOffsetX = 0;
      this.shakeOffsetY = 0;
    } else {
      this.shakeOffsetX = (Math.random() * 2 - 1) * this.shakeIntensity;
      this.shakeOffsetY = (Math.random() * 2 - 1) * this.shakeIntensity;
    }
  }

  public getAimWorldPos(screenW: number, screenH: number): Vec2 {
    return this.screenToWorld(this.pointerX, this.pointerY, screenW, screenH);
  }

  public applyToContainer(world: Container, screenW: number, screenH: number): void {
    world.scale.set(this.zoom);
    world.position.set(
      screenW * 0.5 - this.x * this.zoom + this.shakeOffsetX,
      screenH * 0.5 - this.y * this.zoom + this.shakeOffsetY,
    );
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
    const pos = this.getCanvasLocalPos(e);
    this.pointerX = pos.x;
    this.pointerY = pos.y;
    this.pointerOverCanvas = true;

    if (e.button === 0) {
      this.isFiring = true;
      return;
    }

    if (e.button === 1 || e.button === 2) {
      this.activePanPointerId = e.pointerId;
      this.lastPanX = pos.x;
      this.lastPanY = pos.y;
      this.followShip = false;
    }
  }

  private handlePointerMove(e: PointerEvent): void {
    const pos = this.getCanvasLocalPos(e);
    this.pointerX = pos.x;
    this.pointerY = pos.y;
    this.pointerOverCanvas = e.target === this.canvas;

    if (e.pointerId === this.activePanPointerId) {
      const dx = pos.x - this.lastPanX;
      const dy = pos.y - this.lastPanY;
      this.x -= dx / this.zoom;
      this.y -= dy / this.zoom;
      this.lastPanX = pos.x;
      this.lastPanY = pos.y;
      this.isGalaxyView = false;
    }
  }

  private handlePointerUp(e: PointerEvent): void {
    if (e.button === 0) {
      this.isFiring = false;
    }
    if (e.pointerId === this.activePanPointerId) {
      this.activePanPointerId = null;
    }
  }

  private handleWheel(e: WheelEvent): void {
    e.preventDefault();
    const factor = Math.exp(-e.deltaY * 0.0012);
    const oldZoom = this.zoom;
    const newZoom = clamp(oldZoom * factor, MIN_ZOOM, MAX_ZOOM);
    if (Math.abs(newZoom - oldZoom) < 1e-7) return;

    this.isGalaxyView = false;
    if (this.followShip) {
      this.zoom = newZoom;
    } else {
      const { width, height } = this.callbacks.getScreenSize();
      const pos = this.getCanvasLocalPos(e);
      const worldBefore = this.screenToWorld(pos.x, pos.y, width, height);
      this.zoom = newZoom;
      this.x = worldBefore.x - (pos.x - width * 0.5) / newZoom;
      this.y = worldBefore.y - (pos.y - height * 0.5) / newZoom;
    }
  }
}
