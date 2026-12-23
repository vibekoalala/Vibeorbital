import type { Graphics } from 'pixi.js';
import { clamp, isInBounds, lerp, type ViewportBounds } from '../core/math';
import type { PlayerShip } from '../game/types';
import { forEachTrailPoint, type CelestialBody } from '../simulation/body';
import type {
  RelativeTrajectory,
  TrajectoryPoint,
  TrajectoryPrediction,
} from '../simulation/prediction';

const TRAIL_OPACITY = 0.75;

/**
 * Renders historical orbital trails for celestial bodies & player ship,
 * as well as inertial and KSP-style SOI-relative trajectory predictions.
 */
export class TrajectoryRenderer {
  public drawBatchedTrails(
    g: Graphics,
    bodies: readonly CelestialBody[],
    player: PlayerShip,
    bounds: ViewportBounds,
    zoom: number,
    alpha = 1,
  ): void {
    g.clear();

    const lineWidth = clamp(1.3 / zoom, 0.8, 22);
    const drawMoonTrails = zoom >= 0.18;

    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      if (b.type === 'black_hole') continue;
      if (b.type === 'moon' && !drawMoonTrails) continue;

      const trail = b.trail;
      const count = trail.count;
      if (count < 2) continue;

      const margin = b.type === 'sun' ? 4_500 : b.type === 'planet' ? 950 : 250;
      if (!isInBounds(b.position.x, b.position.y, margin, bounds)) {
        continue;
      }

      const midPoint = Math.floor(count * 0.45);
      const baseAlpha =
        (b.type === 'sun' ? 0.3 : b.type === 'planet' ? 0.42 : 0.34) * TRAIL_OPACITY;
      const color = b.glowColor ?? b.color;
      const width = b.type === 'sun' ? lineWidth * 1.2 : lineWidth;

      forEachTrailPoint(trail, (x, y, index) => {
        if (index === 0) {
          g.moveTo(x, y);
        } else {
          g.lineTo(x, y);
          if (midPoint >= 1 && index === midPoint) {
            g.stroke({ width, color, alpha: baseAlpha * 0.32 });
            g.moveTo(x, y);
          }
        }
      });
      g.stroke({ width, color, alpha: baseAlpha });
    }

    // Player ship trail
    const pTrail = player.trail;
    if (pTrail.count >= 2) {
      const width = clamp(1.8 / zoom, 1.0, 12);
      forEachTrailPoint(pTrail, (x, y, index) => {
        if (index === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      });
      g.lineTo(
        lerp(player.prevPosition.x, player.position.x, alpha),
        lerp(player.prevPosition.y, player.position.y, alpha),
      );
      g.stroke({ width, color: 0x56cfe1, alpha: 0.42 * TRAIL_OPACITY });
    }
  }

  public drawPrediction(
    g: Graphics,
    prediction: TrajectoryPrediction | null,
    zoom: number,
    animTime = 0,
  ): void {
    g.clear();
    if (!prediction || prediction.points.length < 2) return;

    const isCollision = prediction.collision !== null;
    const classicColor = isCollision ? 0xff7b54 : 0x56cfe1;
    const sysRel = prediction.systemRelative;
    const plRel = prediction.planetRelative;
    const hasRelative = sysRel !== null || plRel !== null;

    if (!hasRelative) {
      // Deep galactic space: classic inertial / black-hole frame curve at full clarity.
      this.drawTrajectoryCurve(g, prediction.points, zoom, classicColor, 1.0, 0.92, 0.45, 0.16);
      this.drawTrajectoryTicks(g, prediction.timeTicks, zoom, classicColor, 1.0);
      if (prediction.collision) {
        this.drawCollisionMarker(
          g,
          prediction.collision.x,
          prediction.collision.y,
          zoom,
          animTime,
          1.0,
        );
      }
      return;
    }

    // 1. Keep the classic galactic curve visible in low opacity for context.
    this.drawTrajectoryCurve(
      g,
      prediction.points,
      zoom,
      classicColor,
      0.78,
      plRel ? 0.15 : 0.22,
      plRel ? 0.08 : 0.11,
      0,
    );

    // 2. Solar system relative frame (sun SOI + planetary orbits & predicted arcs).
    if (sysRel && sysRel.points.length >= 2) {
      const sysColor = isCollision ? 0xff7b54 : 0x56cfe1;
      const isPrimary = plRel === null;

      // Subtle SOI boundary around the reference star.
      g.circle(sysRel.referenceOrigin.x, sysRel.referenceOrigin.y, sysRel.influenceRadius).stroke({
        width: clamp(1.0 / zoom, 0.8, 12),
        color: 0x6f92b5,
        alpha: isPrimary ? 0.11 : 0.07,
      });

      // Planetary orbital rings & predicted forward arcs around the reference star.
      this.drawRelativeBodyPaths(g, sysRel, zoom, isPrimary ? 0.16 : 0.12, isPrimary ? 0.52 : 0.36);

      // Ship's system-relative orbital curve.
      this.drawTrajectoryCurve(
        g,
        sysRel.points,
        zoom,
        sysColor,
        isPrimary ? 1.08 : 0.9,
        isPrimary ? 0.95 : 0.48,
        isPrimary ? 0.5 : 0.24,
        isPrimary ? 0.18 : 0.06,
      );

      if (isPrimary) {
        this.drawTrajectoryTicks(g, sysRel.timeTicks, zoom, sysColor, 1.0);
        if (sysRel.collisionPoint) {
          this.drawCollisionMarker(
            g,
            sysRel.collisionPoint.x,
            sysRel.collisionPoint.y,
            zoom,
            animTime,
            1.0,
          );
        }
      }
    }

    // 3. Planet-level local SOI relative frame (KSP patched-conic style).
    if (plRel && plRel.points.length >= 2) {
      const plColor = isCollision ? 0xff595e : 0xffd166;

      // Subtle SOI circle around the reference planet.
      g.circle(plRel.referenceOrigin.x, plRel.referenceOrigin.y, plRel.influenceRadius).stroke({
        width: clamp(1.1 / zoom, 0.7, 10),
        color: 0xffd166,
        alpha: 0.18,
      });

      // Moons orbiting the reference planet (if any).
      this.drawRelativeBodyPaths(g, plRel, zoom, 0.18, 0.52);

      // Ship's planet-relative orbital curve.
      this.drawTrajectoryCurve(g, plRel.points, zoom, plColor, 1.12, 0.96, 0.54, 0.2);
      this.drawTrajectoryTicks(g, plRel.timeTicks, zoom, plColor, 1.0);
      if (plRel.collisionPoint) {
        this.drawCollisionMarker(
          g,
          plRel.collisionPoint.x,
          plRel.collisionPoint.y,
          zoom,
          animTime,
          1.0,
        );
      }
    }
  }

