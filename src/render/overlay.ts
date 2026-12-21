import { Container, Graphics, Text, TextStyle } from 'pixi.js';
import type { WorldState } from '../sim/types';

export class OverlayRenderer {
  public readonly root = new Container();
  private readonly trailGraphics = new Graphics();
  private readonly predictionGraphics = new Graphics();
  private readonly aidGraphics = new Graphics();
  private readonly approachLabel: Text;

  constructor() {
    this.approachLabel = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: 'IBM Plex Mono, ui-monospace, monospace',
        fontSize: 10,
        fill: 0x7fdff5,
        fontWeight: '500',
      }),
    });
    this.approachLabel.anchor.set(0.5, 1);
    this.approachLabel.visible = false;

    this.root.addChild(this.trailGraphics, this.predictionGraphics, this.aidGraphics, this.approachLabel);
  }

  public render(world: WorldState, zoom: number, showRendezvousAid: boolean): void {
    const invZoom = 1 / Math.max(zoom, 0.08);

    // 1. Recent breadcrumb trail
    this.trailGraphics.clear();
    if (world.trail.length > 1) {
      this.trailGraphics.moveTo(world.trail[0].x, world.trail[0].y);
      for (let i = 1; i < world.trail.length; i++) {
        this.trailGraphics.lineTo(world.trail[i].x, world.trail[i].y);
      }
      this.trailGraphics.stroke({
        width: Math.max(1, 1.3 * invZoom),
        color: 0x9fc2de,
        alpha: 0.24,
      });
    }

    // 2. Deterministic predicted trajectory (raw curve, stops at collision)
    this.predictionGraphics.clear();
    const { points, hitBodyId, closestApproach } = world.prediction;
    if (points.length > 1) {
      this.predictionGraphics.moveTo(points[0].x, points[0].y);
      for (let i = 1; i < points.length; i++) {
        this.predictionGraphics.lineTo(points[i].x, points[i].y);
      }
      this.predictionGraphics.stroke({
        width: Math.max(1.2, 1.8 * invZoom),
        color: hitBodyId ? 0xf06e64 : 0x57c7e8,
        alpha: 0.72,
      });

      // Small end tick (or impact X when colliding)
      const end = points[points.length - 1];
      if (hitBodyId) {
        const s = 5.5 * Math.min(1.8, invZoom);
        this.predictionGraphics
          .moveTo(end.x - s, end.y - s)
          .lineTo(end.x + s, end.y + s)
          .moveTo(end.x + s, end.y - s)
          .lineTo(end.x - s, end.y + s)
          .stroke({ width: Math.max(1.4, 2 * invZoom), color: 0xf06e64, alpha: 0.92 });
      }
    }

    // 3. Optional rendezvous aid (A/B toggle)
    this.aidGraphics.clear();
    this.approachLabel.visible = false;

    if (showRendezvousAid) {
      const target = world.selectedTargetId
        ? world.stations.find((s) => s.def.id === world.selectedTargetId) ?? null
        : null;

      // Relative velocity vector arrow from ship when near selected target
      if (target) {
        const dist = Math.hypot(world.ship.x - target.x, world.ship.y - target.y);
        if (dist < 460) {
          const rvx = world.ship.vx - target.vx;
          const rvy = world.ship.vy - target.vy;
          const scale = 0.85;
          this.aidGraphics
            .moveTo(world.ship.x, world.ship.y)
            .lineTo(world.ship.x + rvx * scale, world.ship.y + rvy * scale)
            .stroke({ width: Math.max(1.1, 1.5 * invZoom), color: 0xf5b64c, alpha: 0.78 });
        }
      }

      // Closest approach ghost marker for selected target
      if (closestApproach) {
        const r = 6.5 * Math.min(1.7, invZoom);

        // Link line between ship future position and target ghost position
        this.aidGraphics
          .moveTo(closestApproach.shipX, closestApproach.shipY)
          .lineTo(closestApproach.targetX, closestApproach.targetY)
          .stroke({ width: Math.max(0.9, 1.1 * invZoom), color: 0x7fdff5, alpha: 0.48 });

        // Ship future position marker
        this.aidGraphics
          .circle(closestApproach.shipX, closestApproach.shipY, r * 0.72)
          .fill({ color: 0x57c7e8, alpha: 0.9 });

        // Target ghost diamond
        this.aidGraphics
          .moveTo(closestApproach.targetX, closestApproach.targetY - r)
          .lineTo(closestApproach.targetX + r, closestApproach.targetY)
          .lineTo(closestApproach.targetX, closestApproach.targetY + r)
          .lineTo(closestApproach.targetX - r, closestApproach.targetY)
          .closePath()
          .stroke({ width: Math.max(1.2, 1.6 * invZoom), color: 0x7fdff5, alpha: 0.92 });

        this.approachLabel.text = `Δ ${Math.round(closestApproach.distance)}u · t+${closestApproach.time.toFixed(1)}s · v_r ${closestApproach.relSpeed.toFixed(1)}`;
        this.approachLabel.scale.set(Math.min(1.45, Math.max(0.68, invZoom)));
        this.approachLabel.x = closestApproach.targetX;
        this.approachLabel.y = closestApproach.targetY - r - 6 * Math.min(1.4, invZoom);
        this.approachLabel.visible = true;
      }
    }
  }
}
