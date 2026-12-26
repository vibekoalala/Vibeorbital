import type { AudioSink } from '../core/audio';
import type { Rng, StepContext } from '../core/context';
import type { VisualEffectEvent } from '../core/effects';
import { randRange } from '../core/math';
import type { CelestialBody, Vec2 } from '../simulation/body';
import {
  circularSpeed,
  computeGravitationalAccelerationInto,
  type PhysicsConfig,
} from '../simulation/physics';
import { getCargoCapacity, getCargoUsed } from './catalog';
import { spawnDebrisBurst } from './debris';
import { pushFloatingText } from './feedback';
import { spawnPowerup } from './powerups';
import { grantPlayerXp } from './perks';
import type { Asteroid, GameState } from './types';

const MAX_ASTEROIDS = 60;

const gravityScratch: Vec2 = { x: 0, y: 0 };

function createAsteroidAroundSun(
  sun: CelestialBody,
  physics: PhysicsConfig,
  id: string,
  rng: Rng,
): Asteroid {
  const orbitR = randRange(Math.max(sun.radius * 5.2, 240), 700, rng);
  const angle = randRange(0, Math.PI * 2, rng);
  const spin = rng() < 0.75 ? 1 : -1;
  const speed = circularSpeed(orbitR, sun.mass, physics) * randRange(0.92, 1.08, rng);
  const x = sun.position.x + Math.cos(angle) * orbitR;
  const y = sun.position.y + Math.sin(angle) * orbitR;
  const vx = sun.velocity.x - Math.sin(angle) * speed * spin;
  const vy = sun.velocity.y + Math.cos(angle) * speed * spin;
  const rich = rng() < 0.3;
  const radius = randRange(rich ? 8.5 : 7.0, rich ? 14.5 : 13.0, rng);
  const hp = Math.round((rich ? 9 : 6) + radius * 0.65);

  const vCount = 7 + Math.floor(rng() * 3);
  const vertices: number[] = [];
  for (let i = 0; i < vCount; i++) {
    vertices.push(randRange(0.72, 1.18, rng));
  }

  return {
    id,
    position: { x, y },
    prevPosition: { x, y },
    velocity: { x: vx, y: vy },
    radius,
    hp,
    maxHp: hp,
    rotation: randRange(0, Math.PI * 2, rng),
    rotSpeed: randRange(-0.9, 0.9, rng),
    vertices,
    rich,
    debrisValue: rich ? Math.round(20 + radius * 1.4) : Math.round(10 + radius * 0.9),
    color: rich ? 0x4ea8de : 0x7c8594,
  };
}

export function spawnAsteroidsForGalaxy(
  bodies: CelestialBody[],
  physics: PhysicsConfig,
  nextId: () => string,
  rng: Rng = Math.random,
): Asteroid[] {
  const suns = bodies.filter((b) => b.type === 'sun');
  const asteroids: Asteroid[] = [];
  if (suns.length === 0) return asteroids;

  const targetCount = 42;
  for (let i = 0; i < targetCount && asteroids.length < MAX_ASTEROIDS; i++) {
    const sun = suns[i % suns.length];
    asteroids.push(createAsteroidAroundSun(sun, physics, nextId(), rng));
  }
  return asteroids;
}

export function spawnAsteroidsForSystem(
  systemBodies: CelestialBody[],
  existingAsteroids: Asteroid[],
  physics: PhysicsConfig,
  nextId: () => string,
  rng: Rng = Math.random,
): void {
  const sun = systemBodies.find((b) => b.type === 'sun');
  if (!sun) return;
  const count = rng() < 0.5 ? 2 : 3;
  for (let i = 0; i < count && existingAsteroids.length < MAX_ASTEROIDS; i++) {
    existingAsteroids.push(createAsteroidAroundSun(sun, physics, nextId(), rng));
  }
}

