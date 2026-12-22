import { Container, Graphics, type Application } from 'pixi.js';
import type { CelestialBody } from '../simulation/body';
import type { VisualEffectEvent } from '../simulation/collisions';
import type { TrajectoryPrediction } from '../simulation/prediction';
import type { CameraController } from './camera';

interface StarPoint {
  nx: number; // normalized [0..1]
  ny: number;
  size: number;
  alpha: number;
  color: number;
  depth: number;
}

interface ActiveEffect {
  event: VisualEffectEvent;
  age: number;
  sparks: Array<{ angle: number; speed: number; size: number }>;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function mod1(v: number): number {
  const m = v % 1;
  return m < 0 ? m + 1 : m;
}

export class SceneRenderer {
  private readonly app: Application;
  private readonly starfieldGraphics: Graphics;
  private readonly world: Container;
  private readonly trailGraphics: Graphics;
  private readonly predictionGraphics: Graphics;
  private readonly bodyLayer: Container;
  private readonly fxGraphics: Graphics;
  private readonly selectionGraphics: Graphics;

  private readonly bodyGraphics = new Map<string, Graphics>();
  private readonly stars: StarPoint[] = [];
  private readonly activeEffects: ActiveEffect[] = [];

  private lastScreenW = 0;
  private lastScreenH = 0;
  private animTime = 0;
  private trailOpacity = 0.75;
  private bhGraphic: Graphics | null = null;
  private bhId: string | null = null;

  constructor(app: Application) {
    this.app = app;

    this.starfieldGraphics = new Graphics();
    this.world = new Container();
    this.trailGraphics = new Graphics();
    this.predictionGraphics = new Graphics();
    this.bodyLayer = new Container();
    this.fxGraphics = new Graphics();
    this.selectionGraphics = new Graphics();

    this.world.addChild(
      this.trailGraphics,
      this.predictionGraphics,
      this.bodyLayer,
      this.fxGraphics,
      this.selectionGraphics,
    );

    this.app.stage.addChild(this.starfieldGraphics, this.world);
    this.initStars(260);
  }

  private initStars(count: number): void {
    const tints = [0xdbe8ff, 0xfff1d6, 0xc7d9ff, 0xffffff, 0xffd6ba];
    for (let i = 0; i < count; i++) {
      const layer = i < count * 0.65 ? 0 : 1;
      this.stars.push({
        nx: Math.random(),
        ny: Math.random(),
        size: layer === 0 ? Math.random() * 1.1 + 0.35 : Math.random() * 1.6 + 0.65,
        alpha: layer === 0 ? Math.random() * 0.38 + 0.14 : Math.random() * 0.55 + 0.25,
        color: tints[Math.floor(Math.random() * tints.length)],
        depth: layer === 0 ? 0.000018 : 0.000042,
      });
    }
  }

  public setTrailOpacity(opacity: number): void {
    this.trailOpacity = clamp(opacity, 0, 1);
  }

  public clearAll(): void {
    this.bodyLayer.removeChildren();
    for (const g of this.bodyGraphics.values()) {
      g.destroy();
    }
    this.bodyGraphics.clear();
    this.bhGraphic = null;
    this.bhId = null;
    this.activeEffects.length = 0;
    this.trailGraphics.clear();
    this.predictionGraphics.clear();
    this.fxGraphics.clear();
    this.selectionGraphics.clear();
  }

  public syncBodies(
    bodies: CelestialBody[],
    destroyedIds?: Set<string>,
    radiusChangedIds?: Set<string>,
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

  public addEffects(events: VisualEffectEvent[]): void {
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      const sparks: Array<{ angle: number; speed: number; size: number }> = [];
      const sparkCount = ev.kind === 'supernova' ? 28 : ev.kind === 'merge' ? 10 : ev.kind === 'solar_impact' ? 8 : 0;

      for (let s = 0; s < sparkCount; s++) {
        sparks.push({
          angle: Math.random() * Math.PI * 2,
          speed: 0.4 + Math.random() * 0.9,
          size: ev.kind === 'supernova' ? 3 + Math.random() * 5 : 1.5 + Math.random() * 2.5,
        });
      }

      this.activeEffects.push({
        event: ev,
        age: 0,
        sparks,
      });
    }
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
      // Soft outer gravitational halo & swirling accretion disk
      g.circle(0, 0, r * 3.8).fill({ color: 0x3a1c71, alpha: 0.14 });
      g.circle(0, 0, r * 2.75).fill({ color: 0xff6b35, alpha: 0.16 });
      g.ellipse(0, 0, r * 2.55, r * 1.15).stroke({ width: r * 0.34, color: 0xff7b2f, alpha: 0.28 });
      g.ellipse(0, 0, r * 1.95, r * 0.9).stroke({ width: r * 0.18, color: 0xffc875, alpha: 0.45 });
      g.circle(0, 0, r * 1.48).fill({ color: 0xffb347, alpha: 0.26 });
      // Bright photon ring
      g.circle(0, 0, r * 1.07).stroke({ width: Math.max(4, r * 0.12), color: 0xffdf91, alpha: 0.9 });
      // Event horizon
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

    // Moon
    g.circle(0, 0, r).fill({ color: body.color });
    g.circle(-r * 0.25, -r * 0.25, r * 0.35).fill({ color: 0xffffff, alpha: 0.25 });
  }

