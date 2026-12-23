import { Container, Graphics } from 'pixi.js';
import { clamp, lerp } from '../core/math';
import type { CelestialBody } from '../simulation/body';

/**
 * Manages the PixiJS sprite/graphics container for celestial bodies
 * (black holes, suns, planets, moons), including incremental add/remove/resize sync
 * and per-frame position interpolation & LOD minimum-radius scaling.
 */
export class BodySpriteLayer {
  public readonly bodyLayer = new Container();

  private readonly bodyGraphics = new Map<string, Graphics>();
  private bhGraphic: Graphics | null = null;
  private bhId: string | null = null;

  public syncBodies(
    bodies: readonly CelestialBody[],
    destroyedIds?: ReadonlySet<string>,
    radiusChangedIds?: ReadonlySet<string>,
  ): void {
    if (destroyedIds && destroyedIds.size > 0) {
      for (const id of destroyedIds) {
        const g = this.bodyGraphics.get(id);
        if (g) {
          this.bodyLayer.removeChild(g);
          g.destroy();
          this.bodyGraphics.delete(id);
        }
        if (id === this.bhId) {
          this.bhGraphic = null;
          this.bhId = null;
        }
      }
    }

    for (let i = 0; i < bodies.length; i++) {
      const body = bodies[i];
      let g = this.bodyGraphics.get(body.id);

      if (!g) {
        g = this.createBodyGraphic(body);
        g.position.set(body.position.x, body.position.y);
        if (body.type === 'black_hole') {
          this.bodyLayer.addChildAt(g, 0);
          this.bhGraphic = g;
          this.bhId = body.id;
        } else {
          this.bodyLayer.addChild(g);
        }
        this.bodyGraphics.set(body.id, g);
      } else if (radiusChangedIds && radiusChangedIds.has(body.id)) {
        this.drawBodyInto(g, body);
      }
    }
  }

  public update(
    bodies: readonly CelestialBody[],
    renderAlpha: number,
    zoom: number,
    animTime: number,
  ): void {
    if (this.bhGraphic) {
      this.bhGraphic.rotation = animTime * 0.18;
    }

    const sunMinWorldR = clamp(3.0 / zoom, 0, 120);
    const planetMinWorldR = clamp(1.4 / zoom, 0, 40);

    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      const g = this.bodyGraphics.get(b.id);
      if (!g) continue;

      const bx = lerp(b.prevPosition.x, b.position.x, renderAlpha);
      const by = lerp(b.prevPosition.y, b.position.y, renderAlpha);
      g.position.set(bx, by);

      if (b.type === 'sun' && b.radius < sunMinWorldR) {
        g.scale.set(sunMinWorldR / b.radius);
      } else if (b.type === 'planet' && zoom < 0.12 && b.radius < planetMinWorldR) {
        g.scale.set(planetMinWorldR / b.radius);
      } else if (g.scale.x !== 1) {
        g.scale.set(1);
      }
    }
  }

  public clear(): void {
    this.bodyLayer.removeChildren();
    for (const g of this.bodyGraphics.values()) {
      g.destroy();
    }
    this.bodyGraphics.clear();
    this.bhGraphic = null;
    this.bhId = null;
  }

  public dispose(): void {
    this.clear();
    this.bodyLayer.destroy();
  }

  private createBodyGraphic(body: CelestialBody): Graphics {
    const g = new Graphics();
    this.drawBodyInto(g, body);
    return g;
  }

  private drawBodyInto(g: Graphics, body: CelestialBody): void {
    g.clear();
    const r = body.radius;

    if (body.type === 'black_hole') {
      g.circle(0, 0, r * 3.8).fill({ color: 0x3a1c71, alpha: 0.14 });
      g.circle(0, 0, r * 2.75).fill({ color: 0xff6b35, alpha: 0.16 });
      g.ellipse(0, 0, r * 2.55, r * 1.15).stroke({ width: r * 0.34, color: 0xff7b2f, alpha: 0.28 });
      g.ellipse(0, 0, r * 1.95, r * 0.9).stroke({ width: r * 0.18, color: 0xffc875, alpha: 0.45 });
      g.circle(0, 0, r * 1.48).fill({ color: 0xffb347, alpha: 0.26 });
      g.circle(0, 0, r * 1.07).stroke({ width: Math.max(4, r * 0.12), color: 0xffdf91, alpha: 0.9 });
      g.circle(0, 0, r).fill({ color: 0x030308 });
      return;
    }

    if (body.type === 'sun') {
      const glow = body.glowColor ?? body.color;
      g.circle(0, 0, r * 3.6).fill({ color: glow, alpha: 0.08 });
      g.circle(0, 0, r * 2.3).fill({ color: glow, alpha: 0.18 });
      g.circle(0, 0, r * 1.45).fill({ color: glow, alpha: 0.34 });
      g.circle(0, 0, r).fill({ color: body.color });
      g.circle(-r * 0.22, -r * 0.22, r * 0.48).fill({ color: 0xffffff, alpha: 0.35 });
      return;
    }

    if (body.type === 'planet') {
      if (body.hasRing) {
        g.ellipse(0, 0, r * 2.05, r * 0.72).stroke({
          width: Math.max(1.2, r * 0.26),
          color: body.glowColor ?? body.color,
          alpha: 0.48,
        });
      }
      if (body.glowColor !== undefined) {
        g.circle(0, 0, r * 1.55).fill({ color: body.glowColor, alpha: 0.14 });
      }
      g.circle(0, 0, r).fill({ color: body.color });
      g.circle(-r * 0.28, -r * 0.28, r * 0.38).fill({ color: 0xffffff, alpha: 0.22 });
      return;
    }

    g.circle(0, 0, r).fill({ color: body.color });
    g.circle(-r * 0.25, -r * 0.25, r * 0.35).fill({ color: 0xffffff, alpha: 0.25 });
  }
}
