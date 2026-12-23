import type { Rng } from '../core/context';
import { clamp } from '../core/math';
import type { Vec2 } from '../simulation/body';

export const MIN_ZOOM = 0.015;
export const MAX_ZOOM = 3.5;
export const DEFAULT_FLIGHT_ZOOM = 0.85;

export interface TransformableContainer {
  scale: { set(x: number, y?: number): unknown };
  position: { set(x: number, y?: number): unknown };
}

export interface ViewportWorldBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

/**
 * Pure, DOM-free camera state handling world/screen coordinate transforms,
 * zoom clamping, galaxy framing, ship follow smoothing, and deterministic shake.
 */
export class CameraState {
  public x = 0;
  public y = 0;
  public zoom = DEFAULT_FLIGHT_ZOOM;
  public followShip = true;
  public shakeIntensity = 0;
  public shakeOffsetX = 0;
  public shakeOffsetY = 0;

  protected savedFlightZoom = DEFAULT_FLIGHT_ZOOM;
  protected isGalaxyView = false;
  private readonly rng: Rng;

  constructor(rng: Rng = Math.random) {
    this.rng = rng;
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

  public toggleGalaxyView(screenW: number, screenH: number, shipPos: Vec2): void {
    if (this.isGalaxyView) {
      this.recenterOnShip(shipPos);
    } else {
      this.frameGalaxy(screenW, screenH);
    }
  }

  public isInGalaxyView(): boolean {
    return this.isGalaxyView;
  }

  public addShake(amount: number): void {
    this.shakeIntensity = Math.min(28, this.shakeIntensity + Math.max(0, amount));
  }

  public zoomByFactor(factor: number): void {
    if (!Number.isFinite(factor) || factor <= 0) return;
    const newZoom = clamp(this.zoom * factor, MIN_ZOOM, MAX_ZOOM);
    if (Math.abs(newZoom - this.zoom) < 1e-7) return;
    this.isGalaxyView = false;
    this.zoom = newZoom;
  }

  public zoomAtScreenPoint(
    screenX: number,
    screenY: number,
    factor: number,
    screenW: number,
    screenH: number,
  ): void {
    const oldZoom = this.zoom;
    const newZoom = clamp(oldZoom * factor, MIN_ZOOM, MAX_ZOOM);
    if (Math.abs(newZoom - oldZoom) < 1e-7) return;

    this.isGalaxyView = false;
    const worldBefore = this.screenToWorld(screenX, screenY, screenW, screenH);
    this.zoom = newZoom;
    this.x = worldBefore.x - (screenX - screenW * 0.5 - this.shakeOffsetX) / newZoom;
    this.y = worldBefore.y - (screenY - screenH * 0.5 - this.shakeOffsetY) / newZoom;
  }

  public panByScreenDelta(dx: number, dy: number): void {
    this.x -= dx / this.zoom;
    this.y -= dy / this.zoom;
    this.followShip = false;
    this.isGalaxyView = false;
  }

  public update(dt: number, shipPos?: Vec2): void {
    if (this.followShip && shipPos) {
      const lerp = 1 - Math.exp(-dt * 18);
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
      this.shakeIntensity - dt * 24 - this.shakeIntensity * dt * 5.5,
    );
    if (this.shakeIntensity < 0.1) {
      this.shakeOffsetX = 0;
      this.shakeOffsetY = 0;
    } else {
      this.shakeOffsetX = (this.rng() * 2 - 1) * this.shakeIntensity;
      this.shakeOffsetY = (this.rng() * 2 - 1) * this.shakeIntensity;
    }
  }

  public applyToContainer(world: TransformableContainer, screenW: number, screenH: number): void {
    world.scale.set(this.zoom);
    world.position.set(
      screenW * 0.5 - this.x * this.zoom + this.shakeOffsetX,
      screenH * 0.5 - this.y * this.zoom + this.shakeOffsetY,
    );
  }

  public screenToWorld(sx: number, sy: number, screenW: number, screenH: number): Vec2 {
    return {
      x: this.x + (sx - screenW * 0.5 - this.shakeOffsetX) / this.zoom,
      y: this.y + (sy - screenH * 0.5 - this.shakeOffsetY) / this.zoom,
    };
  }

  public worldToScreenInto(
    worldX: number,
    worldY: number,
    screenW: number,
    screenH: number,
    out: Vec2,
  ): Vec2 {
    out.x = (worldX - this.x) * this.zoom + screenW * 0.5 + this.shakeOffsetX;
    out.y = (worldY - this.y) * this.zoom + screenH * 0.5 + this.shakeOffsetY;
    return out;
  }

  public worldToScreen(worldX: number, worldY: number, screenW: number, screenH: number): Vec2 {
    return this.worldToScreenInto(worldX, worldY, screenW, screenH, { x: 0, y: 0 });
  }

  public getViewportWorldBounds(
    screenW: number,
    screenH: number,
    paddingPx = 120,
  ): ViewportWorldBounds {
    const halfW = (screenW * 0.5 + paddingPx) / this.zoom;
    const halfH = (screenH * 0.5 + paddingPx) / this.zoom;
    return {
      minX: this.x - halfW,
      maxX: this.x + halfW,
      minY: this.y - halfH,
      maxY: this.y + halfH,
    };
  }
}
