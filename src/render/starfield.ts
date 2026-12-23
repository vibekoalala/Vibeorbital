import { clamp } from '../core/math';
import type { Vec2 } from '../simulation/body';

export type StarfieldLayer = 'deep' | 'mid' | 'dust';

export interface StarfieldParticle {
  nx: number;
  ny: number;
  size: number;
  alpha: number;
  color: number;
  parallax: number;
  layer: StarfieldLayer;
}

export interface ZoomLayerFactors {
  /** Opacity multiplier [0..1] for mid-depth parallax stars. */
  midAlpha: number;
  /** Opacity multiplier [0..1] for foreground speed/reference dust particles. */
  dustAlpha: number;
}

export interface StarfieldUpdateResult {
  midAlpha: number;
  dustAlpha: number;
  /** Smoothed camera motion in screen pixels/second (for subtle dust streaks). */
  screenVelX: number;
  screenVelY: number;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge1 === edge0) {
    return x < edge0 ? 0 : 1;
  }
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function mod1(v: number): number {
  const m = v % 1;
  return m < 0 ? m + 1 : m;
}

/**
 * Computes layer visibility factors based on camera zoom.
 * - Zoomed out (galaxy view, zoom <= 0.14): only deep static/near-static stars.
 * - Mid zoom (0.14..0.55): mid-depth parallax stars fade in.
 * - Close/flight zoom (0.28..0.72+): foreground speed/reference dust particles fade in.
 */
export function computeZoomFactors(zoom: number): ZoomLayerFactors {
  return {
    midAlpha: smoothstep(0.14, 0.55, zoom),
    dustAlpha: smoothstep(0.28, 0.72, zoom),
  };
}

export class StarfieldController {
  public readonly particles: StarfieldParticle[] = [];

  public offsetX = 0;
  public offsetY = 0;
  public screenVelX = 0;
  public screenVelY = 0;

  private prevCamX = Number.NaN;
  private prevCamY = Number.NaN;

  constructor(deepCount = 190, midCount = 110, dustCount = 95, rng: () => number = Math.random) {
    const starTints = [0xdbe8ff, 0xfff1d6, 0xc7d9ff, 0xffffff, 0xffd6ba];
    const dustTints = [0x9ec5ff, 0xc9e2ff, 0xe2f0ff, 0xb8d4f5];

    for (let i = 0; i < deepCount; i++) {
      this.particles.push({
        nx: rng(),
        ny: rng(),
        size: rng() * 1.1 + 0.35,
        alpha: rng() * 0.38 + 0.14,
        color: starTints[Math.floor(rng() * starTints.length)],
        parallax: 0.02 + rng() * 0.015,
        layer: 'deep',
      });
    }

    for (let i = 0; i < midCount; i++) {
      this.particles.push({
        nx: rng(),
        ny: rng(),
        size: rng() * 1.5 + 0.6,
        alpha: rng() * 0.5 + 0.22,
        color: starTints[Math.floor(rng() * starTints.length)],
        parallax: 0.075 + rng() * 0.045,
        layer: 'mid',
      });
    }

    for (let i = 0; i < dustCount; i++) {
      this.particles.push({
        nx: rng(),
        ny: rng(),
        size: rng() * 1.2 + 0.5,
        alpha: rng() * 0.34 + 0.14,
        color: dustTints[Math.floor(rng() * dustTints.length)],
        parallax: 0.32 + rng() * 0.36,
        layer: 'dust',
      });
    }
  }

  public reset(): void {
    this.offsetX = 0;
    this.offsetY = 0;
    this.screenVelX = 0;
    this.screenVelY = 0;
    this.prevCamX = Number.NaN;
    this.prevCamY = Number.NaN;
  }

  /**
   * Integrates camera displacement scaled by zoom so parallax speed in screen space
   * always remains proportional to the world's on-screen speed, and changing zoom
   * alone never causes stars to slide sideways.
   */
  public update(camX: number, camY: number, zoom: number, dt: number): StarfieldUpdateResult {
    if (Number.isNaN(this.prevCamX) || Number.isNaN(this.prevCamY)) {
      this.prevCamX = camX;
      this.prevCamY = camY;
    }

    const dx = camX - this.prevCamX;
    const dy = camY - this.prevCamY;
    this.prevCamX = camX;
    this.prevCamY = camY;

    const screenDx = dx * zoom;
    const screenDy = dy * zoom;
    this.offsetX += screenDx;
    this.offsetY += screenDy;

    const safeDt = dt > 1e-4 ? dt : 1 / 60;
    const instVelX = screenDx / safeDt;
    const instVelY = screenDy / safeDt;
    // Clamp instantaneous velocity spikes (e.g. camera teleports) before smoothing
    const instSpeed = Math.hypot(instVelX, instVelY);
    const maxStreakSpeed = 2400;
    const scale = instSpeed > maxStreakSpeed ? maxStreakSpeed / instSpeed : 1;
    const smooth = 1 - Math.exp(-safeDt * 12);
    this.screenVelX += (instVelX * scale - this.screenVelX) * smooth;
    this.screenVelY += (instVelY * scale - this.screenVelY) * smooth;

    const { midAlpha, dustAlpha } = computeZoomFactors(zoom);
    return {
      midAlpha,
      dustAlpha,
      screenVelX: this.screenVelX,
      screenVelY: this.screenVelY,
    };
  }

  public getParticleScreenPosInto(
    p: StarfieldParticle,
    viewW: number,
    viewH: number,
    out: Vec2,
  ): void {
    const invW = viewW > 0 ? 1 / viewW : 0;
    const invH = viewH > 0 ? 1 / viewH : 0;
    out.x = mod1(p.nx - this.offsetX * p.parallax * invW) * viewW;
    out.y = mod1(p.ny - this.offsetY * p.parallax * invH) * viewH;
  }

  public getParticleScreenPos(
    p: StarfieldParticle,
    screenW: number,
    screenH: number,
  ): Vec2 {
    const out: Vec2 = { x: 0, y: 0 };
    this.getParticleScreenPosInto(p, screenW, screenH, out);
    return out;
  }
}