export function spawnRichAsteroidNearPlayer(
  state: GameState,
  bodies: CelestialBody[],
  physics: PhysicsConfig,
  rng: Rng = Math.random,
): void {
  if (state.asteroids.length >= MAX_ASTEROIDS + 8) return;

  const player = state.player;
  let spawnX = player.position.x + 520;
  let spawnY = player.position.y;

  for (let attempt = 0; attempt < 16; attempt++) {
    const angle = rng() * Math.PI * 2;
    const dist = randRange(420, 680, rng);
    const cx = player.position.x + Math.cos(angle) * dist;
    const cy = player.position.y + Math.sin(angle) * dist;
    let clear = true;
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      const safeR =
        b.radius + (b.type === 'black_hole' ? 160 : b.type === 'sun' ? 110 : 40);
      const dx = cx - b.position.x;
      const dy = cy - b.position.y;
      if (dx * dx + dy * dy < safeR * safeR) {
        clear = false;
        break;
      }
    }
    if (clear) {
      spawnX = cx;
      spawnY = cy;
      break;
    }
  }

  computeGravitationalAccelerationInto(spawnX, spawnY, bodies, physics, gravityScratch);
  const gMag = Math.hypot(gravityScratch.x, gravityScratch.y);
  const driftScale = gMag > 1e-3 ? 16 / gMag : 0;
  const vx = player.velocity.x - gravityScratch.y * driftScale + randRange(-26, 26, rng);
  const vy = player.velocity.y + gravityScratch.x * driftScale + randRange(-26, 26, rng);

  const radius = randRange(10.0, 15.0, rng);
  const hp = Math.round(9 + radius * 0.65);
  const vCount = 7 + Math.floor(rng() * 3);
  const vertices: number[] = [];
  for (let i = 0; i < vCount; i++) {
    vertices.push(randRange(0.72, 1.18, rng));
  }

  state.asteroids.push({
    id: `ast-${state.nextEntityId++}`,
    position: { x: spawnX, y: spawnY },
    prevPosition: { x: spawnX, y: spawnY },
    velocity: { x: vx, y: vy },
    radius,
    hp,
    maxHp: hp,
    rotation: randRange(0, Math.PI * 2, rng),
    rotSpeed: randRange(-0.9, 0.9, rng),
    vertices,
    rich: true,
    debrisValue: Math.round(24 + radius * 1.6),
    color: 0x4ea8de,
  });
}

export function damageAsteroid(
  state: GameState,
  asteroid: Asteroid,
  damage: number,
  effects: VisualEffectEvent[],
  sound: AudioSink,
  emitHitEffect = true,
  rng: Rng = Math.random,
): boolean {
  if (asteroid.hp <= 0) return false;
  asteroid.hp -= damage;

  if (asteroid.hp > 0) {
    if (emitHitEffect) {
      effects.push({
        kind: 'hit',
        x: asteroid.position.x,
        y: asteroid.position.y,
        radius: 2.5,
        maxRadius: asteroid.radius * 1.3 + 5,
        color: asteroid.rich ? 0x72efdd : 0xd0d7e2,
        secondaryColor: 0xffffff,
        duration: 0.18,
      });
    }
    return false;
  }

  asteroid.hp = 0;
  // Spawn debris pieces
  spawnDebrisBurst({
    x: asteroid.position.x,
    y: asteroid.position.y,
    vx: asteroid.velocity.x,
    vy: asteroid.velocity.y,
    count: asteroid.rich ? 4 : 3,
    totalValue: asteroid.debrisValue,
    debrisList: state.debris,
    nextId: () => `db-${state.nextEntityId++}`,
    minSpeed: 22,
    maxSpeed: 62,
    angleJitter: 0.7,
    maxRotSpeed: 8,
    colors: [asteroid.rich ? 0x72efdd : 0xffd166],
    minPieceRadius: 3.0,
    rng,
  });

  // Chance to drop bonus powerup or add Iridium cargo
  const bonusChance = asteroid.rich ? 0.45 : 0.18;
  if (rng() < bonusChance) {
    if (rng() < 0.58 && getCargoUsed(state.player) < getCargoCapacity(state.player)) {
      state.player.cargo.iridium += 1;
      pushFloatingText(
        state,
        asteroid.position.x,
        asteroid.position.y - 12,
        '+1 Iridium',
        '#72efdd',
        1.4,
      );
    } else {
      spawnPowerup(
        state,
        asteroid.position.x,
        asteroid.position.y,
        asteroid.velocity.x,
        asteroid.velocity.y,
        undefined,
        rng,
      );
    }
  }

  state.player.score += asteroid.rich ? 65 : 30;
  grantPlayerXp(state, asteroid.rich ? 24 : 12, sound, rng);
  effects.push({
    kind: 'asteroid_break',
    x: asteroid.position.x,
    y: asteroid.position.y,
    radius: asteroid.radius,
    maxRadius: asteroid.radius * 4.0 + 12,
    color: asteroid.rich ? 0x72efdd : 0xb0bac9,
    secondaryColor: asteroid.rich ? 0xffd166 : 0xffffff,
    duration: 0.48,
  });

  const dist = Math.hypot(
    asteroid.position.x - state.player.position.x,
    asteroid.position.y - state.player.position.y,
  );
  sound.playExplosion(0.65, dist);
  return true;
}

