import type { Rng } from '../core/context';
import type { Vec2 } from '../simulation/body';
import { CameraState } from './cameraState';

export { CameraState, DEFAULT_FLIGHT_ZOOM, MAX_ZOOM, MIN_ZOOM } from './cameraState';

export interface CameraCallbacks {
  getScreenSize: () => { width: number; height: number };
}

/**
 * DOM-bound camera controller extending pure {@link CameraState} with pointer/wheel
 * listeners and a cached canvas bounding rect refreshed on resize/scroll.
 */
export class CameraController extends CameraState {
  public pointerX = 0;
  public pointerY = 0;
  public isFiring = false;
  public pointerOverCanvas = false;
  public touchMode = false;

  private readonly canvas: HTMLCanvasElement;
  private readonly callbacks: CameraCallbacks;

  private activePanPointerId: number | null = null;
  private activeFireTouchId: number | null = null;
  private lastPanX = 0;
  private lastPanY = 0;
  private cachedRect: DOMRect | null = null;
  private readonly activeTouchPointers = new Map<number, { x: number; y: number }>();
  private lastPinchDistance: number | null = null;

  private readonly onPointerDownBound: (e: PointerEvent) => void;
  private readonly onPointerMoveBound: (e: PointerEvent) => void;
  private readonly onPointerUpBound: (e: PointerEvent) => void;
  private readonly onPointerLeaveBound: () => void;
  private readonly onWheelBound: (e: WheelEvent) => void;
  private readonly onContextMenuBound: (e: MouseEvent) => void;
  private readonly onBlurBound: () => void;
  private readonly onInvalidateRectBound: () => void;

  constructor(canvas: HTMLCanvasElement, callbacks: CameraCallbacks, rng: Rng = Math.random) {
    super(rng);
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
      this.activeTouchPointers.clear();
      this.lastPinchDistance = null;
    };
    this.onInvalidateRectBound = () => {
      this.cachedRect = null;
    };

    this.canvas.addEventListener('pointerdown', this.onPointerDownBound);
    window.addEventListener('pointermove', this.onPointerMoveBound);
    window.addEventListener('pointerup', this.onPointerUpBound);
    window.addEventListener('pointercancel', this.onPointerUpBound);
    this.canvas.addEventListener('pointerleave', this.onPointerLeaveBound);
    this.canvas.addEventListener('wheel', this.onWheelBound, { passive: false });
    this.canvas.addEventListener('contextmenu', this.onContextMenuBound);
    window.addEventListener('blur', this.onBlurBound);
    window.addEventListener('resize', this.onInvalidateRectBound);
    window.addEventListener('scroll', this.onInvalidateRectBound, { passive: true, capture: true });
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
    window.removeEventListener('resize', this.onInvalidateRectBound);
    window.removeEventListener('scroll', this.onInvalidateRectBound, true);
    this.cachedRect = null;
  }

  public setTouchMode(enabled: boolean): void {
    this.touchMode = enabled;
  }

  public clearInputs(): void {
    this.isFiring = false;
    this.activePanPointerId = null;
    this.activeFireTouchId = null;
    this.activeTouchPointers.clear();
    this.lastPinchDistance = null;
  }

  public getAimWorldPos(screenW: number, screenH: number): Vec2 {
    return this.screenToWorld(this.pointerX, this.pointerY, screenW, screenH);
  }

  private getCanvasLocalPos(e: { clientX: number; clientY: number }): Vec2 {
    if (!this.cachedRect) {
      this.cachedRect = this.canvas.getBoundingClientRect();
    }
    return {
      x: e.clientX - this.cachedRect.left,
      y: e.clientY - this.cachedRect.top,
    };
  }

  private getPinchDistance(): number | null {
    if (this.activeTouchPointers.size < 2) return null;
    const iter = this.activeTouchPointers.values();
    const a = iter.next().value;
    const b = iter.next().value;
    if (!a || !b) return null;
    return Math.hypot(b.x - a.x, b.y - a.y);
  }

  private handlePointerDown(e: PointerEvent): void {
    const pos = this.getCanvasLocalPos(e);
    this.pointerX = pos.x;
    this.pointerY = pos.y;
    this.pointerOverCanvas = true;

    if (e.pointerType === 'touch') {
      this.activeTouchPointers.set(e.pointerId, { x: pos.x, y: pos.y });
      if (this.activeTouchPointers.size >= 2) {
        this.lastPinchDistance = this.getPinchDistance();
        this.activeFireTouchId = null;
        this.isFiring = false;
        return;
      }
      this.activeFireTouchId = e.pointerId;
      this.isFiring = true;
      return;
    }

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
    this.pointerOverCanvas = e.target === this.canvas;

    if (e.pointerType === 'touch') {
      if (this.activeTouchPointers.has(e.pointerId)) {
        this.activeTouchPointers.set(e.pointerId, { x: pos.x, y: pos.y });
        if (this.activeTouchPointers.size === 2) {
          const dist = this.getPinchDistance();
          if (this.lastPinchDistance !== null && this.lastPinchDistance > 1 && dist !== null && dist > 1) {
            this.zoomByFactor(dist / this.lastPinchDistance);
          }
          this.lastPinchDistance = dist;
          this.activeFireTouchId = null;
          this.isFiring = false;
          return;
        }
        if (e.pointerId === this.activeFireTouchId) {
          this.pointerX = pos.x;
          this.pointerY = pos.y;
        }
      }
      return;
    }

    this.pointerX = pos.x;
    this.pointerY = pos.y;

    if (e.pointerId === this.activePanPointerId) {
      const dx = pos.x - this.lastPanX;
      const dy = pos.y - this.lastPanY;
      this.panByScreenDelta(dx, dy);
      this.lastPanX = pos.x;
      this.lastPanY = pos.y;
    }
  }

  private handlePointerUp(e: PointerEvent): void {
    if (this.activeTouchPointers.has(e.pointerId)) {
      this.activeTouchPointers.delete(e.pointerId);
      if (this.activeTouchPointers.size < 2) {
        this.lastPinchDistance = null;
      }
    }
    if (e.pointerType === 'touch') {
      if (e.pointerId === this.activeFireTouchId) {
        this.activeFireTouchId = null;
        this.isFiring = false;
      }
    } else if (e.button === 0) {
      this.isFiring = false;
    }
    if (e.pointerId === this.activePanPointerId) {
      this.activePanPointerId = null;
    }
  }

  private handleWheel(e: WheelEvent): void {
    e.preventDefault();
    const factor = Math.exp(-e.deltaY * 0.0012);

    if (this.followShip) {
      this.zoomByFactor(factor);
    } else {
      const { width, height } = this.callbacks.getScreenSize();
      const pos = this.getCanvasLocalPos(e);
      this.zoomAtScreenPoint(pos.x, pos.y, factor, width, height);
    }
  }
}