  private drawTrajectoryCurve(
    g: Graphics,
    pts: readonly TrajectoryPoint[],
    zoom: number,
    color: number,
    widthScale: number,
    primaryAlpha: number,
    tailAlpha: number,
    glowAlpha: number,
  ): void {
    if (pts.length < 2) return;
    const strokeW = (2.0 / zoom) * widthScale;

    if (glowAlpha > 0.005) {
      g.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) {
        g.lineTo(pts[i].x, pts[i].y);
      }
      g.stroke({ width: strokeW * 2.5, color, alpha: glowAlpha });
    }

    const split = Math.floor(pts.length * 0.55);
    g.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i <= split; i++) {
      g.lineTo(pts[i].x, pts[i].y);
    }
    g.stroke({ width: strokeW, color, alpha: primaryAlpha });

    if (split < pts.length - 1) {
      g.moveTo(pts[split].x, pts[split].y);
      for (let i = split + 1; i < pts.length; i++) {
        g.lineTo(pts[i].x, pts[i].y);
      }
      g.stroke({ width: strokeW * 0.85, color, alpha: tailAlpha });
    }
  }

  private drawTrajectoryTicks(
    g: Graphics,
    ticks: ReadonlyArray<{ x: number; y: number }>,
    zoom: number,
    color: number,
    alphaScale = 1,
  ): void {
    const tickR = 3.2 / zoom;
    for (let i = 0; i < ticks.length; i++) {
      const tick = ticks[i];
      g.circle(tick.x, tick.y, tickR).fill({ color: 0xffffff, alpha: 0.85 * alphaScale });
      g.circle(tick.x, tick.y, tickR * 1.6).stroke({
        width: 1 / zoom,
        color,
        alpha: 0.55 * alphaScale,
      });
    }
  }

  private drawCollisionMarker(
    g: Graphics,
    x: number,
    y: number,
    zoom: number,
    animTime: number,
    alphaScale = 1,
  ): void {
    const pulse = 1 + Math.sin(animTime * 9) * 0.25;
    const mr = (10 / zoom) * pulse;
    const xr = 7 / zoom;
    const cw = 2.4 / zoom;

    g.circle(x, y, mr).stroke({ width: cw * 0.8, color: 0xff4d4d, alpha: 0.9 * alphaScale });
    g.moveTo(x - xr, y - xr)
      .lineTo(x + xr, y + xr)
      .moveTo(x - xr, y + xr)
      .lineTo(x + xr, y - xr)
      .stroke({ width: cw, color: 0xffd166, alpha: 0.95 * alphaScale });
  }

  private drawRelativeBodyPaths(
    g: Graphics,
    rel: RelativeTrajectory,
    zoom: number,
    ringAlpha: number,
    arcAlpha: number,
  ): void {
    const ox = rel.referenceOrigin.x;
    const oy = rel.referenceOrigin.y;
    const ringWidth = clamp(1.1 / zoom, 0.7, 14);
    const arcWidth = clamp(1.5 / zoom, 0.9, 16);
    const ghostR = 3.0 / zoom;

    for (let i = 0; i < rel.bodyPaths.length; i++) {
      const bp = rel.bodyPaths[i];
      if (bp.orbitRadius > 1) {
        g.circle(ox, oy, bp.orbitRadius).stroke({
          width: ringWidth,
          color: bp.color,
          alpha: ringAlpha,
        });
      }

      if (bp.points.length >= 2) {
        g.moveTo(bp.points[0].x, bp.points[0].y);
        for (let k = 1; k < bp.points.length; k++) {
          g.lineTo(bp.points[k].x, bp.points[k].y);
        }
        g.stroke({ width: arcWidth, color: bp.color, alpha: arcAlpha });

        const end = bp.points[bp.points.length - 1];
        g.circle(end.x, end.y, ghostR).stroke({
          width: 1.1 / zoom,
          color: bp.color,
          alpha: Math.min(0.85, arcAlpha * 1.35),
        });
      }
    }
  }
}
