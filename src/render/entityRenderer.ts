import type { Graphics } from 'pixi.js';
import { clamp, isInBounds, lerp, type ViewportBounds } from '../core/math';
import { ENEMY_BALANCE, SNIPER_CHARGE_DURATION } from '../game/enemyConfig';
import type { GameState, Station } from '../game/types';
import { forEachTrailPoint, type CelestialBody, type Vec2 } from '../simulation/body';
import {
  applySpaghettificationOffset,
  computeSpaghettification,
  createSpaghettificationState,
  drawBlackHoleVisual,
  type SpaghettificationState,
} from './blackHoleVisual';

const SWARMER_HULL = [1.25, 0, -0.9, 0.85, -0.45, 0, -0.9, -0.85] as const;
const INTERCEPTOR_HULL = [
  1.3, 0, 0.1, 0.95, -1.0, 0.65, -0.55, 0, -1.0, -0.65, 0.1, -0.95,
] as const;
const SNIPER_HULL = [
  1.65, 0, 0.35, 0.34, -0.95, 1.05, -0.62, 0.28, -1.1, 0, -0.62, -0.28, -0.95, -1.05, 0.35, -0.34,
] as const;
const GUNSHIP_HULL: readonly number[] = (() => {
  const coords: number[] = [];
  const sides = 6;
  for (let k = 0; k < sides; k++) {
    const a = (k * Math.PI * 2) / sides;
    coords.push(Math.cos(a) * 1.08, Math.sin(a) * 0.92);
  }
  return coords;
})();
const BOSS_HULL = [
  1.45, 0.24, 0.95, 0.72, 0.25, 1.32, -0.65, 1.25, -1.2, 0.78, -0.95, 0.35, -1.25, 0, -0.95, -0.35,
  -1.2, -0.78, -0.65, -1.25, 0.25, -1.32, 0.95, -0.72, 1.45, -0.24,
] as const;
const DREADNOUGHT_HULL = [
  1.25, 0.32, 1.25, -0.32, 0.4, -0.82, -0.85, -0.92, -1.15, -0.45, -1.15, 0.45, -0.85, 0.92, 0.4,
  0.82,
] as const;
const PLAYER_HULL = [
  1.5, 0, -1.0, 1.05, -0.45, 0.32, -0.9, 0, -0.45, -0.32, -1.0, -1.05,
] as const;

const PROJECTILE_TRAIL_BANDS = 6;
const spagOffsetScratch: Vec2 = { x: 0, y: 0 };

function drawRotatedPoly(
  g: Graphics,
  cx: number,
  cy: number,
  cos: number,
  sin: number,
  scale: number,
  flatCoords: readonly number[],
  spag?: Readonly<SpaghettificationState>,
): void {
  const rc = cos * scale;
  const rs = sin * scale;
  const hasSpag = spag !== undefined && spag.strength > 1e-4;
  for (let i = 0; i < flatCoords.length; i += 2) {
    const lx = flatCoords[i];
    const ly = flatCoords[i + 1];
    let ox = lx * rc - ly * rs;
    let oy = lx * rs + ly * rc;
    if (hasSpag) {
      applySpaghettificationOffset(ox, oy, spag, spagOffsetScratch);
      ox = spagOffsetScratch.x;
      oy = spagOffsetScratch.y;
    }
    const wx = cx + ox;
    const wy = cy + oy;
    if (i === 0) g.moveTo(wx, wy);
    else g.lineTo(wx, wy);
  }
  g.closePath();
}

function drawHealthBar(
  g: Graphics,
  x: number,
  y: number,
  width: number,
  height: number,
  ratio: number,
  alpha = 1,
): void {
  const clamped = clamp(ratio, 0, 1);
  g.rect(x, y, width, height).fill({ color: 0x090d1a, alpha: 0.8 * alpha });
  g.rect(x, y, width * clamped, height).fill({
    color: clamped > 0.5 ? 0x80ff72 : clamped > 0.25 ? 0xffbe55 : 0xff4d4d,
    alpha: 0.95 * alpha,
  });
}

