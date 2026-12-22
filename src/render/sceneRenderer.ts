import { Container, Graphics, type Application } from 'pixi.js';
import type { GameState, PlayerShip, Station } from '../game/types';
import type { CelestialBody } from '../simulation/body';
import type { VisualEffectEvent } from '../simulation/collisions';
import type { TrajectoryPrediction } from '../simulation/prediction';
import type { CameraController } from './camera';

interface StarPoint {
  nx: number;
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
  private readonly entityGraphics: Graphics;
  private readonly fxGraphics: Graphics;
  private readonly overlayGraphics: Graphics;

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
    this.entityGraphics = new Graphics();
    this.fxGraphics = new Graphics();
    this.overlayGraphics = new Graphics();

    this.world.addChild(
      this.trailGraphics,
      this.predictionGraphics,
      this.bodyLayer,
      this.entityGraphics,
      this.fxGraphics,
    );

    this.app.stage.addChild(this.starfieldGraphics, this.world, this.overlayGraphics);
    this.initStars(280);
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
    this.entityGraphics.clear();
    this.fxGraphics.clear();
    this.overlayGraphics.clear();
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
      const sparkCount =
        ev.kind === 'supernova'
          ? 28
          : ev.kind === 'enemy_explode'
            ? 14
            : ev.kind === 'merge'
              ? 10
              : ev.kind === 'solar_impact'
                ? 8
                : ev.kind === 'hit' || ev.kind === 'bullet_impact'
                  ? 4
                  : 0;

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

  public render(
    realDt: number,
    bodies: CelestialBody[],
    game: GameState,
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

    if (this.bhGraphic) {
      this.bhGraphic.rotation = this.animTime * 0.18;
    }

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

    this.drawBatchedTrails(bodies, game.player, bounds, zoom);
    this.drawPrediction(prediction, zoom);
    this.drawGameEntities(game, bounds, zoom);
    this.drawEffects(realDt, zoom);
    this.drawOverlay(game, camera, screenW, screenH);

    this.lastScreenW = screenW;
    this.lastScreenH = screenH;
  }

  private drawStarfield(camera: CameraController, screenW: number, screenH: number): void {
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
    player: PlayerShip,
    bounds: { minX: number; maxX: number; minY: number; maxY: number },
    zoom: number,
  ): void {
    const g = this.trailGraphics;
    g.clear();

    if (this.trailOpacity <= 0.01) return;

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
      if (
        b.position.x < bounds.minX - margin ||
        b.position.x > bounds.maxX + margin ||
        b.position.y < bounds.minY - margin ||
        b.position.y > bounds.maxY + margin
      ) {
        continue;
      }

      const startIdx = (trail.head - count + trail.capacity) % trail.capacity;
      const midPoint = Math.floor(count * 0.45);
      const baseAlpha =
        (b.type === 'sun' ? 0.3 : b.type === 'planet' ? 0.42 : 0.34) * this.trailOpacity;
      const color = b.glowColor ?? b.color;
      const width = b.type === 'sun' ? lineWidth * 1.2 : lineWidth;

      if (midPoint >= 1) {
        const x0 = trail.xs[startIdx];
        const y0 = trail.ys[startIdx];
        g.moveTo(x0, y0);
        for (let k = 1; k <= midPoint; k++) {
          const idx = (startIdx + k) % trail.capacity;
          g.lineTo(trail.xs[idx], trail.ys[idx]);
        }
        g.stroke({ width, color, alpha: baseAlpha * 0.32 });
      }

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

    // Player ship trail
    const pTrail = player.trail;
    if (pTrail.count >= 2) {
      const startIdx = (pTrail.head - pTrail.count + pTrail.capacity) % pTrail.capacity;
      const width = clamp(1.8 / zoom, 1.0, 12);
      g.moveTo(pTrail.xs[startIdx], pTrail.ys[startIdx]);
      for (let k = 1; k < pTrail.count; k++) {
        const idx = (startIdx + k) % pTrail.capacity;
        g.lineTo(pTrail.xs[idx], pTrail.ys[idx]);
      }
      g.stroke({ width, color: 0x56cfe1, alpha: 0.42 * this.trailOpacity });
    }
  }

