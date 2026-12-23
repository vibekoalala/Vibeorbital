import { Container, Graphics, type Application } from 'pixi.js';
import { ENEMY_BALANCE, SNIPER_CHARGE_DURATION } from '../game/enemies';
import type { Enemy, GameState, PlayerShip, Station } from '../game/types';
import type { CelestialBody } from '../simulation/body';
import type { VisualEffectEvent } from '../simulation/collisions';
import type { RelativeTrajectory, TrajectoryPoint, TrajectoryPrediction } from '../simulation/prediction';
import type { CameraController } from './camera';
import { StarfieldController } from './starfield';

interface ActiveEffect {
  event: VisualEffectEvent;
  age: number;
  sparks: Array<{ angle: number; speed: number; size: number }>;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

const FLOATING_TEXT_POOL_SIZE = 24;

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
  private readonly floatingTextLayer: HTMLDivElement;
  private readonly floatingTextPool: HTMLDivElement[] = [];

  private readonly bodyGraphics = new Map<string, Graphics>();
  private readonly starfield = new StarfieldController();
  private readonly activeEffects: ActiveEffect[] = [];

  private animTime = 0;
  private trailOpacity = 0.75;
  private bhGraphic: Graphics | null = null;
  private bhId: string | null = null;
  private readonly nearestEnemySlots: Array<{ e: Enemy; dSq: number }> = [];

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