export function stepAsteroids(
  state: GameState,
  bodies: CelestialBody[],
  physDt: number,
  ctx: StepContext,
): void {
  const player = state.player;
  let writeIdx = 0;

  for (let i = 0; i < state.asteroids.length; i++) {
    const a = state.asteroids[i];
    if (a.hp <= 0) continue;

    a.prevPosition.x = a.position.x;
    a.prevPosition.y = a.position.y;
    a.rotation += a.rotSpeed * physDt;

    computeGravitationalAccelerationInto(
      a.position.x,
      a.position.y,
      bodies,
      ctx.physics,
      gravityScratch,
    );
    a.velocity.x += gravityScratch.x * physDt;
    a.velocity.y += gravityScratch.y * physDt;
    a.position.x += a.velocity.x * physDt;
    a.position.y += a.velocity.y * physDt;

    // Destroy if swallowed by a sun or black hole
    let consumed = false;
    for (let bIdx = 0; bIdx < bodies.length; bIdx++) {
      const b = bodies[bIdx];
      if (b.type !== 'black_hole' && b.type !== 'sun') continue;
      const dx = a.position.x - b.position.x;
      const dy = a.position.y - b.position.y;
      const minD = a.radius * 0.7 + b.radius;
      if (dx * dx + dy * dy <= minD * minD) {
        consumed = true;
        break;
      }
    }
    if (consumed) continue;

    // Gentle bounce against player ship
    if (!player.dockedStationId && !player.gameOver) {
      const dx = player.position.x - a.position.x;
      const dy = player.position.y - a.position.y;
      const minD = player.radius + a.radius;
      const distSq = dx * dx + dy * dy;
      if (distSq < minD * minD) {
        const d = Math.sqrt(distSq) || 1;
        const nx = dx / d;
        const ny = dy / d;
        player.position.x = a.position.x + nx * (minD + 1.5);
        player.position.y = a.position.y + ny * (minD + 1.5);
        const rvx = player.velocity.x - a.velocity.x;
        const rvy = player.velocity.y - a.velocity.y;
        const vn = rvx * nx + rvy * ny;
        if (vn < 0) {
          player.velocity.x -= 1.45 * vn * nx;
          player.velocity.y -= 1.45 * vn * ny;
          a.velocity.x += 0.35 * vn * nx;
          a.velocity.y += 0.35 * vn * ny;
        }
        if (player.shieldFlashTimer <= 0.05) {
          ctx.effects.push({
            kind: 'shield_hit',
            x: player.position.x - nx * player.radius,
            y: player.position.y - ny * player.radius,
            radius: player.radius * 1.2,
            maxRadius: player.radius * 3.8,
            color: 0x64dfdf,
            secondaryColor: 0xffffff,
            duration: 0.28,
          });
        }
        player.shieldFlashTimer = 0.2;
      }
    }

    state.asteroids[writeIdx++] = a;
  }

  state.asteroids.length = writeIdx;
}