function drawSwirlArcs(
  g: Graphics,
  cx: number,
  cy: number,
  radius: number,
  baseAngle: number,
  arcCount: number,
  arcSpan: number,
  strokeWidth: number,
  color: number,
  alpha: number,
): void {
  const step = (Math.PI * 2) / arcCount;
  for (let k = 0; k < arcCount; k++) {
    const a0 = baseAngle + k * step;
    const a1 = a0 + arcSpan;
    g.moveTo(cx + Math.cos(a0) * radius, cy + Math.sin(a0) * radius)
      .arc(cx, cy, radius, a0, a1)
      .stroke({ width: strokeWidth, color, alpha });
  }
}

/**
 * Renders all dynamic world entities: solar storm coronas, stellar scan zones,
 * wormholes, stations, asteroids, power-ups, debris, projectiles, enemies, and player ship + drones.
 */
export class EntityRenderer {
  // Reusable state for allocation-free projectile trail iteration.
  private trailGraphics: Graphics | null = null;
  private trailColor = 0xffffff;
  private trailBaseWidth = 1;
  private trailSegCount = 0;
  private trailBands = 1;
  private trailCurrentBand = 0;
  private trailNextBoundary = 1;
  private readonly spagScratch: SpaghettificationState = createSpaghettificationState();

  private readonly onProjectileTrailPoint = (x: number, y: number, index: number): void => {
    const g = this.trailGraphics!;
    if (index === 0) {
      g.moveTo(x, y);
      return;
    }
    g.lineTo(x, y);
    if (index === this.trailNextBoundary) {
      const u = (this.trailCurrentBand + 1) / this.trailBands;
      const alpha = 0.85 * u * u * u;
      const width = this.trailBaseWidth * (0.35 + 0.65 * u);
      g.stroke({ width, color: this.trailColor, alpha });
      this.trailCurrentBand++;
      if (this.trailCurrentBand < this.trailBands) {
        this.trailNextBoundary = Math.floor(
          ((this.trailCurrentBand + 1) * this.trailSegCount) / this.trailBands,
        );
        g.moveTo(x, y);
      }
    }
  };

  public render(
    g: Graphics,
    bodies: readonly CelestialBody[],
    gameState: GameState,
    bounds: ViewportBounds,
    zoom: number,
    animTime: number,
    renderAlpha: number,
  ): void {
    g.clear();

    const activeDockStation = gameState.dockingStatus?.station ?? null;
    this.drawSolarStormCoronas(g, gameState, bodies, bounds, zoom, animTime, renderAlpha);
    this.drawStellarScanZone(g, gameState, bodies, zoom, animTime, renderAlpha);
    this.drawWormholes(g, gameState, bounds, zoom, renderAlpha);
    this.drawStations(g, gameState, activeDockStation, bounds, zoom, animTime, renderAlpha);
    this.drawAsteroids(g, bodies, gameState, bounds, zoom, renderAlpha);
    this.drawPowerUps(g, gameState, bounds, zoom, animTime, renderAlpha);
    this.drawDebris(g, gameState, bounds, zoom, renderAlpha);
    this.drawProjectiles(g, gameState, zoom, animTime, renderAlpha);
    this.drawEnemies(g, bodies, gameState, bounds, zoom, animTime, renderAlpha);
    this.drawPlayer(g, bodies, gameState, zoom, animTime, renderAlpha);
  }