    this.floatingTextLayer = document.createElement('div');
    this.floatingTextLayer.className = 'floating-text-layer';
    this.floatingTextLayer.style.position = 'fixed';
    this.floatingTextLayer.style.inset = '0';
    this.floatingTextLayer.style.pointerEvents = 'none';
    this.floatingTextLayer.style.overflow = 'hidden';
    for (let i = 0; i < FLOATING_TEXT_POOL_SIZE; i++) {
      const el = document.createElement('div');
      el.className = 'floating-world-text';
      el.style.position = 'absolute';
      el.style.left = '0';
      el.style.top = '0';
      el.style.pointerEvents = 'none';
      el.style.whiteSpace = 'nowrap';
      el.style.display = 'none';
      this.floatingTextLayer.appendChild(el);
      this.floatingTextPool.push(el);
    }
    document.body.appendChild(this.floatingTextLayer);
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
    this.starfield.reset();
    this.trailGraphics.clear();
    this.predictionGraphics.clear();
    this.entityGraphics.clear();
    this.fxGraphics.clear();
    this.overlayGraphics.clear();
    for (let i = 0; i < this.floatingTextPool.length; i++) {
      this.floatingTextPool[i].style.display = 'none';
    }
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
            : ev.kind === 'singularity'
              ? 12
              : ev.kind === 'merge' || ev.kind === 'emp_nova'
                ? 10
                : ev.kind === 'solar_impact' || ev.kind === 'asteroid_break'
                  ? 8
                  : ev.kind === 'warp_flash' || ev.kind === 'slingshot'
                    ? 6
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
    alpha = 1,
  ): void {
    this.animTime += realDt;
    const screenW = this.app.screen.width;
    const screenH = this.app.screen.height;

    this.drawStarfield(camera, screenW, screenH, realDt);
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

      const bx = lerp(b.prevPosition.x, b.position.x, alpha);
      const by = lerp(b.prevPosition.y, b.position.y, alpha);
      g.position.set(bx, by);

      if (b.type === 'sun' && b.radius < sunMinWorldR) {
        g.scale.set(sunMinWorldR / b.radius);
      } else if (b.type === 'planet' && zoom < 0.12 && b.radius < planetMinWorldR) {
        g.scale.set(planetMinWorldR / b.radius);
      } else if (g.scale.x !== 1) {
        g.scale.set(1);
      }
    }

    this.drawBatchedTrails(bodies, game.player, bounds, zoom, alpha);
    this.drawPrediction(prediction, zoom);
    this.drawGameEntities(game, bodies, bounds, zoom, alpha);
    this.drawEffects(realDt, zoom);
    this.drawOverlay(game, bodies, camera, screenW, screenH);
    this.updateFloatingTexts(game, camera, screenW, screenH);
  }

  private drawStarfield(
    camera: CameraController,
    screenW: number,
    screenH: number,
    realDt: number,
  ): void {
    const state = this.starfield.update(camera.x, camera.y, camera.zoom, realDt);
    const g = this.starfieldGraphics;
    g.clear();

    const particles = this.starfield.particles;
    const speed = Math.hypot(state.screenVelX, state.screenVelY);
    const hasStreak = state.dustAlpha > 0.02 && speed > 45;
    const invSpeed = hasStreak ? 1 / speed : 0;
    const dirX = state.screenVelX * invSpeed;
    const dirY = state.screenVelY * invSpeed;
    const streakBase = hasStreak ? clamp((speed - 45) * 0.022, 0, 26) * state.dustAlpha : 0;

    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      let alpha = p.alpha;
      if (p.layer === 'mid') {
        if (state.midAlpha <= 0.01) continue;
        alpha *= state.midAlpha;
      } else if (p.layer === 'dust') {
        if (state.dustAlpha <= 0.01) continue;
        alpha *= state.dustAlpha;
      }

      const pos = this.starfield.getParticleScreenPos(p, screenW, screenH);
      if (p.layer === 'dust' && streakBase > 1.2) {
        const len = streakBase * (0.55 + p.parallax);
        g.moveTo(pos.x, pos.y)
          .lineTo(pos.x + dirX * len, pos.y + dirY * len)
          .stroke({ width: p.size * 0.9, color: p.color, alpha: alpha * 0.85 });
      } else {
        g.circle(pos.x, pos.y, p.size).fill({ color: p.color, alpha });
      }
    }
  }

  private drawBatchedTrails(
    bodies: CelestialBody[],
    player: PlayerShip,
    bounds: { minX: number; maxX: number; minY: number; maxY: number },
    zoom: number,
    alpha: number,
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
      g.lineTo(
        lerp(player.prevPosition.x, player.position.x, alpha),
        lerp(player.prevPosition.y, player.position.y, alpha),
      );
      g.stroke({ width, color: 0x56cfe1, alpha: 0.42 * this.trailOpacity });
    }
  }

  private drawTrajectoryCurve(
    g: Graphics,
    pts: TrajectoryPoint[],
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
    ticks: Array<{ x: number; y: number }>,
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
    alphaScale = 1,
  ): void {
    const pulse = 1 + Math.sin(this.animTime * 9) * 0.25;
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

  private drawPrediction(prediction: TrajectoryPrediction | null, zoom: number): void {
    const g = this.predictionGraphics;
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
        this.drawCollisionMarker(g, prediction.collision.x, prediction.collision.y, zoom, 1.0);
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
          this.drawCollisionMarker(g, sysRel.collisionPoint.x, sysRel.collisionPoint.y, zoom, 1.0);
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
        this.drawCollisionMarker(g, plRel.collisionPoint.x, plRel.collisionPoint.y, zoom, 1.0);
      }
    }
  }

  private drawGameEntities(
    game: GameState,
    bodies: CelestialBody[],
    bounds: { minX: number; maxX: number; minY: number; maxY: number },
    zoom: number,
    alpha: number,
  ): void {
    const g = this.entityGraphics;
    g.clear();

    const activeDockStation = game.dockingStatus?.station ?? null;
    this.drawSolarStormCoronas(g, game, bodies, bounds, zoom, alpha);
    this.drawStellarScanZone(g, game, bodies, zoom, alpha);
    this.drawWormholes(g, game, bounds, zoom, alpha);
    this.drawStations(g, game, activeDockStation, bounds, zoom, alpha);
    this.drawAsteroids(g, game, bounds, zoom, alpha);
    this.drawPowerUps(g, game, bounds, zoom, alpha);
    this.drawDebris(g, game, bounds, zoom, alpha);
    this.drawProjectiles(g, game, zoom, alpha);
    this.drawEnemies(g, game, bounds, zoom, alpha);
    this.drawPlayer(g, game, zoom, alpha);
  }

  private drawSolarStormCoronas(
    g: Graphics,
    game: GameState,
    bodies: CelestialBody[],
    bounds: { minX: number; maxX: number; minY: number; maxY: number },
    zoom: number,
    alpha: number,
  ): void {
    if (game.solarStormTimer <= 0) return;

    const pulse = 3.2 + 0.3 * Math.sin(this.animTime * 4);
    const width = Math.max(1.6 / zoom, 1.5);

    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      if (b.type !== 'sun') continue;
      const coronaR = b.radius * pulse;
      const bx = lerp(b.prevPosition.x, b.position.x, alpha);
      const by = lerp(b.prevPosition.y, b.position.y, alpha);
      if (
        bx < bounds.minX - coronaR ||
        bx > bounds.maxX + coronaR ||
        by < bounds.minY - coronaR ||
        by > bounds.maxY + coronaR
      ) {
        continue;
      }
      g.circle(bx, by, coronaR).stroke({
        width,
        color: 0xffbe55,
        alpha: 0.25,
      });
    }
  }

  private drawStellarScanZone(
    g: Graphics,
    game: GameState,
    bodies: CelestialBody[],
    zoom: number,
    alpha: number,
  ): void {
    const contract = game.activeContract;
    if (!contract || contract.type !== 'stellar_scan' || !contract.targetBodyId) return;

    let targetBody: CelestialBody | null = null;
    for (let i = 0; i < bodies.length; i++) {
      if (bodies[i].id === contract.targetBodyId) {
        targetBody = bodies[i];
        break;
      }
    }
    if (!targetBody) return;

    const bx = lerp(targetBody.prevPosition.x, targetBody.position.x, alpha);
    const by = lerp(targetBody.prevPosition.y, targetBody.position.y, alpha);
    const zoneR = targetBody.radius * 5.8 + 75;
    const pulse = 1 + Math.sin(this.animTime * 4.2) * 0.03;
    const strokeW = Math.max(1.8 / zoom, 1.5);

    g.circle(bx, by, zoneR * pulse).stroke({
      width: strokeW,
      color: 0xffd166,
      alpha: 0.4 + 0.18 * Math.sin(this.animTime * 5.5),
    });

    const ratio =
      contract.scanRequired > 0 ? clamp(contract.scanProgress / contract.scanRequired, 0, 1) : 0;
    if (ratio > 0) {
      const arcR = zoneR * 0.94;
      const startA = -Math.PI * 0.5;
      const endA = startA + Math.PI * 2 * ratio;
      g.moveTo(bx + Math.cos(startA) * arcR, by + Math.sin(startA) * arcR)
        .arc(bx, by, arcR, startA, endA)
        .stroke({ width: strokeW * 1.9, color: 0xffe066, alpha: 0.9 });
    }
  }

  private drawWormholes(
    g: Graphics,
    game: GameState,
    bounds: { minX: number; maxX: number; minY: number; maxY: number },
    zoom: number,
    alpha: number,
  ): void {
    const strokeW = Math.max(1.5 / zoom, 1.2);

    for (let i = 0; i < game.wormholes.length; i++) {
      const wh = game.wormholes[i];
      const x = lerp(wh.prevPosition.x, wh.position.x, alpha);
      const y = lerp(wh.prevPosition.y, wh.position.y, alpha);
      if (
        x < bounds.minX - 180 ||
        x > bounds.maxX + 180 ||
        y < bounds.minY - 180 ||
        y > bounds.maxY + 180
      ) {
        continue;
      }

      const r = Math.max(wh.radius, 8 / zoom);

      g.circle(x, y, r * 1.48).fill({ color: wh.color, alpha: 0.13 });

      for (let k = 0; k < 3; k++) {
        const a0 = wh.phase + (k * Math.PI * 2) / 3;
        const a1 = a0 + Math.PI * 0.44;
        const or = r * 1.22;
        g.moveTo(x + Math.cos(a0) * or, y + Math.sin(a0) * or)
          .arc(x, y, or, a0, a1)
          .stroke({ width: strokeW * 1.4, color: wh.color, alpha: 0.88 });
      }

      for (let k = 0; k < 3; k++) {
        const a0 = -wh.phase * 1.55 + (k * Math.PI * 2) / 3;
        const a1 = a0 + Math.PI * 0.36;
        const ir = r * 0.84;
        g.moveTo(x + Math.cos(a0) * ir, y + Math.sin(a0) * ir)
          .arc(x, y, ir, a0, a1)
          .stroke({ width: strokeW * 1.1, color: 0xe0aaff, alpha: 0.8 });
      }

      const spokeCount = 4;
      for (let k = 0; k < spokeCount; k++) {
        const baseA = wh.phase * 0.9 + (k * Math.PI * 2) / spokeCount;
        const r0 = r * 0.32;
        const r1 = r * 0.72;
        const r2 = r * 1.12;
        g.moveTo(x + Math.cos(baseA) * r0, y + Math.sin(baseA) * r0)
          .lineTo(x + Math.cos(baseA + 0.45) * r1, y + Math.sin(baseA + 0.45) * r1)
          .lineTo(x + Math.cos(baseA + 0.95) * r2, y + Math.sin(baseA + 0.95) * r2);
      }
      g.stroke({ width: strokeW * 0.85, color: wh.color, alpha: 0.55 });

      g.circle(x, y, r * 0.52)
        .fill({ color: 0x05020d, alpha: 0.96 })
        .stroke({ width: strokeW * 0.9, color: 0xffffff, alpha: 0.52 });
    }
  }

  private drawStations(
    g: Graphics,
    game: GameState,
    activeDockStation: Station | null,
    bounds: { minX: number; maxX: number; minY: number; maxY: number },
    zoom: number,
    alpha: number,
  ): void {
    const strokeMin = 1.4 / zoom;
    const dockStatus = game.dockingStatus;

    for (let i = 0; i < game.stations.length; i++) {
      const st = game.stations[i];
      const x = lerp(st.prevPosition.x, st.position.x, alpha);
      const y = lerp(st.prevPosition.y, st.position.y, alpha);
      if (
        x < bounds.minX - 200 ||
        x > bounds.maxX + 200 ||
        y < bounds.minY - 200 ||
        y > bounds.maxY + 200
      ) {
        continue;
      }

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

  private drawAsteroids(
    g: Graphics,
    game: GameState,
    bounds: { minX: number; maxX: number; minY: number; maxY: number },
    zoom: number,
    alpha: number,
  ): void {
    const strokeW = Math.max(1.1 / zoom, 0.9);

    for (let i = 0; i < game.asteroids.length; i++) {
      const a = game.asteroids[i];
      const x = lerp(a.prevPosition.x, a.position.x, alpha);
      const y = lerp(a.prevPosition.y, a.position.y, alpha);
      if (
        x < bounds.minX - 100 ||
        x > bounds.maxX + 100 ||
        y < bounds.minY - 100 ||
        y > bounds.maxY + 100
      ) {
        continue;
      }

      const r = Math.max(a.radius, 3.5 / zoom);
      const verts = a.vertices;
      const n = verts.length;

      if (n >= 3) {
        for (let k = 0; k < n; k++) {
          const ang = a.rotation + (k * Math.PI * 2) / n;
          const vr = r * verts[k];
          const px = x + Math.cos(ang) * vr;
          const py = y + Math.sin(ang) * vr;
          if (k === 0) g.moveTo(px, py);
          else g.lineTo(px, py);
        }
        g.closePath()
          .fill({ color: a.color, alpha: 0.95 })
          .stroke({
            width: strokeW,
            color: a.rich ? 0x64dfdf : 0xa0aab8,
            alpha: a.rich ? 0.85 : 0.55,
          });
      } else {
        g.circle(x, y, r)
          .fill({ color: a.color, alpha: 0.95 })
          .stroke({ width: strokeW, color: a.rich ? 0x64dfdf : 0xa0aab8, alpha: 0.65 });
      }

      if (a.rich && n >= 4) {
        const half = Math.floor(n / 2);
        const a0 = a.rotation;
        const a1 = a.rotation + (half * Math.PI * 2) / n;
        const a2 = a.rotation + (Math.floor(n / 4) * Math.PI * 2) / n;
        const a3 = a.rotation + (Math.floor((n * 3) / 4) * Math.PI * 2) / n;

        g.moveTo(x + Math.cos(a0) * r * 0.65, y + Math.sin(a0) * r * 0.65)
          .lineTo(x + Math.cos(a1) * r * 0.62, y + Math.sin(a1) * r * 0.62)
          .stroke({ width: strokeW * 1.1, color: 0x64dfdf, alpha: 0.88 });

        g.moveTo(x + Math.cos(a2) * r * 0.55, y + Math.sin(a2) * r * 0.55)
          .lineTo(x + Math.cos(a3) * r * 0.55, y + Math.sin(a3) * r * 0.55)
          .stroke({ width: strokeW * 0.95, color: 0xffd166, alpha: 0.85 });

        g.circle(x, y, r * 0.18).fill({ color: 0x80ffdb, alpha: 0.85 });
      }

      if (a.hp < a.maxHp && zoom > 0.14) {
        const bw = Math.max(a.radius * 2.0, 14 / zoom);
        const bh = Math.max(2.2, 2.5 / zoom);
        const bx = x - bw * 0.5;
        const by = y - r - 6 / zoom - bh;
        const ratio = clamp(a.hp / a.maxHp, 0, 1);

        g.rect(bx, by, bw, bh).fill({ color: 0x090d1a, alpha: 0.8 });
        g.rect(bx, by, bw * ratio, bh).fill({
          color: ratio > 0.5 ? 0x80ff72 : ratio > 0.25 ? 0xffbe55 : 0xff4d4d,
          alpha: 0.95,
        });
      }
    }
  }

  private drawPowerUps(
    g: Graphics,
    game: GameState,
    bounds: { minX: number; maxX: number; minY: number; maxY: number },
    zoom: number,
    interpAlpha: number,
  ): void {
    const strokeW = Math.max(1.1 / zoom, 0.9);

    for (let i = 0; i < game.powerups.length; i++) {
      const pu = game.powerups[i];
      const x = lerp(pu.prevPosition.x, pu.position.x, interpAlpha);
      const y = lerp(pu.prevPosition.y, pu.position.y, interpAlpha);
      if (
        x < bounds.minX - 60 ||
        x > bounds.maxX + 60 ||
        y < bounds.minY - 60 ||
        y > bounds.maxY + 60
      ) {
        continue;
      }

      const color =
        pu.kind === 'repair'
          ? 0x80ed99
          : pu.kind === 'overdrive'
            ? 0xffd166
            : pu.kind === 'shield_boost'
              ? 0x64dfdf
              : 0xc77dff;

      const r = Math.max(pu.radius, 4.5 / zoom);
      const pulse = 1 + Math.sin(this.animTime * 5.5 + pu.phase) * 0.16;
      const alpha = pu.age > pu.maxAge - 4 ? clamp((pu.maxAge - pu.age) / 4, 0.25, 1) : 1;

      g.circle(x, y, r * 1.55 * pulse).fill({ color, alpha: 0.16 * alpha });
      g.circle(x, y, r * 1.32 * pulse).stroke({
        width: strokeW * 0.9,
        color,
        alpha: 0.68 * alpha,
      });

      const dr = r * (0.95 + 0.1 * Math.sin(this.animTime * 7 + pu.phase));
      g.moveTo(x, y - dr)
        .lineTo(x + dr * 0.8, y)
        .lineTo(x, y + dr)
        .lineTo(x - dr * 0.8, y)
        .closePath()
        .fill({ color, alpha: 0.92 * alpha })
        .stroke({ width: strokeW * 0.75, color: 0xffffff, alpha: 0.85 * alpha });
    }
  }

  private drawDebris(
    g: Graphics,
    game: GameState,
    bounds: { minX: number; maxX: number; minY: number; maxY: number },
    zoom: number,
    alpha: number,
  ): void {
    const player = game.player;
    const px = lerp(player.prevPosition.x, player.position.x, alpha);
    const py = lerp(player.prevPosition.y, player.position.y, alpha);
    const strokeW = Math.max(1 / zoom, 0.8);

    for (let i = 0; i < game.debris.length; i++) {
      const d = game.debris[i];
      const x = lerp(d.prevPosition.x, d.position.x, alpha);
      const y = lerp(d.prevPosition.y, d.position.y, alpha);
      if (
        x < bounds.minX - 40 ||
        x > bounds.maxX + 40 ||
        y < bounds.minY - 40 ||
        y > bounds.maxY + 40
      ) {
        continue;
      }

      if (d.magnetized) {
        g.moveTo(x, y)
          .lineTo(px, py)
          .stroke({ width: strokeW * 0.75, color: 0xffd166, alpha: 0.25 });
      }

      const r = Math.max(d.radius, 2.2 / zoom);
      const ca = Math.cos(d.rotation);
      const sa = Math.sin(d.rotation);
      const fadeAlpha = d.age > d.maxAge - 5 ? clamp((d.maxAge - d.age) / 5, 0.2, 1) : 1;

      g.moveTo(x + ca * r, y + sa * r)
        .lineTo(x - sa * r * 0.75, y + ca * r * 0.75)
        .lineTo(x - ca * r, y - sa * r)
        .lineTo(x + sa * r * 0.75, y - ca * r * 0.75)
        .closePath()
        .fill({ color: d.color, alpha: 0.9 * fadeAlpha })
        .stroke({ width: strokeW * 0.6, color: 0xffffff, alpha: 0.55 * fadeAlpha });
    }
  }

  private drawProjectiles(g: Graphics, game: GameState, zoom: number, interpAlpha: number): void {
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

      const px = lerp(p.prevPosition.x, p.position.x, interpAlpha);
      const py = lerp(p.prevPosition.y, p.position.y, interpAlpha);
      const drawR = Math.max(p.radius, 1.8 / zoom);
      if (p.vortexPullRadius > 0) {
        g.circle(px, py, p.vortexPullRadius)
          .fill({ color: 0x7b2cbf, alpha: 0.06 })
          .stroke({ width: Math.max(minStroke, 1.3), color: 0x9d4edd, alpha: 0.36 });

        const swirlSpin = this.animTime * 5.4 + p.age * 3.2;
        const swirlR = Math.max(drawR * 2.8, p.vortexPullRadius * 0.34);
        for (let k = 0; k < 3; k++) {
          const a0 = swirlSpin + (k * Math.PI * 2) / 3;
          const a1 = a0 + Math.PI * 0.45;
          g.moveTo(
            px + Math.cos(a0) * swirlR,
            py + Math.sin(a0) * swirlR,
          )
            .arc(px, py, swirlR, a0, a1)
            .stroke({ width: Math.max(minStroke * 1.15, 1.5), color: 0xc77dff, alpha: 0.75 });
        }

        g.circle(px, py, drawR * 2.1).fill({ color: 0x9d4edd, alpha: 0.35 });
        g.circle(px, py, drawR * 1.35)
          .fill({ color: 0x10002b, alpha: 0.96 })
          .stroke({ width: Math.max(minStroke, 1.2), color: 0xe0aaff, alpha: 0.92 });
      } else {
        g.circle(px, py, drawR * 1.9).fill({ color: p.color, alpha: 0.28 });
        g.circle(px, py, drawR).fill({ color: 0xffffff, alpha: 0.95 });
      }
    }
  }

  private drawEnemies(
    g: Graphics,
    game: GameState,
    bounds: { minX: number; maxX: number; minY: number; maxY: number },
    zoom: number,
    alpha: number,
  ): void {
    const strokeW = Math.max(1.2 / zoom, 1.0);
    const det = ENEMY_BALANCE.detection;

    for (let i = 0; i < game.enemies.length; i++) {
      const e = game.enemies[i];
      const x = lerp(e.prevPosition.x, e.position.x, alpha);
      const y = lerp(e.prevPosition.y, e.position.y, alpha);
      const cullMargin = Math.max(
        e.type === 'boss' ? 220 : e.type === 'sniper' ? 160 : 90,
        e.radius * 5.5,
      );
      if (
        x < bounds.minX - cullMargin ||
        x > bounds.maxX + cullMargin ||
        y < bounds.minY - cullMargin ||
        y > bounds.maxY + cullMargin
      ) {
        continue;
      }

      const r = Math.max(e.radius, 4.0 / zoom);
      const clarity = clamp(e.sensorClarity, 0, 1);
      const blur = 1 - clarity;

      // Progressive neutral radar blur: overlapping blobs from a tight flotilla
      // naturally merge into a single large amorphous signature before resolving.
      if (blur > 0.02) {
        const pulse = 1 + 0.05 * Math.sin(this.animTime * 4.2 + i * 1.7);
        const blobR = r * (1.25 + 3.4 * blur) * pulse;
        const sigColor = det.neutralSignatureColor;
        g.circle(x, y, blobR).fill({ color: sigColor, alpha: 0.05 * blur });
        g.circle(x, y, blobR * 0.78).fill({ color: sigColor, alpha: 0.08 * blur });
        g.circle(x, y, blobR * 0.56).fill({ color: sigColor, alpha: 0.12 * blur });
        g.circle(x, y, blobR * 0.36).fill({ color: sigColor, alpha: 0.17 * blur });
        g.circle(x, y, blobR * 0.19).fill({ color: sigColor, alpha: 0.24 * blur });
      }

      const hullAlpha = clamp(
        (clarity - det.hullRevealThreshold) / (1 - det.hullRevealThreshold),
        0,
        1,
      );
      if (hullAlpha <= 0.01) {
        continue;
      }

      const detailAlpha = clamp(
        (clarity - det.detailRevealThreshold) / (1 - det.detailRevealThreshold),
        0,
        1,
      );

      const c = Math.cos(e.angle);
      const s = Math.sin(e.angle);
      const fill = e.hitFlashTimer > 0 ? 0xffffff : e.color;

      const toWorld = (lx: number, ly: number): [number, number] => [
        x + (lx * c - ly * s) * r,
        y + (lx * s + ly * c) * r,
      ];

      if (e.type === 'sniper' && e.sniperChargeTimer > 0 && detailAlpha > 0.01) {
        const nose = toWorld(1.55, 0);
        const chargeProgress = clamp(1 - e.sniperChargeTimer / SNIPER_CHARGE_DURATION, 0, 1);
        const flicker = 0.7 + 0.3 * Math.sin(this.animTime * 28);
        const sightAlpha = (0.18 + 0.75 * chargeProgress) * flicker * detailAlpha;
        const endX = nose[0] + Math.cos(e.sniperAimAngle) * 680;
        const endY = nose[1] + Math.sin(e.sniperAimAngle) * 680;
        g.moveTo(nose[0], nose[1]).lineTo(endX, endY).stroke({
          width: Math.max(1 / zoom, 1.1 + chargeProgress * 1.6),
          color: 0xff2a85,
          alpha: sightAlpha,
        });
      }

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
          .fill({ color: fill, alpha: hullAlpha })
          .stroke({ width: strokeW * 0.7, color: 0xffffff, alpha: 0.45 * hullAlpha });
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
          .fill({ color: fill, alpha: hullAlpha })
          .stroke({ width: strokeW * 0.8, color: 0xffe5b4, alpha: 0.65 * hullAlpha });
      } else if (e.type === 'sniper') {
        // Magenta needle-wing interceptor
        const pts: Array<[number, number]> = [
          toWorld(1.65, 0),
          toWorld(0.35, 0.34),
          toWorld(-0.95, 1.05),
          toWorld(-0.62, 0.28),
          toWorld(-1.1, 0),
          toWorld(-0.62, -0.28),
          toWorld(-0.95, -1.05),
          toWorld(0.35, -0.34),
        ];
        g.moveTo(pts[0][0], pts[0][1]);
        for (let k = 1; k < pts.length; k++) g.lineTo(pts[k][0], pts[k][1]);
        g.closePath()
          .fill({ color: fill, alpha: hullAlpha })
          .stroke({ width: strokeW * 0.9, color: 0xff85c0, alpha: 0.85 * hullAlpha });
        const core = toWorld(0.15, 0);
        g.circle(core[0], core[1], r * 0.24).fill({ color: 0xff2a85, alpha: 0.95 * hullAlpha });
      } else if (e.type === 'gunship') {
        const sides = 6;
        for (let k = 0; k < sides; k++) {
          const a = (k * Math.PI * 2) / sides;
          const pt = toWorld(Math.cos(a) * 1.08, Math.sin(a) * 0.92);
          if (k === 0) g.moveTo(pt[0], pt[1]);
          else g.lineTo(pt[0], pt[1]);
        }
        g.closePath()
          .fill({ color: fill, alpha: hullAlpha })
          .stroke({ width: strokeW, color: 0x1a1a2e, alpha: 0.85 * hullAlpha });
        const core = toWorld(0.35, 0);
        g.circle(core[0], core[1], r * 0.35).fill({ color: 0xff4d6d, alpha: 0.9 * hullAlpha });
      } else if (e.type === 'boss') {
        // Large multi-wing capital dreadnought with glowing violet/gold reactor cores and outer crest
        const crestPts: Array<[number, number]> = [
          toWorld(1.45, 0.24),
          toWorld(0.95, 0.72),
          toWorld(0.25, 1.32),
          toWorld(-0.65, 1.25),
          toWorld(-1.2, 0.78),
          toWorld(-0.95, 0.35),
          toWorld(-1.25, 0),
          toWorld(-0.95, -0.35),
          toWorld(-1.2, -0.78),
          toWorld(-0.65, -1.25),
          toWorld(0.25, -1.32),
          toWorld(0.95, -0.72),
          toWorld(1.45, -0.24),
        ];
        g.moveTo(crestPts[0][0], crestPts[0][1]);
        for (let k = 1; k < crestPts.length; k++) g.lineTo(crestPts[k][0], crestPts[k][1]);
        g.closePath()
          .fill({ color: fill, alpha: hullAlpha })
          .stroke({ width: strokeW * 1.5, color: 0xffd166, alpha: 0.9 * hullAlpha });

        const coreMain = toWorld(0.2, 0);
        const coreWingL = toWorld(-0.32, -0.72);
        const coreWingR = toWorld(-0.32, 0.72);
        g.circle(coreMain[0], coreMain[1], r * 0.34)
          .fill({ color: 0x9d4edd, alpha: 0.95 * hullAlpha })
          .stroke({ width: strokeW, color: 0xffd166, alpha: 0.9 * hullAlpha });
        g.circle(coreWingL[0], coreWingL[1], r * 0.2).fill({
          color: 0xffd166,
          alpha: 0.92 * hullAlpha,
        });
        g.circle(coreWingR[0], coreWingR[1], r * 0.2).fill({
          color: 0xffd166,
          alpha: 0.92 * hullAlpha,
        });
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
          .fill({ color: fill, alpha: hullAlpha })
          .stroke({ width: strokeW * 1.2, color: 0xffd166, alpha: 0.78 * hullAlpha });
        const bridge = toWorld(0.2, 0);
        g.circle(bridge[0], bridge[1], r * 0.32).fill({ color: 0x240014, alpha: 0.9 * hullAlpha });
      }

      if (detailAlpha <= 0.01) {
        continue;
      }

      if (e.eliteAffix === 'berserk') {
        const pulse = 1.48 + Math.sin(this.animTime * 10 + i) * 0.12;
        const ringR = r * pulse;
        g.circle(x, y, ringR).stroke({
          width: strokeW * 1.35,
          color: 0xff2a54,
          alpha: 0.85 * detailAlpha,
        });
        const rot = this.animTime * 2.2 + i;
        for (let k = 0; k < 4; k++) {
          const a = rot + (k * Math.PI * 2) / 4;
          g.moveTo(x + Math.cos(a) * ringR * 0.95, y + Math.sin(a) * ringR * 0.95)
            .lineTo(x + Math.cos(a) * ringR * 1.28, y + Math.sin(a) * ringR * 1.28);
        }
        g.stroke({ width: strokeW * 1.2, color: 0xff2a54, alpha: 0.9 * detailAlpha });
      } else if (e.eliteAffix === 'shielded') {
        const pulse = 1.42 + Math.sin(this.animTime * 5 + i) * 0.05;
        g.circle(x, y, r * pulse).stroke({
          width: strokeW * 1.25,
          color: 0xffd166,
          alpha: 0.85 * detailAlpha,
        });
        g.circle(x, y, r * (pulse + 0.18)).stroke({
          width: strokeW * 0.95,
          color: 0x56cfe1,
          alpha: 0.72 * detailAlpha,
        });
      } else if (e.eliteAffix === 'splitter') {
        const pulse = 1.44 + Math.sin(this.animTime * 7 + i) * 0.07;
        g.circle(x, y, r * pulse).stroke({
          width: strokeW * 1.25,
          color: 0x80ff72,
          alpha: 0.85 * detailAlpha,
        });
      }

      if (e.slowTimer > 0) {
        const frostPulse = 1.24 + Math.sin(this.animTime * 6 + i) * 0.04;
        g.circle(x, y, r * frostPulse).stroke({
          width: strokeW * 1.15,
          color: 0x90e0ef,
          alpha: 0.82 * detailAlpha,
        });
      }

      if (e.stunTimer > 0) {
        const stunPulse = 1.32 + Math.sin(this.animTime * 22 + i) * 0.08;
        g.circle(x, y, r * stunPulse).stroke({
          width: strokeW * 1.25,
          color: 0x00f5d4,
          alpha: 0.85 * detailAlpha,
        });
      }

      // Crisp HP bar when damaged.
      if (e.hp < e.maxHp && zoom > 0.14) {
        const bw = Math.max(e.radius * 2.1, 16 / zoom);
        const bh = Math.max(2.4, 2.8 / zoom);
        const bx = x - bw * 0.5;
        const by = y - r - 6 / zoom - bh;
        const ratio = clamp(e.hp / e.maxHp, 0, 1);

        g.rect(bx, by, bw, bh).fill({ color: 0x090d1a, alpha: 0.8 * detailAlpha });
        g.rect(bx, by, bw * ratio, bh).fill({
          color: ratio > 0.5 ? 0x80ff72 : ratio > 0.25 ? 0xffbe55 : 0xff4d4d,
          alpha: 0.95 * detailAlpha,
        });
      }
    }
  }

  private drawPlayer(g: Graphics, game: GameState, zoom: number, alpha: number): void {
    const p = game.player;
    if (p.gameOver) return;

    const x = lerp(p.prevPosition.x, p.position.x, alpha);
    const y = lerp(p.prevPosition.y, p.position.y, alpha);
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
      const flicker =
        0.96 + 0.1 * Math.sin(this.animTime * 47) + 0.06 * Math.sin(this.animTime * 83);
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

    // Golden overdrive aura ring.
    if (p.overdriveTimer > 0) {
      const pulse = 1 + Math.sin(this.animTime * 11) * 0.08;
      g.circle(x, y, r * 1.85 * pulse)
        .fill({ color: 0xffd166, alpha: 0.12 })
        .stroke({ width: strokeW * 1.2, color: 0xffd166, alpha: 0.8 });
    }

    // Cyan-green solar scoop aura ring.
    if (p.solarScoopActive) {
      const pulse = 1 + Math.sin(this.animTime * 8) * 0.06;
      g.circle(x, y, r * 2.15 * pulse)
        .fill({ color: 0x00f5d4, alpha: 0.1 })
        .stroke({ width: strokeW * 1.1, color: 0x80ed99, alpha: 0.72 });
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

    const hullColor = p.bonuses.hullColor;
    const accentColor = p.bonuses.accentColor;

    g.moveTo(nose[0], nose[1])
      .lineTo(rWing[0], rWing[1])
      .lineTo(rInner[0], rInner[1])
      .lineTo(tail[0], tail[1])
      .lineTo(lInner[0], lInner[1])
      .lineTo(lWing[0], lWing[1])
      .closePath()
      .fill({ color: hullColor })
      .stroke({ width: strokeW, color: accentColor, alpha: 0.95 });

    const cockpit = toWorld(0.35, 0);
    g.circle(cockpit[0], cockpit[1], r * 0.32).fill({ color: accentColor, alpha: 0.95 });

    // Orbiting defense drones + laser beams.
    const droneOrbitR = 24;
    const droneSize = Math.max(4.5, 3.5 / zoom);
    for (let i = 0; i < p.drones.length; i++) {
      const d = p.drones[i];
      const dx = x + Math.cos(d.angle) * droneOrbitR;
      const dy = y + Math.sin(d.angle) * droneOrbitR;

      if (d.beamTimer > 0 && d.lastShotTarget) {
        const beamAlpha = clamp(d.beamTimer / 0.14, 0.25, 1);
        g.moveTo(dx, dy)
          .lineTo(d.lastShotTarget.x, d.lastShotTarget.y)
          .stroke({ width: Math.max(3 / zoom, 3.2), color: 0x00f5d4, alpha: 0.35 * beamAlpha });
        g.moveTo(dx, dy)
          .lineTo(d.lastShotTarget.x, d.lastShotTarget.y)
          .stroke({ width: Math.max(1.3 / zoom, 1.4), color: 0xe0fbfc, alpha: 0.95 * beamAlpha });
      }

      const aimAngle =
        d.beamTimer > 0 && d.lastShotTarget
          ? Math.atan2(d.lastShotTarget.y - dy, d.lastShotTarget.x - dx)
          : d.angle + Math.PI * 0.5;
      const dc = Math.cos(aimAngle);
      const ds = Math.sin(aimAngle);
      const dNoseX = dx + dc * droneSize * 1.25;
      const dNoseY = dy + ds * droneSize * 1.25;
      const dLeftX = dx + (-dc * 0.75 - ds * 0.75) * droneSize;
      const dLeftY = dy + (-ds * 0.75 + dc * 0.75) * droneSize;
      const dRightX = dx + (-dc * 0.75 + ds * 0.75) * droneSize;
      const dRightY = dy + (-ds * 0.75 - dc * 0.75) * droneSize;

      g.moveTo(dNoseX, dNoseY)
        .lineTo(dLeftX, dLeftY)
        .lineTo(dRightX, dRightY)
        .closePath()
        .fill({ color: 0xe6f7ff })
        .stroke({ width: strokeW * 0.85, color: 0x00f5d4, alpha: 0.95 });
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
      } else if (ev.kind === 'emp_nova') {
        g.circle(ev.x, ev.y, currR).stroke({
          width: Math.max(minStroke * 2.1, 3.2 / zoom),
          color: ev.color || 0x00f5d4,
          alpha: alpha * 0.92,
        });
        g.circle(ev.x, ev.y, currR * 0.68).stroke({
          width: Math.max(minStroke * 1.4, 2 / zoom),
          color: ev.secondaryColor ?? 0x56cfe1,
          alpha: alpha * 0.78,
        });
        if (t < 0.28) {
          g.circle(ev.x, ev.y, currR * 0.25).fill({
            color: 0xe0fbfc,
            alpha: (1 - t / 0.28) * 0.4,
          });
        }
      } else if (ev.kind === 'warp_flash') {
        g.circle(ev.x, ev.y, currR).stroke({
          width: Math.max(minStroke * 1.8, 2.6 / zoom),
          color: ev.color,
          alpha: alpha * 0.92,
        });
        const streakLen = currR * 1.35;
        g.moveTo(ev.x - streakLen, ev.y)
          .lineTo(ev.x + streakLen, ev.y)
          .moveTo(ev.x, ev.y - streakLen * 0.65)
          .lineTo(ev.x, ev.y + streakLen * 0.65)
          .stroke({
            width: Math.max(minStroke * 1.4, 2.2 / zoom),
            color: ev.secondaryColor ?? 0xffffff,
            alpha: alpha * 0.85,
          });
      } else if (ev.kind === 'singularity') {
        if (t < 0.52) {
          const ct = t / 0.52;
          const collapseR = ev.maxRadius * (1 - ct * 0.85);
          g.circle(ev.x, ev.y, Math.max(collapseR, 4))
            .fill({ color: 0x10002b, alpha: 0.45 * (1 - ct * 0.3) })
            .stroke({
              width: Math.max(minStroke * 2, 3 / zoom),
              color: ev.color,
              alpha: 0.88,
            });
        } else {
          const bt = (t - 0.52) / 0.48;
          const burstR = ev.radius + (ev.maxRadius * 1.15 - ev.radius) * (1 - Math.pow(1 - bt, 3));
          const bAlpha = 1 - bt;
          g.circle(ev.x, ev.y, burstR).stroke({
            width: Math.max(minStroke * 2.2, 3.2 / zoom),
            color: ev.secondaryColor ?? 0xe0aaff,
            alpha: bAlpha * 0.95,
          });
          g.circle(ev.x, ev.y, burstR * 0.35).fill({
            color: 0xffffff,
            alpha: bAlpha * 0.55,
          });
        }
      } else if (ev.kind === 'slingshot') {
        g.circle(ev.x, ev.y, currR).stroke({
          width: Math.max(minStroke * 1.8, 2.5 / zoom),
          color: ev.color || 0xffd166,
          alpha: alpha * 0.88,
        });
        const a0 = -Math.PI * 0.65 + t * 2.2;
        const a1 = a0 + Math.PI * 1.15;
        const arcR = currR * 0.78;
        g.moveTo(ev.x + Math.cos(a0) * arcR, ev.y + Math.sin(a0) * arcR)
          .arc(ev.x, ev.y, arcR, a0, a1)
          .stroke({
            width: Math.max(minStroke * 1.4, 2 / zoom),
            color: ev.secondaryColor ?? 0xfff3b0,
            alpha: alpha * 0.8,
          });
      } else if (ev.kind === 'asteroid_break') {
        g.circle(ev.x, ev.y, currR).stroke({
          width: Math.max(minStroke * 1.4, 2 / zoom),
          color: ev.color,
          alpha: alpha * 0.62,
        });
        g.circle(ev.x, ev.y, currR * 0.45).fill({
          color: ev.secondaryColor ?? ev.color,
          alpha: alpha * 0.16,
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
    bodies: CelestialBody[],
    camera: CameraController,
    screenW: number,
    screenH: number,
  ): void {
    const g = this.overlayGraphics;
    g.clear();

    const p = game.player;

    // Edge chevron for player ship if manually panned away.
    this.drawEdgeChevron(g, p.position.x, p.position.y, camera, screenW, screenH, 0x56cfe1, 10);

    // Contract target reticle & edge chevron.
    const contract = game.activeContract;
    if (contract && !contract.completed) {
      let targetPos: { x: number; y: number } | null = null;
      if (contract.targetEnemyId) {
        for (let i = 0; i < game.enemies.length; i++) {
          if (game.enemies[i].id === contract.targetEnemyId) {
            targetPos = game.enemies[i].position;
            break;
          }
        }
      } else if (contract.targetStationId) {
        for (let i = 0; i < game.stations.length; i++) {
          if (game.stations[i].id === contract.targetStationId) {
            targetPos = game.stations[i].position;
            break;
          }
        }
      } else if (contract.targetBodyId) {
        for (let i = 0; i < bodies.length; i++) {
          if (bodies[i].id === contract.targetBodyId) {
            targetPos = bodies[i].position;
            break;
          }
        }
      }

      if (targetPos) {
        this.drawEdgeChevron(g, targetPos.x, targetPos.y, camera, screenW, screenH, 0xffd166, 11);
        const sp = camera.worldToScreen(targetPos.x, targetPos.y, screenW, screenH);
        if (sp.x >= -24 && sp.x <= screenW + 24 && sp.y >= -24 && sp.y <= screenH + 24) {
          const reticleR = 18 + Math.sin(this.animTime * 6) * 2.5;
          g.circle(sp.x, sp.y, reticleR).stroke({ width: 1.8, color: 0xffd166, alpha: 0.88 });
          const tick = 5;
          g.moveTo(sp.x - reticleR - tick, sp.y)
            .lineTo(sp.x - reticleR + 2, sp.y)
            .moveTo(sp.x + reticleR - 2, sp.y)
            .lineTo(sp.x + reticleR + tick, sp.y)
            .moveTo(sp.x, sp.y - reticleR - tick)
            .lineTo(sp.x, sp.y - reticleR + 2)
            .moveTo(sp.x, sp.y + reticleR - 2)
            .lineTo(sp.x, sp.y + reticleR + tick)
            .stroke({ width: 1.6, color: 0xffe066, alpha: 0.92 });
        }
      }
    }

    // Custom waypoint diamond reticle & edge chevron.
    if (game.customWaypoint) {
      const wp = game.customWaypoint;
      this.drawEdgeChevron(g, wp.x, wp.y, camera, screenW, screenH, 0xffffff, 10);
      const sp = camera.worldToScreen(wp.x, wp.y, screenW, screenH);
      if (sp.x >= -20 && sp.x <= screenW + 20 && sp.y >= -20 && sp.y <= screenH + 20) {
        const dr = 11 + Math.sin(this.animTime * 5) * 1.6;
        g.moveTo(sp.x, sp.y - dr)
          .lineTo(sp.x + dr, sp.y)
          .lineTo(sp.x, sp.y + dr)
          .lineTo(sp.x - dr, sp.y)
          .closePath()
          .stroke({ width: 1.6, color: 0xffffff, alpha: 0.9 });
        g.circle(sp.x, sp.y, 2).fill({ color: 0x56cfe1, alpha: 0.95 });
      }
    }

    // Nearest 2 stations edge chevrons (allocation-free O(N) scan).
    let st1: Station | null = null;
    let st1DistSq = Infinity;
    let st2: Station | null = null;
    let st2DistSq = Infinity;
    for (let i = 0; i < game.stations.length; i++) {
      const st = game.stations[i];
      const dx = st.position.x - p.position.x;
      const dy = st.position.y - p.position.y;
      const dSq = dx * dx + dy * dy;
      if (dSq < st1DistSq) {
        st2 = st1;
        st2DistSq = st1DistSq;
        st1 = st;
        st1DistSq = dSq;
      } else if (dSq < st2DistSq) {
        st2 = st;
        st2DistSq = dSq;
      }
    }
    if (st1) {
      this.drawEdgeChevron(g, st1.position.x, st1.position.y, camera, screenW, screenH, 0x52b788, 9);
    }
    if (st2) {
      this.drawEdgeChevron(g, st2.position.x, st2.position.y, camera, screenW, screenH, 0x52b788, 9);
    }

    // Nearest 6 nearby enemies edge chevrons (allocation-free insertion into reusable buffer).
    const maxEnemyDistSq = 1_800 * 1_800;
    const slots = this.nearestEnemySlots;
    slots.length = 0;
    for (let i = 0; i < game.enemies.length; i++) {
      const e = game.enemies[i];
      if (e.sensorClarity < ENEMY_BALANCE.detection.detailRevealThreshold) continue;
      const dx = e.position.x - p.position.x;
      const dy = e.position.y - p.position.y;
      const dSq = dx * dx + dy * dy;
      if (dSq >= maxEnemyDistSq) continue;
      if (slots.length === 6 && dSq >= slots[5].dSq) continue;
      let insertAt = slots.length;
      while (insertAt > 0 && dSq < slots[insertAt - 1].dSq) {
        insertAt--;
      }
      if (slots.length < 6) {
        slots.push({ e, dSq });
      }
      for (let k = slots.length - 1; k > insertAt; k--) {
        slots[k].e = slots[k - 1].e;
        slots[k].dSq = slots[k - 1].dSq;
      }
      slots[insertAt].e = e;
      slots[insertAt].dSq = dSq;
    }
    for (let i = 0; i < slots.length; i++) {
      const e = slots[i].e;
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

  private updateFloatingTexts(
    game: GameState,
    camera: CameraController,
    screenW: number,
    screenH: number,
  ): void {
    const texts = game.floatingTexts;
    const pool = this.floatingTextPool;

    for (let i = 0; i < pool.length; i++) {
      const el = pool[i];
      if (i >= texts.length) {
        if (el.style.display !== 'none') {
          el.style.display = 'none';
        }
        continue;
      }

      const ft = texts[i];
      const sp = camera.worldToScreen(ft.x, ft.y, screenW, screenH);
      if (sp.x < -120 || sp.x > screenW + 120 || sp.y < -80 || sp.y > screenH + 80) {
        if (el.style.display !== 'none') {
          el.style.display = 'none';
        }
        continue;
      }

      const progress = ft.duration > 0 ? clamp(ft.age / ft.duration, 0, 1) : 1;
      const opacity = progress > 0.6 ? clamp((1 - progress) / 0.4, 0, 1) : 1;

      el.textContent = ft.text;
      el.style.color = ft.color;
      el.style.opacity = opacity.toFixed(3);
      el.style.transform = `translate3d(${sp.x.toFixed(1)}px, ${sp.y.toFixed(1)}px, 0) translate(-50%, -50%)`;
      el.style.display = 'block';
    }
  }
}
