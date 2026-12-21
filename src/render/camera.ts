/**
 * Fixed-orientation (non-rotating) 2D orbital camera with smooth real-time zoom
 * and automatic full-system framing when the orbital map pause mode is active.
 */
export class OrbitalCamera {
  public x = 0;
  public y = 0;
  public zoom = 0.85;

  private targetZoom = 0.85;
  private readonly minZoom = 0.12;
  private readonly maxZoom = 2.4;

  public savedZoom = 0.85;
  public mapPaused = false;

  public adjustZoom(deltaY: number): void {
    const factor = deltaY > 0 ? 0.86 : 1.16;
    this.targetZoom = Math.min(this.maxZoom, Math.max(this.minZoom, this.targetZoom * factor));
  }

  public setMapPaused(paused: boolean, width: number, height: number): void {
    if (paused === this.mapPaused) return;
    this.mapPaused = paused;
    if (paused) {
      this.savedZoom = this.targetZoom;
      const minDim = Math.min(width, height);
      this.targetZoom = Math.max(this.minZoom, Math.min(0.32, (minDim * 0.43) / 2450));
    } else {
      this.targetZoom = this.savedZoom;
    }
  }

  public update(shipX: number, shipY: number, dt: number): void {
    const zoomAlpha = 1 - Math.exp(-9 * dt);
    this.zoom += (this.targetZoom - this.zoom) * zoomAlpha;

    const desiredX = this.mapPaused ? 0 : shipX;
    const desiredY = this.mapPaused ? 0 : shipY;
    const posAlpha = 1 - Math.exp(-10 * dt);
    this.x += (desiredX - this.x) * posAlpha;
    this.y += (desiredY - this.y) * posAlpha;
  }

  public snapTo(x: number, y: number): void {
    this.x = x;
    this.y = y;
  }

  public screenToWorld(sx: number, sy: number, width: number, height: number): { x: number; y: number } {
    return {
      x: this.x + (sx - width / 2) / this.zoom,
      y: this.y + (sy - height / 2) / this.zoom,
    };
  }
}