  private drawSolarStormCoronas(
    g: Graphics,
    game: GameState,
    bodies: readonly CelestialBody[],
    bounds: ViewportBounds,
    zoom: number,
    animTime: number,
    alpha: number,
  ): void {
    if (game.solarStormTimer <= 0) return;

    const pulse = 3.2 + 0.3 * Math.sin(animTime * 4);
    const width = Math.max(1.6 / zoom, 1.5);

    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      if (b.type !== 'sun') continue;
      const coronaR = b.radius * pulse;
      const bx = lerp(b.prevPosition.x, b.position.x, alpha);
      const by = lerp(b.prevPosition.y, b.position.y, alpha);
      if (!isInBounds(bx, by, coronaR, bounds)) {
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
    bodies: readonly CelestialBody[],
    zoom: number,
    animTime: number,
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
    const pulse = 1 + Math.sin(animTime * 4.2) * 0.03;
    const strokeW = Math.max(1.8 / zoom, 1.5);

    g.circle(bx, by, zoneR * pulse).stroke({
      width: strokeW,
      color: 0xffd166,
      alpha: 0.4 + 0.18 * Math.sin(animTime * 5.5),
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
    bounds: ViewportBounds,
    zoom: number,
    alpha: number,
  ): void {
    const strokeW = Math.max(1.5 / zoom, 1.2);

    for (let i = 0; i < game.wormholes.length; i++) {
      const wh = game.wormholes[i];
      const x = lerp(wh.prevPosition.x, wh.position.x, alpha);
      const y = lerp(wh.prevPosition.y, wh.position.y, alpha);
      if (!isInBounds(x, y, 180, bounds)) {
        continue;
      }

      const r = Math.max(wh.radius, 8 / zoom);

      g.circle(x, y, r * 1.48).fill({ color: wh.color, alpha: 0.13 });

      drawSwirlArcs(g, x, y, r * 1.22, wh.phase, 3, Math.PI * 0.44, strokeW * 1.4, wh.color, 0.88);
      drawSwirlArcs(
        g,
        x,
        y,
        r * 0.84,
        -wh.phase * 1.55,
        3,
        Math.PI * 0.36,
        strokeW * 1.1,
        0xe0aaff,
        0.8,
      );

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
    bounds: ViewportBounds,
    zoom: number,
    animTime: number,
    alpha: number,
  ): void {
    const strokeMin = 1.4 / zoom;
    const dockStatus = game.dockingStatus;

    for (let i = 0; i < game.stations.length; i++) {
      const st = game.stations[i];
      const x = lerp(st.prevPosition.x, st.position.x, alpha);
      const y = lerp(st.prevPosition.y, st.position.y, alpha);
      if (!isInBounds(x, y, 200, bounds)) {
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
        const pulse = 1 + (dockStatus.canDock ? Math.sin(animTime * 6) * 0.04 : 0);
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

      const beaconAlpha = 0.55 + 0.4 * Math.sin(animTime * 4 + i);
      g.circle(x, y, r * 0.34).fill({
        color: isActive && dockStatus?.canDock ? 0x52b788 : 0x64dfdf,
        alpha: beaconAlpha,
      });
    }
  }

  private drawAsteroids(
    g: Graphics,
    bodies: readonly CelestialBody[],
    game: GameState,
    bounds: ViewportBounds,
    zoom: number,
    alpha: number,
  ): void {
    const strokeW = Math.max(1.1 / zoom, 0.9);

    for (let i = 0; i < game.asteroids.length; i++) {
      const a = game.asteroids[i];
      const x = lerp(a.prevPosition.x, a.position.x, alpha);
      const y = lerp(a.prevPosition.y, a.position.y, alpha);
      if (!isInBounds(x, y, 100, bounds)) {
        continue;
      }

      const r = Math.max(a.radius, 3.5 / zoom);
      const spag = computeSpaghettification(
        x,
        y,
        bodies,
        game.projectiles,
        alpha,
        this.spagScratch,
        true,
      );

      if (spag.strength > 0.2) {
        const pullLen = r * (1.2 + spag.strength * 2.5);
        g.moveTo(x, y)
          .lineTo(x + spag.dirX * pullLen, y + spag.dirY * pullLen)
          .stroke({
            width: Math.max(strokeW * 1.1, r * 0.24 * (1 - spag.strength * 0.45)),
            color: a.rich ? 0x72efdd : 0xffc875,
            alpha: 0.42 * spag.strength,
          });
      }

      const verts = a.vertices;
      const n = verts.length;

      if (n >= 3) {
        for (let k = 0; k < n; k++) {
          const ang = a.rotation + (k * Math.PI * 2) / n;
          const vr = r * verts[k];
          applySpaghettificationOffset(
            Math.cos(ang) * vr,
            Math.sin(ang) * vr,
            spag,
            spagOffsetScratch,
          );
          const px = x + spagOffsetScratch.x;
          const py = y + spagOffsetScratch.y;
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

        applySpaghettificationOffset(Math.cos(a0) * r * 0.65, Math.sin(a0) * r * 0.65, spag, spagOffsetScratch);
        const v0x = x + spagOffsetScratch.x;
        const v0y = y + spagOffsetScratch.y;
        applySpaghettificationOffset(Math.cos(a1) * r * 0.62, Math.sin(a1) * r * 0.62, spag, spagOffsetScratch);
        g.moveTo(v0x, v0y)
          .lineTo(x + spagOffsetScratch.x, y + spagOffsetScratch.y)
          .stroke({ width: strokeW * 1.1, color: 0x64dfdf, alpha: 0.88 });

        applySpaghettificationOffset(Math.cos(a2) * r * 0.55, Math.sin(a2) * r * 0.55, spag, spagOffsetScratch);
        const v2x = x + spagOffsetScratch.x;
        const v2y = y + spagOffsetScratch.y;
        applySpaghettificationOffset(Math.cos(a3) * r * 0.55, Math.sin(a3) * r * 0.55, spag, spagOffsetScratch);
        g.moveTo(v2x, v2y)
          .lineTo(x + spagOffsetScratch.x, y + spagOffsetScratch.y)
          .stroke({ width: strokeW * 0.95, color: 0xffd166, alpha: 0.85 });

        g.circle(x, y, r * 0.18 * spag.squeeze).fill({ color: 0x80ffdb, alpha: 0.85 });
      }

      if (a.hp < a.maxHp && zoom > 0.14) {
        const bw = Math.max(a.radius * 2.0, 14 / zoom);
        const bh = Math.max(2.2, 2.5 / zoom);
        const bx = x - bw * 0.5;
        const by = y - r - 6 / zoom - bh;
        drawHealthBar(g, bx, by, bw, bh, a.hp / a.maxHp);
      }
    }
  }

  private drawPowerUps(
    g: Graphics,
    game: GameState,
    bounds: ViewportBounds,
    zoom: number,
    animTime: number,
    interpAlpha: number,
  ): void {
    const strokeW = Math.max(1.1 / zoom, 0.9);

    for (let i = 0; i < game.powerups.length; i++) {
      const pu = game.powerups[i];
      const x = lerp(pu.prevPosition.x, pu.position.x, interpAlpha);
      const y = lerp(pu.prevPosition.y, pu.position.y, interpAlpha);
      if (!isInBounds(x, y, 60, bounds)) {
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
      const pulse = 1 + Math.sin(animTime * 5.5 + pu.phase) * 0.16;
      const alpha = pu.age > pu.maxAge - 4 ? clamp((pu.maxAge - pu.age) / 4, 0.25, 1) : 1;

      g.circle(x, y, r * 1.55 * pulse).fill({ color, alpha: 0.16 * alpha });
      g.circle(x, y, r * 1.32 * pulse).stroke({
        width: strokeW * 0.9,
        color,
        alpha: 0.68 * alpha,
      });

      const dr = r * (0.95 + 0.1 * Math.sin(animTime * 7 + pu.phase));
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
    bounds: ViewportBounds,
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
      if (!isInBounds(x, y, 40, bounds)) {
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

  private drawProjectiles(
    g: Graphics,
    game: GameState,
    zoom: number,
    animTime: number,
    interpAlpha: number,
  ): void {
    const minStroke = 1.2 / zoom;
    this.trailGraphics = g;

    for (let i = 0; i < game.projectiles.length; i++) {
      const p = game.projectiles[i];
      const t = p.trail;
      const count = t.count;

      if (count >= 2) {
        this.trailColor = p.color;
        this.trailBaseWidth = Math.max(minStroke, p.radius * 1.05);
        this.trailSegCount = count - 1;
        this.trailBands = Math.min(PROJECTILE_TRAIL_BANDS, this.trailSegCount);
        this.trailCurrentBand = 0;
        this.trailNextBoundary = Math.floor(this.trailSegCount / this.trailBands);
        forEachTrailPoint(t, this.onProjectileTrailPoint);
      }

      const px = lerp(p.prevPosition.x, p.position.x, interpAlpha);
      const py = lerp(p.prevPosition.y, p.position.y, interpAlpha);
      const drawR = Math.max(p.radius, 1.8 / zoom);
      if (p.vortexPullRadius > 0) {
        g.circle(px, py, p.vortexPullRadius)
          .fill({ color: 0x3a1c71, alpha: 0.06 })
          .stroke({ width: Math.max(minStroke, 1.2), color: 0x9d4edd, alpha: 0.34 });

        const swirlSpin = animTime * 5.2 + p.age * 3.0;
        const swirlR = Math.max(drawR * 3.6, p.vortexPullRadius * 0.48);
        drawSwirlArcs(
          g,
          px,
          py,
          swirlR,
          swirlSpin,
          3,
          Math.PI * 0.42,
          Math.max(minStroke * 1.05, 1.3),
          0xc77dff,
          0.55,
        );

        const coreR = drawR * 1.65;
        const bhSpin = animTime * 1.6 + p.age * 2.2;
        drawBlackHoleVisual(g, px, py, coreR, bhSpin, Math.max(minStroke * 0.8, 0.9));
      } else {
        g.circle(px, py, drawR * 1.9).fill({ color: p.color, alpha: 0.28 });
        g.circle(px, py, drawR).fill({ color: 0xffffff, alpha: 0.95 });
      }
    }

    this.trailGraphics = null;
  }

  private drawEnemies(
    g: Graphics,
    bodies: readonly CelestialBody[],
    game: GameState,
    bounds: ViewportBounds,
    zoom: number,
    animTime: number,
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
      if (!isInBounds(x, y, cullMargin, bounds)) {
        continue;
      }

      const r = Math.max(e.radius, 4.0 / zoom);
      const clarity = clamp(e.sensorClarity, 0, 1);
      const blur = 1 - clarity;

      // Progressive neutral radar blur: overlapping blobs from a tight flotilla
      // naturally merge into a single large amorphous signature before resolving.
      if (blur > 0.02) {
        const pulse = 1 + 0.05 * Math.sin(animTime * 4.2 + i * 1.7);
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
      const rc = c * r;
      const rs = s * r;
      const fill = e.hitFlashTimer > 0 ? 0xffffff : e.color;
      const spag = computeSpaghettification(
        x,
        y,
        bodies,
        game.projectiles,
        alpha,
        this.spagScratch,
        true,
      );

      // Tidal spaghettification filament pulling toward the black hole center.
      if (spag.strength > 0.2) {
        const pullLen = r * (1.2 + spag.strength * 2.6);
        g.moveTo(x, y)
          .lineTo(x + spag.dirX * pullLen, y + spag.dirY * pullLen)
          .stroke({
            width: Math.max(strokeW * 1.1, r * 0.28 * (1 - spag.strength * 0.45)),
            color: 0xffc875,
            alpha: 0.45 * spag.strength * hullAlpha,
          });
      }

      if (e.type === 'sniper' && e.sniperChargeTimer > 0 && detailAlpha > 0.01) {
        const noseX = x + 1.55 * rc;
        const noseY = y + 1.55 * rs;
        const chargeProgress = clamp(1 - e.sniperChargeTimer / SNIPER_CHARGE_DURATION, 0, 1);
        const flicker = 0.7 + 0.3 * Math.sin(animTime * 28);
        const sightAlpha = (0.18 + 0.75 * chargeProgress) * flicker * detailAlpha;
        const endX = noseX + Math.cos(e.sniperAimAngle) * 680;
        const endY = noseY + Math.sin(e.sniperAimAngle) * 680;
        g.moveTo(noseX, noseY).lineTo(endX, endY).stroke({
          width: Math.max(1 / zoom, 1.1 + chargeProgress * 1.6),
          color: 0xff2a85,
          alpha: sightAlpha,
        });
      }

      if (e.type === 'swarmer') {
        drawRotatedPoly(g, x, y, c, s, r, SWARMER_HULL, spag);
        g.fill({ color: fill, alpha: hullAlpha }).stroke({
          width: strokeW * 0.7,
          color: 0xffffff,
          alpha: 0.45 * hullAlpha,
        });
      } else if (e.type === 'interceptor') {
        drawRotatedPoly(g, x, y, c, s, r, INTERCEPTOR_HULL, spag);
        g.fill({ color: fill, alpha: hullAlpha }).stroke({
          width: strokeW * 0.8,
          color: 0xffe5b4,
          alpha: 0.65 * hullAlpha,
        });
      } else if (e.type === 'sniper') {
        drawRotatedPoly(g, x, y, c, s, r, SNIPER_HULL, spag);
        g.fill({ color: fill, alpha: hullAlpha }).stroke({
          width: strokeW * 0.9,
          color: 0xff85c0,
          alpha: 0.85 * hullAlpha,
        });
        applySpaghettificationOffset(0.15 * rc, 0.15 * rs, spag, spagOffsetScratch);
        g.circle(x + spagOffsetScratch.x, y + spagOffsetScratch.y, r * 0.24 * spag.squeeze).fill({
          color: 0xff2a85,
          alpha: 0.95 * hullAlpha,
        });
      } else if (e.type === 'gunship') {
        drawRotatedPoly(g, x, y, c, s, r, GUNSHIP_HULL, spag);
        g.fill({ color: fill, alpha: hullAlpha }).stroke({
          width: strokeW,
          color: 0x1a1a2e,
          alpha: 0.85 * hullAlpha,
        });
        applySpaghettificationOffset(0.35 * rc, 0.35 * rs, spag, spagOffsetScratch);
        g.circle(x + spagOffsetScratch.x, y + spagOffsetScratch.y, r * 0.35 * spag.squeeze).fill({
          color: 0xff4d6d,
          alpha: 0.9 * hullAlpha,
        });
      } else if (e.type === 'boss') {
        drawRotatedPoly(g, x, y, c, s, r, BOSS_HULL, spag);
        g.fill({ color: fill, alpha: hullAlpha }).stroke({
          width: strokeW * 1.5,
          color: 0xffd166,
          alpha: 0.9 * hullAlpha,
        });

        applySpaghettificationOffset(0.2 * rc, 0.2 * rs, spag, spagOffsetScratch);
        g.circle(x + spagOffsetScratch.x, y + spagOffsetScratch.y, r * 0.34 * spag.squeeze)
          .fill({ color: 0x9d4edd, alpha: 0.95 * hullAlpha })
          .stroke({ width: strokeW, color: 0xffd166, alpha: 0.9 * hullAlpha });
        applySpaghettificationOffset(-0.32 * rc - -0.72 * rs, -0.32 * rs + -0.72 * rc, spag, spagOffsetScratch);
        g.circle(x + spagOffsetScratch.x, y + spagOffsetScratch.y, r * 0.2 * spag.squeeze).fill({
          color: 0xffd166,
          alpha: 0.92 * hullAlpha,
        });
        applySpaghettificationOffset(-0.32 * rc - 0.72 * rs, -0.32 * rs + 0.72 * rc, spag, spagOffsetScratch);
        g.circle(x + spagOffsetScratch.x, y + spagOffsetScratch.y, r * 0.2 * spag.squeeze).fill({
          color: 0xffd166,
          alpha: 0.92 * hullAlpha,
        });
      } else {
        drawRotatedPoly(g, x, y, c, s, r, DREADNOUGHT_HULL, spag);
        g.fill({ color: fill, alpha: hullAlpha }).stroke({
          width: strokeW * 1.2,
          color: 0xffd166,
          alpha: 0.78 * hullAlpha,
        });
        applySpaghettificationOffset(0.2 * rc, 0.2 * rs, spag, spagOffsetScratch);
        g.circle(x + spagOffsetScratch.x, y + spagOffsetScratch.y, r * 0.32 * spag.squeeze).fill({
          color: 0x240014,
          alpha: 0.9 * hullAlpha,
        });
      }

      if (detailAlpha <= 0.01) {
        continue;
      }

      if (e.eliteAffix === 'berserk') {
        const pulse = 1.48 + Math.sin(animTime * 10 + i) * 0.12;
        const ringR = r * pulse;
        g.circle(x, y, ringR).stroke({
          width: strokeW * 1.35,
          color: 0xff2a54,
          alpha: 0.85 * detailAlpha,
        });
        const rot = animTime * 2.2 + i;
        for (let k = 0; k < 4; k++) {
          const a = rot + (k * Math.PI * 2) / 4;
          g.moveTo(x + Math.cos(a) * ringR * 0.95, y + Math.sin(a) * ringR * 0.95)
            .lineTo(x + Math.cos(a) * ringR * 1.28, y + Math.sin(a) * ringR * 1.28);
        }
        g.stroke({ width: strokeW * 1.2, color: 0xff2a54, alpha: 0.9 * detailAlpha });
      } else if (e.eliteAffix === 'shielded') {
        const pulse = 1.42 + Math.sin(animTime * 5 + i) * 0.05;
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
        const pulse = 1.44 + Math.sin(animTime * 7 + i) * 0.07;
        g.circle(x, y, r * pulse).stroke({
          width: strokeW * 1.25,
          color: 0x80ff72,
          alpha: 0.85 * detailAlpha,
        });
      }

      if (e.slowTimer > 0) {
        const frostPulse = 1.24 + Math.sin(animTime * 6 + i) * 0.04;
        g.circle(x, y, r * frostPulse).stroke({
          width: strokeW * 1.15,
          color: 0x90e0ef,
          alpha: 0.82 * detailAlpha,
        });
      }

      if (e.stunTimer > 0) {
        const stunPulse = 1.32 + Math.sin(animTime * 22 + i) * 0.08;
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
        drawHealthBar(g, bx, by, bw, bh, e.hp / e.maxHp, detailAlpha);
      }
    }
  }

  private drawPlayer(
    g: Graphics,
    bodies: readonly CelestialBody[],
    game: GameState,
    zoom: number,
    animTime: number,
    alpha: number,
  ): void {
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
    const rc = c * r;
    const rs = s * r;

    // Hull-mounted directional thruster plumes driven by ship-relative localThrust.
    if (!p.dockedStationId) {
      const flicker = 0.96 + 0.1 * Math.sin(animTime * 47) + 0.06 * Math.sin(animTime * 83);
      const jetColor = p.isBoosting ? 0xffd166 : 0x56cfe1;

      // Main rear engine plume when thrusting forward.
      if (p.localThrust.x > 0.1) {
        const len = (p.isBoosting ? 1.85 : 1.05) * p.localThrust.x * flicker;
        const tipX = -0.85 - len;
        g.moveTo(x + -0.85 * rc - -0.34 * rs, y + -0.85 * rs + -0.34 * rc)
          .lineTo(x + tipX * rc, y + tipX * rs)
          .lineTo(x + -0.85 * rc - 0.34 * rs, y + -0.85 * rs + 0.34 * rc)
          .closePath()
          .fill({ color: jetColor, alpha: 0.92 });
      }

      // Dual forward retro-thruster jets when thrusting backward.
      if (p.localThrust.x < -0.1) {
        const len = (p.isBoosting ? 1.15 : 0.72) * -p.localThrust.x * flicker;
        const tipX = 0.55 + len;
        for (let side = -1; side <= 1; side += 2) {
          const ay = side * 0.34;
          const by = side * 0.52;
          const ty = side * 0.43;
          g.moveTo(x + 0.55 * rc - ay * rs, y + 0.55 * rs + ay * rc)
            .lineTo(x + tipX * rc - ty * rs, y + tipX * rs + ty * rc)
            .lineTo(x + 0.55 * rc - by * rs, y + 0.55 * rs + by * rc)
            .closePath()
            .fill({ color: jetColor, alpha: 0.88 });
        }
      }

      // Lateral RCS thruster jet from the opposite flank when strafing.
      if (Math.abs(p.localThrust.y) > 0.1) {
        const exhaustSide = p.localThrust.y > 0 ? -1 : 1; // fire port to go starboard, vice versa
        const len = (p.isBoosting ? 1.15 : 0.72) * Math.abs(p.localThrust.y) * flicker;
        const baseY = exhaustSide * 0.68;
        const tipY = exhaustSide * (0.68 + len);
        g.moveTo(x + -0.4 * rc - baseY * rs, y + -0.4 * rs + baseY * rc)
          .lineTo(x + -0.25 * rc - tipY * rs, y + -0.25 * rs + tipY * rc)
          .lineTo(x + -0.1 * rc - baseY * rs, y + -0.1 * rs + baseY * rc)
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
      const pulse = 1 + Math.sin(animTime * 11) * 0.08;
      g.circle(x, y, r * 1.85 * pulse)
        .fill({ color: 0xffd166, alpha: 0.12 })
        .stroke({ width: strokeW * 1.2, color: 0xffd166, alpha: 0.8 });
    }

    // Cyan-green solar scoop aura ring.
    if (p.solarScoopActive) {
      const pulse = 1 + Math.sin(animTime * 8) * 0.06;
      g.circle(x, y, r * 2.15 * pulse)
        .fill({ color: 0x00f5d4, alpha: 0.1 })
        .stroke({ width: strokeW * 1.1, color: 0x80ed99, alpha: 0.72 });
    }

    // Invincible shield flash on impact.
    if (p.shieldFlashTimer > 0) {
      const flashAlpha = clamp(p.shieldFlashTimer / 0.25, 0, 1) * 0.85;
      g.circle(x, y, r * 1.95)
        .fill({ color: 0x64dfdf, alpha: flashAlpha * 0.22 })
        .stroke({ width: strokeW * 1.4, color: 0xffffff, alpha: flashAlpha });
    }

    // Sleek player vector fighter hull (with tidal spaghettification near central black hole).
    const hullColor = p.bonuses.hullColor;
    const accentColor = p.bonuses.accentColor;
    const playerSpag = computeSpaghettification(
      x,
      y,
      bodies,
      game.projectiles,
      alpha,
      this.spagScratch,
      false,
    );

    if (playerSpag.strength > 0.2) {
      const pullLen = r * (1.3 + playerSpag.strength * 2.8);
      g.moveTo(x, y)
        .lineTo(x + playerSpag.dirX * pullLen, y + playerSpag.dirY * pullLen)
        .stroke({
          width: Math.max(strokeW * 1.2, r * 0.26 * (1 - playerSpag.strength * 0.45)),
          color: 0xffc875,
          alpha: 0.48 * playerSpag.strength,
        });
    }

    drawRotatedPoly(g, x, y, c, s, r, PLAYER_HULL, playerSpag);
    g.fill({ color: hullColor }).stroke({ width: strokeW, color: accentColor, alpha: 0.95 });

    applySpaghettificationOffset(0.35 * rc, 0.35 * rs, playerSpag, spagOffsetScratch);
    g.circle(x + spagOffsetScratch.x, y + spagOffsetScratch.y, r * 0.32 * playerSpag.squeeze).fill({
      color: accentColor,
      alpha: 0.95,
    });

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
}
