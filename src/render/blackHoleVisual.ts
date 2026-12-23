import type { Graphics } from 'pixi.js';
import { clamp, lerp } from '../core/math';
import type { Projectile } from '../game/types';
import type { CelestialBody, Vec2 } from '../simulation/body';

const ELLIPSE_SEGMENTS = 28;

function drawRotatedEllipseStroke(
  g: Graphics,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  rotation: number,
  width: number,
  color: number,
  alpha: number,
): void {
  if (rotation === 0) {
    g.ellipse(cx, cy, rx, ry).stroke({ width, color, alpha });
    return;
  }

  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  for (let i = 0; i <= ELLIPSE_SEGMENTS; i++) {
    const a = (i / ELLIPSE_SEGMENTS) * Math.PI * 2;
    const lx = Math.cos(a) * rx;
    const ly = Math.sin(a) * ry;
    const wx = cx + lx * cos - ly * sin;
    const wy = cy + lx * sin + ly * cos;
    if (i === 0) g.moveTo(wx, wy);
    else g.lineTo(wx, wy);
  }
  g.closePath().stroke({ width, color, alpha });
}

/**
 * Draws the iconic central black hole visual (lensing halo, warm accretion glow,
 * rotating accretion disk ellipses, golden photon ring, and pitch-black event horizon).
 * Shared between the galactic central black hole and singularity weapon projectiles.
 */
export function drawBlackHoleVisual(
  g: Graphics,
  cx: number,
  cy: number,
  r: number,
  rotation = 0,
  minStroke = 0,
): void {
  g.circle(cx, cy, r * 3.8).fill({ color: 0x3a1c71, alpha: 0.14 });
  g.circle(cx, cy, r * 2.75).fill({ color: 0xff6b35, alpha: 0.16 });
  drawRotatedEllipseStroke(
    g,
    cx,
    cy,
    r * 2.55,
    r * 1.15,
    rotation,
    Math.max(minStroke, r * 0.34),
    0xff7b2f,
    0.28,
  );
  drawRotatedEllipseStroke(
    g,
    cx,
    cy,
    r * 1.95,
    r * 0.9,
    rotation,
    Math.max(minStroke, r * 0.18),
    0xffc875,
    0.45,
  );
  g.circle(cx, cy, r * 1.48).fill({ color: 0xffb347, alpha: 0.26 });
  g.circle(cx, cy, r * 1.07).stroke({
    width: Math.max(minStroke, r * 0.12),
    color: 0xffdf91,
    alpha: 0.9,
  });
  g.circle(cx, cy, r).fill({ color: 0x030308 });
}

export interface SpaghettificationState {
  /** Normalized tidal distortion strength in [0..1]. */
  strength: number;
  /** Unit direction X from entity toward the pulling black hole center. */
  dirX: number;
  /** Unit direction Y from entity toward the pulling black hole center. */
  dirY: number;
  /** Radial elongation factor (>= 1). */
  stretch: number;
  /** Tangential compression factor (<= 1). */
  squeeze: number;
  /** World X of the pulling black hole center. */
  targetX: number;
  /** World Y of the pulling black hole center. */
  targetY: number;
}

export function createSpaghettificationState(): SpaghettificationState {
  return {
    strength: 0,
    dirX: 1,
    dirY: 0,
    stretch: 1,
    squeeze: 1,
    targetX: 0,
    targetY: 0,
  };
}

/**
 * Computes the strongest tidal spaghettification distortion at world position `(x, y)`
 * caused by either a central black hole body or an active singularity weapon projectile.
 * Allocation-free: writes results into `out`.
 */
export function computeSpaghettification(
  x: number,
  y: number,
  bodies: readonly CelestialBody[],
  projectiles: readonly Projectile[],
  interpAlpha: number,
  out: SpaghettificationState,
  includeProjectiles = true,
): SpaghettificationState {
  let bestStrength = 0;
  let bestDirX = 1;
  let bestDirY = 0;
  let bestTargetX = x;
  let bestTargetY = y;

  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    if (b.type !== 'black_hole') continue;
    const bx = lerp(b.prevPosition.x, b.position.x, interpAlpha);
    const by = lerp(b.prevPosition.y, b.position.y, interpAlpha);
    const outerR = b.radius * 3.8;
    const dx = bx - x;
    const dy = by - y;
    const distSq = dx * dx + dy * dy;
    if (distSq >= outerR * outerR || distSq < 1e-6) continue;

    const dist = Math.sqrt(distSq);
    const innerR = b.radius * 1.05;
    const t = clamp((outerR - dist) / Math.max(outerR - innerR, 1), 0, 1);
    const strength = t * t;
    if (strength > bestStrength) {
      bestStrength = strength;
      bestDirX = dx / dist;
      bestDirY = dy / dist;
      bestTargetX = bx;
      bestTargetY = by;
    }
  }

  if (includeProjectiles) {
    for (let i = 0; i < projectiles.length; i++) {
      const p = projectiles[i];
      if (p.vortexPullRadius <= 0) continue;
      const px = lerp(p.prevPosition.x, p.position.x, interpAlpha);
      const py = lerp(p.prevPosition.y, p.position.y, interpAlpha);
      const outerR = p.vortexPullRadius * 0.85;
      const dx = px - x;
      const dy = py - y;
      const distSq = dx * dx + dy * dy;
      if (distSq >= outerR * outerR || distSq < 1e-6) continue;

      const dist = Math.sqrt(distSq);
      const innerR = Math.max(p.radius * 1.6, 8);
      const t = clamp((outerR - dist) / Math.max(outerR - innerR, 1), 0, 1);
      const strength = t * t;
      if (strength > bestStrength) {
        bestStrength = strength;
        bestDirX = dx / dist;
        bestDirY = dy / dist;
        bestTargetX = px;
        bestTargetY = py;
      }
    }
  }

  out.strength = bestStrength;
  out.dirX = bestDirX;
  out.dirY = bestDirY;
  out.stretch = 1 + bestStrength * 2.4;
  out.squeeze = 1 / (1 + bestStrength * 1.6);
  out.targetX = bestTargetX;
  out.targetY = bestTargetY;
  return out;
}

/**
 * Applies radial stretching and tangential compression to a world-space offset `(ox, oy)`
 * around an entity experiencing tidal spaghettification.
 */
export function applySpaghettificationOffset(
  ox: number,
  oy: number,
  spag: Readonly<SpaghettificationState>,
  out: Vec2,
): Vec2 {
  if (spag.strength <= 1e-4) {
    out.x = ox;
    out.y = oy;
    return out;
  }
  const ux = spag.dirX;
  const uy = spag.dirY;
  const projR = (ox * ux + oy * uy) * spag.stretch;
  const projT = (-ox * uy + oy * ux) * spag.squeeze;
  out.x = projR * ux - projT * uy;
  out.y = projR * uy + projT * ux;
  return out;
}