  private drawPrediction(prediction: TrajectoryPrediction | null, zoom: number): void {
    const g = this.predictionGraphics;
    g.clear();
    if (!prediction || prediction.points.length < 2) return;

    const pts = prediction.points;
    const strokeW = 2.0 / zoom;
    const isCollision = prediction.collision !== null;
    const mainColor = isCollision ? 0xff7b54 : 0x56cfe1;

    g.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) {
      g.lineTo(pts[i].x, pts[i].y);
    }
    g.stroke({ width: strokeW * 2.5, color: mainColor, alpha: 0.16 });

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
      g.stroke({ width: strokeW * 0.85, color: mainColor, alpha: 0.45 });
    }

    const tickR = 3.2 / zoom;
    for (let i = 0; i < prediction.timeTicks.length; i++) {
      const tick = prediction.timeTicks[i];
      g.circle(tick.x, tick.y, tickR).fill({ color: 0xffffff, alpha: 0.85 });
      g.circle(tick.x, tick.y, tickR * 1.6).stroke({
        width: 1 / zoom,
        color: mainColor,
        alpha: 0.55,
      });
    }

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

  private drawGameEntities(
    game: GameState,
    bounds: { minX: number; maxX: number; minY: number; maxY: number },
    zoom: number,
  ): void {
    const g = this.entityGraphics;
    g.clear();

    const activeDockStation = game.dockingStatus?.station ?? null;
    this.drawStations(g, game, activeDockStation, bounds, zoom);
    this.drawDebris(g, game, bounds, zoom);
    this.drawProjectiles(g, game, zoom);
    this.drawEnemies(g, game, bounds, zoom);
    this.drawPlayer(g, game, zoom);
  }

  private drawStations(
    g: Graphics,
    game: GameState,
    activeDockStation: Station | null,
    bounds: { minX: number; maxX: number; minY: number; maxY: number },
    zoom: number,
  ): void {
    const strokeMin = 1.4 / zoom;
    const dockStatus = game.dockingStatus;

    for (let i = 0; i < game.stations.length; i++) {
      const st = game.stations[i];
      if (
        st.position.x < bounds.minX - 200 ||
        st.position.x > bounds.maxX + 200 ||
        st.position.y < bounds.minY - 200 ||
        st.position.y > bounds.maxY + 200
      ) {
        continue;
      }

      const x = st.position.x;
      const y = st.position.y;
      const r = Math.max(st.radius, 5 / zoom);
      const isActive = activeDockStation?.id === st.id;

      // Docking radius ring when near the player.
      if (isActive && dockStatus) {
        const ringColor = dockStatus.canDock
          ? 0x52b788
          : dockStatus.distanceOk
            ? 0xffbe55
            : 0x56cfe1;
        const pulse = 1 + (dockStatus.canDock ? Math.sin(this.animTime * 6) * 0.04 : 0);
        g.circle(x, y, dockStatus.maxDistance * pulse).stroke({
          width: Math.max(strokeMin, 1.5),
          color: ringColor,
          alpha: dockStatus.canDock ? 0.72 : 0.35,
        });
      }

      // Rotating octagon station body.
      const sides = 8;
      for (let s = 0; s < sides; s++) {
        const a = st.rotation + (s * Math.PI * 2) / sides;
        const px = x + Math.cos(a) * r;
        const py = y + Math.sin(a) * r;
        if (s === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
      g.closePath()
        .fill({ color: 0x16243b, alpha: 0.92 })
        .stroke({ width: Math.max(strokeMin, 1.6), color: 0x72efdd, alpha: 0.9 });

      // Inner docking hub & solar wings.
      const armR = r * 1.45;
      for (let aIdx = 0; aIdx < 4; aIdx++) {
        const a = st.rotation + (aIdx * Math.PI) / 2;
        const bx = x + Math.cos(a) * armR;
        const by = y + Math.sin(a) * armR;
        g.moveTo(x + Math.cos(a) * (r * 0.55), y + Math.sin(a) * (r * 0.55)).lineTo(bx, by);
      }
      g.stroke({ width: Math.max(strokeMin * 0.8, 1.2), color: 0xa8e0ff, alpha: 0.75 });

      const beaconAlpha = 0.55 + 0.4 * Math.sin(this.animTime * 4 + i);
      g.circle(x, y, r * 0.34).fill({
        color: isActive && dockStatus?.canDock ? 0x52b788 : 0x64dfdf,
        alpha: beaconAlpha,
      });
    }
  }

  private drawDebris(
    g: Graphics,
    game: GameState,
    bounds: { minX: number; maxX: number; minY: number; maxY: number },
    zoom: number,
  ): void {
    const player = game.player;
    const strokeW = Math.max(1 / zoom, 0.8);

    for (let i = 0; i < game.debris.length; i++) {
      const d = game.debris[i];
      if (
        d.position.x < bounds.minX - 40 ||
        d.position.x > bounds.maxX + 40 ||
        d.position.y < bounds.minY - 40 ||
        d.position.y > bounds.maxY + 40
      ) {
        continue;
      }

      if (d.magnetized) {
        g.moveTo(d.position.x, d.position.y)
          .lineTo(player.position.x, player.position.y)
          .stroke({ width: strokeW * 0.75, color: 0xffd166, alpha: 0.25 });
      }

      const r = Math.max(d.radius, 2.2 / zoom);
      const ca = Math.cos(d.rotation);
      const sa = Math.sin(d.rotation);
      const x = d.position.x;
      const y = d.position.y;
      const alpha = d.age > d.maxAge - 5 ? clamp((d.maxAge - d.age) / 5, 0.2, 1) : 1;

      g.moveTo(x + ca * r, y + sa * r)
        .lineTo(x - sa * r * 0.75, y + ca * r * 0.75)
        .lineTo(x - ca * r, y - sa * r)
        .lineTo(x + sa * r * 0.75, y - ca * r * 0.75)
        .closePath()
        .fill({ color: d.color, alpha: 0.9 * alpha })
        .stroke({ width: strokeW * 0.6, color: 0xffffff, alpha: 0.55 * alpha });
    }
  }

  private drawProjectiles(g: Graphics, game: GameState, zoom: number): void {
    const minStroke = 1.2 / zoom;
    const BANDS = 6;

    for (let i = 0; i < game.projectiles.length; i++) {
      const p = game.projectiles[i];
      const t = p.trail;
      const count = t.count;

      if (count >= 2) {
        const startIdx = (t.head - count + t.capacity) % t.capacity;
        const baseWidth = Math.max(minStroke, p.radius * 1.05);
        const segCount = count - 1;
        const bands = Math.min(BANDS, segCount);

        for (let b = 0; b < bands; b++) {
          const kStart = Math.floor((b * segCount) / bands);
          const kEnd = Math.floor(((b + 1) * segCount) / bands);
          if (kEnd <= kStart) continue;

          // Progress u in (0..1] from oldest tail (0) to bullet head (1), with fast quadratic fade.
          const u = (b + 1) / bands;
          const alpha = 0.85 * u * u * u;
          const width = baseWidth * (0.35 + 0.65 * u);

          const firstIdx = (startIdx + kStart) % t.capacity;
          g.moveTo(t.xs[firstIdx], t.ys[firstIdx]);
          for (let k = kStart + 1; k <= kEnd; k++) {
            const idx = (startIdx + k) % t.capacity;
            g.lineTo(t.xs[idx], t.ys[idx]);
          }
          g.stroke({ width, color: p.color, alpha });
        }
      }

      const drawR = Math.max(p.radius, 1.8 / zoom);
      g.circle(p.position.x, p.position.y, drawR * 1.9).fill({ color: p.color, alpha: 0.28 });
      g.circle(p.position.x, p.position.y, drawR).fill({ color: 0xffffff, alpha: 0.95 });
    }
  }

  private drawEnemies(
    g: Graphics,
    game: GameState,
    bounds: { minX: number; maxX: number; minY: number; maxY: number },
    zoom: number,
  ): void {
    const strokeW = Math.max(1.2 / zoom, 1.0);

    for (let i = 0; i < game.enemies.length; i++) {
      const e = game.enemies[i];
      if (
        e.position.x < bounds.minX - 60 ||
        e.position.x > bounds.maxX + 60 ||
        e.position.y < bounds.minY - 60 ||
        e.position.y > bounds.maxY + 60
      ) {
        continue;
      }

      const x = e.position.x;
      const y = e.position.y;
      const r = Math.max(e.radius, 4.0 / zoom);
      const c = Math.cos(e.angle);
      const s = Math.sin(e.angle);
      const fill = e.hitFlashTimer > 0 ? 0xffffff : e.color;

      const toWorld = (lx: number, ly: number): [number, number] => [
        x + (lx * c - ly * s) * r,
        y + (lx * s + ly * c) * r,
      ];

      if (e.type === 'swarmer') {
        const p0 = toWorld(1.25, 0);
        const p1 = toWorld(-0.9, 0.85);
        const p2 = toWorld(-0.45, 0);
        const p3 = toWorld(-0.9, -0.85);
        g.moveTo(p0[0], p0[1])
          .lineTo(p1[0], p1[1])
          .lineTo(p2[0], p2[1])
          .lineTo(p3[0], p3[1])
          .closePath()
          .fill({ color: fill })
          .stroke({ width: strokeW * 0.7, color: 0xffffff, alpha: 0.45 });
      } else if (e.type === 'interceptor') {
        const p0 = toWorld(1.3, 0);
        const p1 = toWorld(0.1, 0.95);
        const p2 = toWorld(-1.0, 0.65);
        const p3 = toWorld(-0.55, 0);
        const p4 = toWorld(-1.0, -0.65);
        const p5 = toWorld(0.1, -0.95);
        g.moveTo(p0[0], p0[1])
          .lineTo(p1[0], p1[1])
          .lineTo(p2[0], p2[1])
          .lineTo(p3[0], p3[1])
          .lineTo(p4[0], p4[1])
          .lineTo(p5[0], p5[1])
          .closePath()
          .fill({ color: fill })
          .stroke({ width: strokeW * 0.8, color: 0xffe5b4, alpha: 0.65 });
      } else if (e.type === 'gunship') {
        const sides = 6;
        for (let k = 0; k < sides; k++) {
          const a = (k * Math.PI * 2) / sides;
          const pt = toWorld(Math.cos(a) * 1.08, Math.sin(a) * 0.92);
          if (k === 0) g.moveTo(pt[0], pt[1]);
          else g.lineTo(pt[0], pt[1]);
        }
        g.closePath()
          .fill({ color: fill })
          .stroke({ width: strokeW, color: 0x1a1a2e, alpha: 0.85 });
        const core = toWorld(0.35, 0);
        g.circle(core[0], core[1], r * 0.35).fill({ color: 0xff4d6d, alpha: 0.9 });
      } else {
        // Dreadnought capital hull
        const pts: Array<[number, number]> = [
          toWorld(1.25, 0.32),
          toWorld(1.25, -0.32),
          toWorld(0.4, -0.82),
          toWorld(-0.85, -0.92),
          toWorld(-1.15, -0.45),
          toWorld(-1.15, 0.45),
          toWorld(-0.85, 0.92),
          toWorld(0.4, 0.82),
        ];
        g.moveTo(pts[0][0], pts[0][1]);
        for (let k = 1; k < pts.length; k++) g.lineTo(pts[k][0], pts[k][1]);
        g.closePath()
          .fill({ color: fill })
          .stroke({ width: strokeW * 1.2, color: 0xffd166, alpha: 0.78 });
        const bridge = toWorld(0.2, 0);
        g.circle(bridge[0], bridge[1], r * 0.32).fill({ color: 0x240014, alpha: 0.9 });
      }

      // Crisp HP bar when damaged.
      if (e.hp < e.maxHp && zoom > 0.14) {
        const bw = Math.max(e.radius * 2.1, 16 / zoom);
        const bh = Math.max(2.4, 2.8 / zoom);
        const bx = x - bw * 0.5;
        const by = y - r - 6 / zoom - bh;
        const ratio = clamp(e.hp / e.maxHp, 0, 1);

        g.rect(bx, by, bw, bh).fill({ color: 0x090d1a, alpha: 0.8 });
        g.rect(bx, by, bw * ratio, bh).fill({
          color: ratio > 0.5 ? 0x80ff72 : ratio > 0.25 ? 0xffbe55 : 0xff4d4d,
          alpha: 0.95,
        });
      }
    }
  }

  private drawPlayer(g: Graphics, game: GameState, zoom: number): void {
    const p = game.player;
    const x = p.position.x;
    const y = p.position.y;
    const r = Math.max(p.radius, 5 / zoom);
    const strokeW = Math.max(1.2 / zoom, 1.0);

    // Subtle relative-velocity vector toward nearby station for docking feedback.
    const dock = game.dockingStatus;
    if (dock && !p.dockedStationId) {
      const rvx = p.velocity.x - dock.station.velocity.x;
      const rvy = p.velocity.y - dock.station.velocity.y;
      const scale = 0.55;
      if (rvx * rvx + rvy * rvy > 16) {
        g.moveTo(x, y)
          .lineTo(x + rvx * scale, y + rvy * scale)
          .stroke({
            width: Math.max(1 / zoom, 1.2),
            color: dock.speedOk ? 0x52b788 : 0xffbe55,
            alpha: 0.72,
          });
      }
    }

    // Beacon ring when zoomed out so player is never lost in the galaxy.
    if (zoom < 0.22) {
      const beaconR = 12 / zoom;
      g.circle(x, y, beaconR).stroke({ width: 1.8 / zoom, color: 0x56cfe1, alpha: 0.8 });
    }

    // Ship-local transform for hull & directional thruster jets.
    const c = Math.cos(p.angle);
    const s = Math.sin(p.angle);
    const toWorld = (lx: number, ly: number): [number, number] => [
      x + (lx * c - ly * s) * r,
      y + (lx * s + ly * c) * r,
    ];

    // Hull-mounted directional thruster plumes driven by ship-relative localThrust.
    if (!p.dockedStationId) {
      const flicker = 0.85 + Math.random() * 0.3;
      const jetColor = p.isBoosting ? 0xffd166 : 0x56cfe1;

      // Main rear engine plume when thrusting forward.
      if (p.localThrust.x > 0.1) {
        const len = (p.isBoosting ? 1.85 : 1.05) * p.localThrust.x * flicker;
        const tL = toWorld(-0.85, -0.34);
        const tR = toWorld(-0.85, 0.34);
        const tip = toWorld(-0.85 - len, 0);
        g.moveTo(tL[0], tL[1])
          .lineTo(tip[0], tip[1])
          .lineTo(tR[0], tR[1])
          .closePath()
          .fill({ color: jetColor, alpha: 0.92 });
      }

      // Dual forward retro-thruster jets when thrusting backward.
      if (p.localThrust.x < -0.1) {
        const len = (p.isBoosting ? 1.15 : 0.72) * -p.localThrust.x * flicker;
        for (const side of [-1, 1]) {
          const baseA = toWorld(0.55, side * 0.34);
          const baseB = toWorld(0.55, side * 0.52);
          const tip = toWorld(0.55 + len, side * 0.43);
          g.moveTo(baseA[0], baseA[1])
            .lineTo(tip[0], tip[1])
            .lineTo(baseB[0], baseB[1])
            .closePath()
            .fill({ color: jetColor, alpha: 0.88 });
        }
      }

      // Lateral RCS thruster jet from the opposite flank when strafing.
      if (Math.abs(p.localThrust.y) > 0.1) {
        const exhaustSide = p.localThrust.y > 0 ? -1 : 1; // fire port to go starboard, vice versa
        const len = (p.isBoosting ? 1.15 : 0.72) * Math.abs(p.localThrust.y) * flicker;
        const baseA = toWorld(-0.4, exhaustSide * 0.68);
        const baseB = toWorld(-0.1, exhaustSide * 0.68);
        const tip = toWorld(-0.25, exhaustSide * (0.68 + len));
        g.moveTo(baseA[0], baseA[1])
          .lineTo(tip[0], tip[1])
          .lineTo(baseB[0], baseB[1])
          .closePath()
          .fill({ color: jetColor, alpha: 0.88 });
      }
    }

    // Relative brake retro-glow.
    if (p.isBraking && !p.dockedStationId) {
      g.circle(x, y, r * 1.65).stroke({ width: strokeW, color: 0x80ff72, alpha: 0.55 });
    }

    // Invincible shield flash on impact.
    if (p.shieldFlashTimer > 0) {
      const alpha = clamp(p.shieldFlashTimer / 0.25, 0, 1) * 0.85;
      g.circle(x, y, r * 1.95)
        .fill({ color: 0x64dfdf, alpha: alpha * 0.22 })
        .stroke({ width: strokeW * 1.4, color: 0xffffff, alpha });
    }

    // Sleek player vector fighter hull.
    const nose = toWorld(1.5, 0);
    const rWing = toWorld(-1.0, 1.05);
    const rInner = toWorld(-0.45, 0.32);
    const tail = toWorld(-0.9, 0);
    const lInner = toWorld(-0.45, -0.32);
    const lWing = toWorld(-1.0, -1.05);

    g.moveTo(nose[0], nose[1])
      .lineTo(rWing[0], rWing[1])
      .lineTo(rInner[0], rInner[1])
      .lineTo(tail[0], tail[1])
      .lineTo(lInner[0], lInner[1])
      .lineTo(lWing[0], lWing[1])
      .closePath()
      .fill({ color: 0xe6f7ff })
      .stroke({ width: strokeW, color: 0x56cfe1, alpha: 0.95 });

    const cockpit = toWorld(0.35, 0);
    g.circle(cockpit[0], cockpit[1], r * 0.32).fill({ color: 0x56cfe1, alpha: 0.95 });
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
        if (t < 0.45) {
          const coreAlpha = (1 - t / 0.45) * 0.92;
          g.circle(ev.x, ev.y, currR * 0.42).fill({ color: ev.color, alpha: coreAlpha });
        }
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
      } else if (ev.kind === 'spawn' || ev.kind === 'dock') {
        g.circle(ev.x, ev.y, currR).stroke({
          width: Math.max(minStroke * 1.6, 3 / zoom),
          color: ev.secondaryColor ?? ev.color,
          alpha: alpha * 0.75,
        });
        g.circle(ev.x, ev.y, currR * 0.35).fill({
          color: ev.color,
          alpha: alpha * 0.18,
        });
      } else if (ev.kind === 'accretion') {
        const shrinkR = ev.maxRadius * (1 - easeOut * 0.7);
        g.circle(ev.x, ev.y, Math.max(shrinkR, 4)).stroke({
          width: Math.max(minStroke * 1.8, 3 / zoom),
          color: ev.secondaryColor ?? ev.color,
          alpha: alpha * 0.8,
        });
      } else if (ev.kind === 'pickup' || ev.kind === 'shield_hit') {
        g.circle(ev.x, ev.y, currR).stroke({
          width: Math.max(minStroke * 1.2, 2 / zoom),
          color: ev.color,
          alpha: alpha * 0.85,
        });
      } else {
        g.circle(ev.x, ev.y, currR).stroke({
          width: Math.max(minStroke * 1.5, 2.2 / zoom),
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

  private drawEdgeChevron(
    g: Graphics,
    wx: number,
    wy: number,
    camera: CameraController,
    screenW: number,
    screenH: number,
    color: number,
    size: number,
  ): void {
    const sp = camera.worldToScreen(wx, wy, screenW, screenH);
    const pad = 26;
    if (sp.x >= pad && sp.x <= screenW - pad && sp.y >= pad && sp.y <= screenH - pad) {
      return;
    }

    const cx = screenW * 0.5;
    const cy = screenH * 0.5;
    const dx = sp.x - cx;
    const dy = sp.y - cy;
    const angle = Math.atan2(dy, dx);

    const maxX = cx - pad;
    const maxY = cy - pad;
    const scaleX = Math.abs(dx) > 1e-4 ? maxX / Math.abs(dx) : Infinity;
    const scaleY = Math.abs(dy) > 1e-4 ? maxY / Math.abs(dy) : Infinity;
    const s = Math.min(scaleX, scaleY);

    const ex = cx + dx * s;
    const ey = cy + dy * s;
    const ca = Math.cos(angle);
    const sa = Math.sin(angle);

    g.moveTo(ex + ca * size, ey + sa * size)
      .lineTo(ex - ca * size * 0.7 - sa * size * 0.7, ey - sa * size * 0.7 + ca * size * 0.7)
      .lineTo(ex - ca * size * 0.3, ey - sa * size * 0.3)
      .lineTo(ex - ca * size * 0.7 + sa * size * 0.7, ey - sa * size * 0.7 - ca * size * 0.7)
      .closePath()
      .fill({ color, alpha: 0.85 })
      .stroke({ width: 1.2, color: 0xffffff, alpha: 0.6 });
  }

  private drawOverlay(
    game: GameState,
    camera: CameraController,
    screenW: number,
    screenH: number,
  ): void {
    const g = this.overlayGraphics;
    g.clear();

    const p = game.player;

    // Edge chevron for player ship if manually panned away.
    this.drawEdgeChevron(g, p.position.x, p.position.y, camera, screenW, screenH, 0x56cfe1, 10);

    // Nearest 2 stations edge chevrons.
    const sortedStations = [...game.stations]
      .map((st) => ({
        st,
        dSq: (st.position.x - p.position.x) ** 2 + (st.position.y - p.position.y) ** 2,
      }))
      .sort((a, b) => a.dSq - b.dSq)
      .slice(0, 2);

    for (let i = 0; i < sortedStations.length; i++) {
      const st = sortedStations[i].st;
      this.drawEdgeChevron(g, st.position.x, st.position.y, camera, screenW, screenH, 0x52b788, 9);
    }

    // Nearest 6 nearby enemies edge chevrons.
    const nearbyEnemies = game.enemies
      .map((e) => ({
        e,
        dSq: (e.position.x - p.position.x) ** 2 + (e.position.y - p.position.y) ** 2,
      }))
      .filter((item) => item.dSq < 1_800 * 1_800)
      .sort((a, b) => a.dSq - b.dSq)
      .slice(0, 6);

    for (let i = 0; i < nearbyEnemies.length; i++) {
      const e = nearbyEnemies[i].e;
      this.drawEdgeChevron(
        g,
        e.position.x,
        e.position.y,
        camera,
        screenW,
        screenH,
        e.role === 'pursuer' || e.alerted ? 0xff595e : 0xffbe55,
        8,
      );
    }

    // Aiming crosshair when flying and pointer is over the canvas.
    if (!game.shopOpen && camera.pointerOverCanvas) {
      const mx = camera.pointerX;
      const my = camera.pointerY;
      const cr = 9;
      g.circle(mx, my, cr).stroke({ width: 1.4, color: 0x56cfe1, alpha: 0.72 });
      g.moveTo(mx - cr - 4, my)
        .lineTo(mx - 4, my)
        .moveTo(mx + 4, my)
        .lineTo(mx + cr + 4, my)
        .moveTo(mx, my - cr - 4)
        .lineTo(mx, my - 4)
        .moveTo(mx, my + 4)
        .lineTo(mx, my + cr + 4)
        .stroke({ width: 1.3, color: 0xe6f7ff, alpha: 0.85 });
      g.circle(mx, my, 1.5).fill({ color: 0xffffff, alpha: 0.9 });
    }
  }
}