  public render(
    realDt: number,
    bodies: CelestialBody[],
    camera: CameraController,
    prediction: TrajectoryPrediction | null,
  ): void {
    this.animTime += realDt;
    const screenW = this.app.screen.width;
    const screenH = this.app.screen.height;

    this.drawStarfield(camera, screenW, screenH);
    camera.applyToContainer(this.world, screenW, screenH);

    const bounds = camera.getViewportWorldBounds(screenW, screenH, 160);
    const zoom = camera.zoom;

    // Gentle rotation on the black hole accretion disk graphic.
    if (this.bhGraphic) {
      this.bhGraphic.rotation = this.animTime * 0.18;
    }

    // Update body positions & subtle distant visibility scaling.
    const sunMinWorldR = clamp(3.0 / zoom, 0, 120);
    const planetMinWorldR = clamp(1.4 / zoom, 0, 40);

    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      const g = this.bodyGraphics.get(b.id);
      if (!g) continue;

      g.position.set(b.position.x, b.position.y);

      if (b.type === 'sun' && b.radius < sunMinWorldR) {
        g.scale.set(sunMinWorldR / b.radius);
      } else if (b.type === 'planet' && zoom < 0.12 && b.radius < planetMinWorldR) {
        g.scale.set(planetMinWorldR / b.radius);
      } else if (g.scale.x !== 1) {
        g.scale.set(1);
      }
    }

    this.drawBatchedTrails(bodies, bounds, zoom, camera.selectedBodyId);
    this.drawPrediction(prediction, zoom);
    this.drawEffects(realDt, zoom);
    this.drawSelectionReticle(bodies, camera, zoom);

    this.lastScreenW = screenW;
    this.lastScreenH = screenH;
  }

  private drawStarfield(camera: CameraController, screenW: number, screenH: number): void {
    // Redraw each frame smoothly with camera parallax.
    if (this.lastScreenW !== screenW || this.lastScreenH !== screenH || this.stars.length > 0) {
      const g = this.starfieldGraphics;
      g.clear();
      for (let i = 0; i < this.stars.length; i++) {
        const s = this.stars[i];
        const sx = mod1(s.nx - camera.x * s.depth) * screenW;
        const sy = mod1(s.ny - camera.y * s.depth) * screenH;
        g.circle(sx, sy, s.size).fill({ color: s.color, alpha: s.alpha });
      }
    }
  }

  private drawBatchedTrails(
    bodies: CelestialBody[],
    bounds: { minX: number; maxX: number; minY: number; maxY: number },
    zoom: number,
    selectedId: string | null,
  ): void {
    const g = this.trailGraphics;
    g.clear();

    if (this.trailOpacity <= 0.01) return;

    const lineWidth = clamp(1.3 / zoom, 0.8, 22);
    const drawMoonTrails = zoom >= 0.18;

    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      if (b.type === 'black_hole') continue;
      if (b.type === 'moon' && !drawMoonTrails && b.id !== selectedId) continue;

      const trail = b.trail;
      const count = trail.count;
      if (count < 2) continue;

      // Coarse viewport culling on current body position (relaxed margin for trail tail).
      const margin = b.type === 'sun' ? 4_500 : b.type === 'planet' ? 950 : 250;
      if (
        b.id !== selectedId &&
        (b.position.x < bounds.minX - margin ||
          b.position.x > bounds.maxX + margin ||
          b.position.y < bounds.minY - margin ||
          b.position.y > bounds.maxY + margin)
      ) {
        continue;
      }

      const startIdx = (trail.head - count + trail.capacity) % trail.capacity;
      const midPoint = Math.floor(count * 0.45);
      const baseAlpha =
        (b.type === 'sun' ? 0.34 : b.type === 'planet' ? 0.5 : 0.42) * this.trailOpacity;
      const color = b.glowColor ?? b.color;
      const width = b.id === selectedId ? lineWidth * 1.45 : b.type === 'sun' ? lineWidth * 1.35 : lineWidth;

      // Tail half (fainter)
      if (midPoint >= 1) {
        const x0 = trail.xs[startIdx];
        const y0 = trail.ys[startIdx];
        g.moveTo(x0, y0);
        for (let k = 1; k <= midPoint; k++) {
          const idx = (startIdx + k) % trail.capacity;
          g.lineTo(trail.xs[idx], trail.ys[idx]);
        }
        g.stroke({ width, color, alpha: baseAlpha * 0.35 });
      }

      // Head half (brighter)
      const headStart = Math.max(0, midPoint);
      const hx0 = trail.xs[(startIdx + headStart) % trail.capacity];
      const hy0 = trail.ys[(startIdx + headStart) % trail.capacity];
      g.moveTo(hx0, hy0);
      for (let k = headStart + 1; k < count; k++) {
        const idx = (startIdx + k) % trail.capacity;
        g.lineTo(trail.xs[idx], trail.ys[idx]);
      }
      g.stroke({ width, color, alpha: baseAlpha });
    }
  }

  private drawPrediction(prediction: TrajectoryPrediction | null, zoom: number): void {
    const g = this.predictionGraphics;
    g.clear();
    if (!prediction || prediction.points.length < 2) return;

    const pts = prediction.points;
    const strokeW = 2.2 / zoom;
    const isCollision = prediction.collision !== null;
    const mainColor = isCollision ? 0xff7b54 : 0x56cfe1;

    // Soft glow under the trajectory curve
    g.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) {
      g.lineTo(pts[i].x, pts[i].y);
    }
    g.stroke({ width: strokeW * 2.6, color: mainColor, alpha: 0.18 });

    // Primary crisp curve (two segments for gentle forward fade)
    const split = Math.floor(pts.length * 0.55);
    g.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i <= split; i++) {
      g.lineTo(pts[i].x, pts[i].y);
    }
    g.stroke({ width: strokeW, color: mainColor, alpha: 0.92 });

    if (split < pts.length - 1) {
      g.moveTo(pts[split].x, pts[split].y);
      for (let i = split + 1; i < pts.length; i++) {
        g.lineTo(pts[i].x, pts[i].y);
      }
      g.stroke({ width: strokeW * 0.85, color: mainColor, alpha: 0.48 });
    }

    // 1-second tick dots along predicted curve
    const tickR = 3.5 / zoom;
    for (let i = 0; i < prediction.timeTicks.length; i++) {
      const tick = prediction.timeTicks[i];
      g.circle(tick.x, tick.y, tickR).fill({ color: 0xffffff, alpha: 0.85 });
      g.circle(tick.x, tick.y, tickR * 1.6).stroke({ width: 1 / zoom, color: mainColor, alpha: 0.55 });
    }

    // Pulsing impact marker if collision is predicted
    if (prediction.collision) {
      const col = prediction.collision;
      const pulse = 1 + Math.sin(this.animTime * 9) * 0.25;
      const mr = (10 / zoom) * pulse;
      const xr = 7 / zoom;
      const cw = 2.4 / zoom;

      g.circle(col.x, col.y, mr).stroke({ width: cw * 0.8, color: 0xff4d4d, alpha: 0.9 });
      g.moveTo(col.x - xr, col.y - xr)
        .lineTo(col.x + xr, col.y + xr)
        .moveTo(col.x - xr, col.y + xr)
        .lineTo(col.x + xr, col.y - xr)
        .stroke({ width: cw, color: 0xffd166, alpha: 0.95 });
    }
  }

  private drawEffects(realDt: number, zoom: number): void {
    const g = this.fxGraphics;
    g.clear();

    const minStroke = 1.6 / zoom;
    let writeIdx = 0;

    for (let i = 0; i < this.activeEffects.length; i++) {
      const fx = this.activeEffects[i];
      fx.age += realDt;
      const t = fx.age / fx.event.duration;
      if (t >= 1) continue;

      this.activeEffects[writeIdx++] = fx;
      const ev = fx.event;
      const easeOut = 1 - Math.pow(1 - t, 3);
      const alpha = 1 - t;
      const currR = ev.radius + (ev.maxRadius - ev.radius) * easeOut;

      if (ev.kind === 'supernova') {
        // Blinding core flash
        if (t < 0.45) {
          const coreAlpha = (1 - t / 0.45) * 0.92;
          g.circle(ev.x, ev.y, currR * 0.42).fill({ color: ev.color, alpha: coreAlpha });
        }
        // Dual expanding shockwave rings
        g.circle(ev.x, ev.y, currR).stroke({
          width: Math.max(minStroke * 2.5, (1 - t) * 28),
          color: ev.secondaryColor ?? ev.color,
          alpha: alpha * 0.85,
        });
        g.circle(ev.x, ev.y, currR * 0.72).stroke({
          width: Math.max(minStroke * 1.5, (1 - t) * 14),
          color: ev.color,
          alpha: alpha * 0.65,
        });
      } else if (ev.kind === 'spawn') {
        g.circle(ev.x, ev.y, currR).stroke({
          width: Math.max(minStroke * 1.6, 4 / zoom),
          color: ev.secondaryColor ?? ev.color,
          alpha: alpha * 0.65,
        });
        g.circle(ev.x, ev.y, currR * 0.35).fill({
          color: ev.color,
          alpha: alpha * 0.16,
        });
      } else if (ev.kind === 'accretion') {
        const shrinkR = ev.maxRadius * (1 - easeOut * 0.7);
        g.circle(ev.x, ev.y, Math.max(shrinkR, 4)).stroke({
          width: Math.max(minStroke * 1.8, 3 / zoom),
          color: ev.secondaryColor ?? ev.color,
          alpha: alpha * 0.8,
        });
      } else {
        // merge / solar_impact / vaporize
        g.circle(ev.x, ev.y, currR).stroke({
          width: Math.max(minStroke * 1.5, 2.5 / zoom),
          color: ev.color,
          alpha: alpha * 0.85,
        });
        if (t < 0.35) {
          g.circle(ev.x, ev.y, ev.radius * (1.8 + t * 2)).fill({
            color: ev.secondaryColor ?? ev.color,
            alpha: (1 - t / 0.35) * 0.65,
          });
        }
      }

      // Expanding debris sparks
      for (let s = 0; s < fx.sparks.length; s++) {
        const sp = fx.sparks[s];
        const dist = currR * sp.speed;
        const sx = ev.x + Math.cos(sp.angle) * dist;
        const sy = ev.y + Math.sin(sp.angle) * dist;
        const sr = Math.max(sp.size, 2 / zoom) * (1 - t * 0.6);
        g.circle(sx, sy, sr).fill({ color: ev.color, alpha: alpha * 0.9 });
      }
    }

    this.activeEffects.length = writeIdx;
  }

  private drawSelectionReticle(
    bodies: CelestialBody[],
    camera: CameraController,
    zoom: number,
  ): void {
    const g = this.selectionGraphics;
    g.clear();

    const selectedId = camera.selectedBodyId;
    if (!selectedId) return;

    const body = bodies.find((b) => b.id === selectedId);
    if (!body) return;

    const x = body.position.x;
    const y = body.position.y;
    const radius = Math.max(body.radius + 6 / zoom, 14 / zoom);
    const strokeW = 1.8 / zoom;
    const pulse = 1 + Math.sin(this.animTime * 4) * 0.05;
    const r = radius * pulse;

    const color = camera.isFollowing ? 0x64dfdf : 0xffbe55;

    if (camera.isFollowing) {
      // Solid reticle circle + 4 crisp cross ticks when following
      g.circle(x, y, r).stroke({ width: strokeW, color, alpha: 0.92 });
    } else {
      // Dashed arc reticle when manually panning with selection preserved
      const segments = 8;
      const step = (Math.PI * 2) / segments;
      const spin = this.animTime * 0.4;
      for (let i = 0; i < segments; i++) {
        const a0 = spin + i * step;
        const a1 = a0 + step * 0.58;
        g.moveTo(x + Math.cos(a0) * r, y + Math.sin(a0) * r);
        g.arc(x, y, r, a0, a1);
      }
      g.stroke({ width: strokeW, color, alpha: 0.92 });
    }

    // 4 directional corner ticks
    const tickInner = r + 2 / zoom;
    const tickOuter = r + 7 / zoom;
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      g.moveTo(x + Math.cos(a) * tickInner, y + Math.sin(a) * tickInner)
        .lineTo(x + Math.cos(a) * tickOuter, y + Math.sin(a) * tickOuter);
    }
    g.stroke({ width: strokeW, color: 0xffffff, alpha: 0.85 });
  }
}
