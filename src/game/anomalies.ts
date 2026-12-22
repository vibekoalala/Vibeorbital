import type { SoundEngine } from '../audio/soundEngine';
import type { CelestialBody, Vec2 } from '../simulation/body';
import type { VisualEffectEvent } from '../simulation/collisions';
import { computeGravitationalAccelerationInto, type PhysicsConfig } from '../simulation/physics';
import {
  getCargoCapacity,
  getCargoUsed,
  getDamageMultiplier,
  getMagnetPullSpeed,
  getMagnetRadius,
  getMaxHull,
  getMaxShield,
} from './catalog';
import { spawnDebrisFromEnemy } from './debris';
import { pushAlert, pushFloatingText, registerEnemyKillScore } from './progression';
import { DIFFICULTIES, getPerkStacks, grantPlayerXp } from './roguelite';
import type {
  Asteroid,
  Enemy,
  EnemyType,
  GameState,
  PowerUpKind,
  Wormhole,
} from './types';

const MAX_ASTEROIDS = 60;
const WORMHOLE_RADIUS = 22;
const WORMHOLE_PAIRS: Array<{ pairId: string; label: string; color: number }> = [
  { pairId: 'alpha', label: 'Vortex Alpha', color: 0x56cfe1 },
  { pairId: 'beta', label: 'Vortex Bêta', color: 0xc77dff },
  { pairId: 'gamma', label: 'Vortex Gamma', color: 0x80ff72 },
];

const gravityScratch: Vec2 = { x: 0, y: 0 };

function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function circularSpeed(r: number, mass: number, config: PhysicsConfig): number {
  const s2 = config.softening * config.softening;
  const denom = Math.pow(r * r + s2, 0.75);
  return (r * Math.sqrt(config.G * mass)) / denom;
}

function createAsteroidAroundSun(
  sun: CelestialBody,
  physics: PhysicsConfig,
  id: string,
): Asteroid {
  const orbitR = randRange(Math.max(sun.radius * 5.2, 240), 700);
  const angle = randRange(0, Math.PI * 2);
  const spin = Math.random() < 0.75 ? 1 : -1;
  const speed = circularSpeed(orbitR, sun.mass, physics) * randRange(0.92, 1.08);
  const x = sun.position.x + Math.cos(angle) * orbitR;
  const y = sun.position.y + Math.sin(angle) * orbitR;
  const vx = sun.velocity.x - Math.sin(angle) * speed * spin;
  const vy = sun.velocity.y + Math.cos(angle) * speed * spin;
  const rich = Math.random() < 0.3;
  const radius = randRange(rich ? 8.5 : 7.0, rich ? 14.5 : 13.0);
  const hp = Math.round((rich ? 9 : 6) + radius * 0.65);

  const vCount = 7 + Math.floor(Math.random() * 3);
  const vertices: number[] = [];
  for (let i = 0; i < vCount; i++) {
    vertices.push(randRange(0.72, 1.18));
  }

  return {
    id,
    position: { x, y },
    prevPosition: { x, y },
    velocity: { x: vx, y: vy },
    radius,
    hp,
    maxHp: hp,
    rotation: randRange(0, Math.PI * 2),
    rotSpeed: randRange(-0.9, 0.9),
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
): Asteroid[] {
  const suns = bodies.filter((b) => b.type === 'sun');
  const asteroids: Asteroid[] = [];
  if (suns.length === 0) return asteroids;

  const targetCount = 42;
  for (let i = 0; i < targetCount && asteroids.length < MAX_ASTEROIDS; i++) {
    const sun = suns[i % suns.length];
    asteroids.push(createAsteroidAroundSun(sun, physics, nextId()));
  }
  return asteroids;
}

export function spawnAsteroidsForSystem(
  systemBodies: CelestialBody[],
  existingAsteroids: Asteroid[],
  physics: PhysicsConfig,
  nextId: () => string,
): void {
  const sun = systemBodies.find((b) => b.type === 'sun');
  if (!sun) return;
  const count = Math.random() < 0.5 ? 2 : 3;
  for (let i = 0; i < count && existingAsteroids.length < MAX_ASTEROIDS; i++) {
    existingAsteroids.push(createAsteroidAroundSun(sun, physics, nextId()));
  }
}

export function spawnRichAsteroidNearPlayer(
  state: GameState,
  bodies: CelestialBody[],
  physics: PhysicsConfig,
): void {
  if (state.asteroids.length >= MAX_ASTEROIDS + 8) return;

  const player = state.player;
  let spawnX = player.position.x + 520;
  let spawnY = player.position.y;

  for (let attempt = 0; attempt < 16; attempt++) {
    const angle = Math.random() * Math.PI * 2;
    const dist = randRange(420, 680);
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
  const vx = player.velocity.x - gravityScratch.y * driftScale + randRange(-26, 26);
  const vy = player.velocity.y + gravityScratch.x * driftScale + randRange(-26, 26);

  const radius = randRange(10.0, 15.0);
  const hp = Math.round(9 + radius * 0.65);
  const vCount = 7 + Math.floor(Math.random() * 3);
  const vertices: number[] = [];
  for (let i = 0; i < vCount; i++) {
    vertices.push(randRange(0.72, 1.18));
  }

  state.asteroids.push({
    id: `ast-${state.nextEntityId++}`,
    position: { x: spawnX, y: spawnY },
    prevPosition: { x: spawnX, y: spawnY },
    velocity: { x: vx, y: vy },
    radius,
    hp,
    maxHp: hp,
    rotation: randRange(0, Math.PI * 2),
    rotSpeed: randRange(-0.9, 0.9),
    vertices,
    rich: true,
    debrisValue: Math.round(24 + radius * 1.6),
    color: 0x4ea8de,
  });
}

function getEnemyXpValue(type: EnemyType): number {
  switch (type) {
    case 'boss':
      return 240;
    case 'dreadnought':
      return 75;
    case 'gunship':
      return 38;
    case 'sniper':
      return 32;
    case 'interceptor':
      return 22;
    default:
      return 12;
  }
}

function getEnemyScoreValue(type: EnemyType): number {
  switch (type) {
    case 'boss':
      return 800;
    case 'dreadnought':
      return 220;
    case 'gunship':
      return 110;
    case 'sniper':
      return 95;
    case 'interceptor':
      return 60;
    default:
      return 30;
  }
}

export function awardEnemyKillRewards(
  state: GameState,
  enemy: Enemy,
  effects: VisualEffectEvent[],
  sound: SoundEngine,
  allowChainBlast = true,
): void {
  if (enemy.hp > 0) return;
  enemy.hp = 0;

  const player = state.player;
  player.totalKills++;
  if (enemy.eliteAffix) {
    player.eliteKills++;
  }
  if (enemy.type === 'boss') {
    player.bossKills++;
  }

  const xpAmount = Math.round(getEnemyXpValue(enemy.type) * (enemy.eliteAffix ? 1.8 : 1.0));
  grantPlayerXp(state, xpAmount, sound);

  const leechStacks = getPerkStacks(player, 'shield_leech');
  if (leechStacks > 0) {
    player.shield = Math.min(player.maxShield * 1.5, player.shield + 8 * leechStacks);
  }

  const basePts = getEnemyScoreValue(enemy.type);
  const pts = enemy.eliteAffix ? Math.round(basePts * 1.6) : basePts;
  registerEnemyKillScore(state, pts, enemy.position.x, enemy.position.y);

  const hyperMagnetStacks = getPerkStacks(player, 'hyper_magnet');
  const debrisMul =
    (enemy.eliteAffix ? 2.0 : 1.0) *
    player.bonuses.lootMul *
    (1 + hyperMagnetStacks * 0.25);
  spawnDebrisFromEnemy(enemy, state.debris, () => `db-${state.nextEntityId++}`, debrisMul);
  maybeSpawnEnemyPowerup(state, enemy);

  effects.push({
    kind: 'enemy_explode',
    x: enemy.position.x,
    y: enemy.position.y,
    radius: enemy.radius,
    maxRadius: enemy.radius * 5.2 + 12,
    color: enemy.color,
    secondaryColor: 0xffd166,
    duration: enemy.type === 'boss' ? 1.15 : enemy.type === 'dreadnought' ? 0.85 : 0.48,
  });

  const dist = Math.hypot(
    enemy.position.x - player.position.x,
    enemy.position.y - player.position.y,
  );
  sound.playExplosion(
    enemy.type === 'boss' ? 2.2 : enemy.type === 'dreadnought' ? 1.5 : 0.9,
    dist,
  );
  if (enemy.type === 'boss') {
    state.pendingShake = Math.max(state.pendingShake, 16);
  } else if (enemy.type === 'dreadnought') {
    state.pendingShake = Math.max(state.pendingShake, 7);
  }

  // Chain Blast perk: secondary AoE explosion around defeated enemy
  const chainStacks = allowChainBlast ? getPerkStacks(player, 'chain_blast') : 0;
  if (chainStacks > 0) {
    const chainRadius = 55;
    const chainRSq = chainRadius * chainRadius;
    const chainDmg = 3.5 * chainStacks * getDamageMultiplier(player);
    effects.push({
      kind: 'enemy_explode',
      x: enemy.position.x,
      y: enemy.position.y,
      radius: 6,
      maxRadius: chainRadius,
      color: 0xff595e,
      secondaryColor: 0xffd166,
      duration: 0.34,
    });
    const scanCount = state.enemies.length;
    for (let i = 0; i < scanCount; i++) {
      const other = state.enemies[i];
      if (other.hp <= 0 || other.id === enemy.id) continue;
      const dx = other.position.x - enemy.position.x;
      const dy = other.position.y - enemy.position.y;
      if (dx * dx + dy * dy <= chainRSq) {
        other.hp -= chainDmg;
        other.hitFlashTimer = 0.14;
        other.alerted = true;
        if (other.hp <= 0) {
          other.hp = 0;
          awardEnemyKillRewards(state, other, effects, sound, false);
        }
      }
    }
  }

  // Splitter elite affix: spawn 2 swarmer pursuers
  if (enemy.eliteAffix === 'splitter') {
    const diff = DIFFICULTIES[state.difficulty];
    const swarmerHp = Math.max(1, Math.round(2 * diff.enemyHpMul * state.threatLevel * 10) / 10);
    for (let s = 0; s < 2 && state.enemies.length < 95; s++) {
      const a = Math.random() * Math.PI * 2;
      const sx = enemy.position.x + Math.cos(a) * (enemy.radius + 8);
      const sy = enemy.position.y + Math.sin(a) * (enemy.radius + 8);
      state.enemies.push({
        id: `en-${state.nextEntityId++}`,
        type: 'swarmer',
        role: 'pursuer',
        anchorBodyId: null,
        orbitRadius: 0,
        orbitAngle: 0,
        orbitSpin: 1,
        position: { x: sx, y: sy },
        prevPosition: { x: sx, y: sy },
        velocity: {
          x: enemy.velocity.x + Math.cos(a) * 75,
          y: enemy.velocity.y + Math.sin(a) * 75,
        },
        angle: a,
        radius: 4.0,
        hp: swarmerHp,
        maxHp: swarmerHp,
        thrust: 210 * diff.enemySpeedMul,
        maxRelSpeed: 165 * diff.enemySpeedMul,
        debrisValue: 7,
        debrisCount: 2,
        color: 0xff595e,
        fireCooldown: 999,
        hitFlashTimer: 0,
        stunTimer: 0,
        sniperChargeTimer: 0,
        sniperAimAngle: 0,
        minionSpawnCooldown: 999,
        slowTimer: 0,
        alerted: true,
        alertRadius: 500,
        evadeBodyId: null,
        evadeSide: 1,
        isEvading: false,
      });
    }
  }
}

export function spawnPowerup(
  state: GameState,
  x: number,
  y: number,
  vx: number,
  vy: number,
  kind?: PowerUpKind,
): void {
  const chosen: PowerUpKind =
    kind ??
    (() => {
      const r = Math.random();
      if (r < 0.34) return 'repair';
      if (r < 0.62) return 'overdrive';
      if (r < 0.86) return 'shield_boost';
      return 'relic';
    })();

  state.powerups.push({
    id: `pu-${state.nextEntityId++}`,
    kind: chosen,
    position: { x, y },
    prevPosition: { x, y },
    velocity: { x: vx + randRange(-24, 24), y: vy + randRange(-24, 24) },
    radius: 7.5,
    age: 0,
    maxAge: 36,
    phase: randRange(0, Math.PI * 2),
  });

  if (state.powerups.length > 28) {
    state.powerups.splice(0, state.powerups.length - 28);
  }
}

export function maybeSpawnEnemyPowerup(state: GameState, enemy: Enemy): void {
  if (enemy.type === 'boss') {
    spawnPowerup(state, enemy.position.x - 10, enemy.position.y, enemy.velocity.x, enemy.velocity.y, 'repair');
    spawnPowerup(state, enemy.position.x + 10, enemy.position.y, enemy.velocity.x, enemy.velocity.y, 'relic');
    return;
  }
  if (enemy.type === 'dreadnought' && Math.random() < 0.55) {
    spawnPowerup(state, enemy.position.x, enemy.position.y, enemy.velocity.x, enemy.velocity.y);
    return;
  }
  if (enemy.type === 'gunship' && Math.random() < 0.22) {
    spawnPowerup(state, enemy.position.x, enemy.position.y, enemy.velocity.x, enemy.velocity.y);
  }
}

export function damageAsteroid(
  state: GameState,
  asteroid: Asteroid,
  damage: number,
  effects: VisualEffectEvent[],
  sound: SoundEngine,
): boolean {
  if (asteroid.hp <= 0) return false;
  asteroid.hp -= damage;

  if (asteroid.hp > 0) {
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
    return false;
  }

  asteroid.hp = 0;
  // Spawn debris pieces
  const count = asteroid.rich ? 4 : 3;
  const baseVal = Math.floor(asteroid.debrisValue / count);
  let rem = asteroid.debrisValue - baseVal * count;
  for (let i = 0; i < count; i++) {
    const val = baseVal + (rem > 0 ? 1 : 0);
    if (rem > 0) rem--;
    const a = (Math.PI * 2 * i) / count + randRange(-0.35, 0.35);
    const spd = randRange(22, 62);
    state.debris.push({
      id: `db-${state.nextEntityId++}`,
      position: { x: asteroid.position.x, y: asteroid.position.y },
      prevPosition: { x: asteroid.position.x, y: asteroid.position.y },
      velocity: {
        x: asteroid.velocity.x + Math.cos(a) * spd,
        y: asteroid.velocity.y + Math.sin(a) * spd,
      },
      value: val,
      radius: val >= 8 ? 3.8 : 3.0,
      age: 0,
      maxAge: 45,
      rotation: randRange(0, Math.PI * 2),
      rotSpeed: randRange(-4, 4),
      magnetized: false,
      color: asteroid.rich ? 0x72efdd : 0xffd166,
    });
  }

  // Chance to drop bonus powerup or add Iridium cargo
  const bonusChance = asteroid.rich ? 0.45 : 0.18;
  if (Math.random() < bonusChance) {
    if (Math.random() < 0.58 && getCargoUsed(state.player) < getCargoCapacity(state.player)) {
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
      );
    }
  }

  state.player.score += asteroid.rich ? 65 : 30;
  grantPlayerXp(state, asteroid.rich ? 24 : 12, sound);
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
  dt: number,
  physics: PhysicsConfig,
  effects: VisualEffectEvent[],
): void {
  const player = state.player;
  let writeIdx = 0;

  for (let i = 0; i < state.asteroids.length; i++) {
    const a = state.asteroids[i];
    if (a.hp <= 0) continue;

    a.prevPosition.x = a.position.x;
    a.prevPosition.y = a.position.y;
    a.rotation += a.rotSpeed * dt;

    computeGravitationalAccelerationInto(a.position.x, a.position.y, bodies, physics, gravityScratch);
    a.velocity.x += gravityScratch.x * dt;
    a.velocity.y += gravityScratch.y * dt;
    a.position.x += a.velocity.x * dt;
    a.position.y += a.velocity.y * dt;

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
          effects.push({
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

export function spawnWormholesForGalaxy(
  bodies: CelestialBody[],
  physics: PhysicsConfig,
): Wormhole[] {
  const bh = bodies.find((b) => b.type === 'black_hole');
  const bhX = bh ? bh.position.x : 0;
  const bhY = bh ? bh.position.y : 0;
  const bhVx = bh ? bh.velocity.x : 0;
  const bhVy = bh ? bh.velocity.y : 0;
  const bhMass = bh ? bh.mass : 4_500_000;

  const wormholes: Wormhole[] = [];
  for (let i = 0; i < WORMHOLE_PAIRS.length; i++) {
    const def = WORMHOLE_PAIRS[i];
    const baseAngle = (i * Math.PI) / WORMHOLE_PAIRS.length + randRange(-0.22, 0.22);
    const rA = randRange(7_000, 14_500);
    const rB = randRange(15_500, 23_000);
    const angleA = baseAngle;
    const angleB = baseAngle + Math.PI + randRange(-0.25, 0.25);

    const makeEnd = (suffix: string, angle: number, r: number): Wormhole => {
      const x = bhX + Math.cos(angle) * r;
      const y = bhY + Math.sin(angle) * r;
      const vCirc = circularSpeed(r, bhMass, physics);
      return {
        id: `wh-${def.pairId}-${suffix}`,
        pairId: def.pairId,
        label: def.label,
        position: { x, y },
        prevPosition: { x, y },
        velocity: {
          x: bhVx - Math.sin(angle) * vCirc,
          y: bhVy + Math.cos(angle) * vCirc,
        },
        radius: WORMHOLE_RADIUS,
        color: def.color,
        phase: randRange(0, Math.PI * 2),
      };
    };

    wormholes.push(makeEnd('a', angleA, rA), makeEnd('b', angleB, rB));
  }

  return wormholes;
}

export function stepWormholes(
  state: GameState,
  bodies: CelestialBody[],
  dt: number,
  physics: PhysicsConfig,
  effects: VisualEffectEvent[],
  sound: SoundEngine,
): void {
  const player = state.player;
  const bh = bodies.find((b) => b.type === 'black_hole');

  for (let i = 0; i < state.wormholes.length; i++) {
    const wh = state.wormholes[i];
    wh.prevPosition.x = wh.position.x;
    wh.prevPosition.y = wh.position.y;
    wh.phase += dt * 2.2;

    if (bh) {
      const dx = bh.position.x - wh.position.x;
      const dy = bh.position.y - wh.position.y;
      const distSq = dx * dx + dy * dy + physics.softening * physics.softening;
      const invDist3 = 1 / (distSq * Math.sqrt(distSq));
      const f = physics.G * bh.mass * invDist3;
      wh.velocity.x += dx * f * dt;
      wh.velocity.y += dy * f * dt;
      wh.position.x += wh.velocity.x * dt;
      wh.position.y += wh.velocity.y * dt;
    }

    if (player.dockedStationId || player.gameOver || player.wormholeCooldown > 0) continue;

    const dxp = player.position.x - wh.position.x;
    const dyp = player.position.y - wh.position.y;
    const trigR = wh.radius + player.radius + 4;
    if (dxp * dxp + dyp * dyp <= trigR * trigR) {
      const partner = state.wormholes.find((w) => w.pairId === wh.pairId && w.id !== wh.id);
      if (!partner) continue;

      const relVx = player.velocity.x - wh.velocity.x;
      const relVy = player.velocity.y - wh.velocity.y;
      const relLen = Math.hypot(relVx, relVy);
      const outDirX = relLen > 1e-3 ? relVx / relLen : Math.cos(player.angle);
      const outDirY = relLen > 1e-3 ? relVy / relLen : Math.sin(player.angle);

      effects.push({
        kind: 'warp_flash',
        x: wh.position.x,
        y: wh.position.y,
        radius: 10,
        maxRadius: 90,
        color: wh.color,
        secondaryColor: 0xffffff,
        duration: 0.5,
      });

      const destX = partner.position.x + outDirX * (partner.radius + 18);
      const destY = partner.position.y + outDirY * (partner.radius + 18);
      player.prevPosition.x = destX;
      player.prevPosition.y = destY;
      player.position.x = destX;
      player.position.y = destY;
      player.velocity.x = partner.velocity.x + relVx;
      player.velocity.y = partner.velocity.y + relVy;
      player.wormholeCooldown = 3.0;
      player.trail.head = 0;
      player.trail.count = 0;

      effects.push({
        kind: 'warp_flash',
        x: destX,
        y: destY,
        radius: 12,
        maxRadius: 110,
        color: partner.color,
        secondaryColor: 0xffffff,
        duration: 0.65,
      });

      state.pendingShake = Math.max(state.pendingShake, 11);
      pushAlert(state, `Transit réussi via ${wh.label} !`, 'info', 3.4);
      pushFloatingText(state, destX, destY - 20, `✦ ${wh.label}`, '#c77dff', 1.5);
      sound.playWarp();
      break;
    }
  }
}

export function stepPowerups(
  state: GameState,
  dt: number,
  physDt: number,
  effects: VisualEffectEvent[],
  sound: SoundEngine,
): void {
  const player = state.player;
  const magnetR = getMagnetRadius(player) * 1.15;
  const magnetRSq = magnetR * magnetR;
  const magnetSpeed = getMagnetPullSpeed(player);
  const pickupR = player.radius + 12;

  let writeIdx = 0;
  for (let i = 0; i < state.powerups.length; i++) {
    const pu = state.powerups[i];
    pu.age += dt;
    pu.phase += dt * 4.0;
    if (pu.age >= pu.maxAge) continue;

    const toPx = player.position.x - pu.position.x;
    const toPy = player.position.y - pu.position.y;
    const distSq = toPx * toPx + toPy * toPy;
    const pickDist = pickupR + pu.radius;

    if (!player.dockedStationId && !player.gameOver && distSq <= pickDist * pickDist) {
      let label = '';
      let color = '#80ff72';
      let fxColor = 0x80ff72;

      if (pu.kind === 'repair') {
        const maxH = getMaxHull(player);
        const maxS = getMaxShield(player);
        player.hull = Math.min(maxH, player.hull + 45);
        player.shield = Math.min(maxS, player.shield + 35);
        label = '+45 Coque · +35 Boucl.';
        color = '#80ed99';
        fxColor = 0x80ed99;
      } else if (pu.kind === 'overdrive') {
        player.overdriveTimer = Math.max(player.overdriveTimer, 10.0);
        label = '⚡ Surcharge 10s !';
        color = '#ffd166';
        fxColor = 0xffd166;
      } else if (pu.kind === 'shield_boost') {
        const maxS = getMaxShield(player);
        player.shield = Math.max(player.shield, maxS * 1.5);
        label = '⛨ Surbouclier 150%';
        color = '#64dfdf';
        fxColor = 0x64dfdf;
      } else {
        if (getCargoUsed(player) < getCargoCapacity(player)) {
          player.cargo.relic += 1;
          label = '+1 Relique (soute)';
        } else {
          player.debris += 55;
          player.totalDebrisCollected += 55;
          label = '+55 ◆ (Relique vendue)';
        }
        color = '#c77dff';
        fxColor = 0xc77dff;
      }

      effects.push({
        kind: 'pickup',
        x: pu.position.x,
        y: pu.position.y,
        radius: pu.radius,
        maxRadius: 42,
        color: fxColor,
        secondaryColor: 0xffffff,
        duration: 0.42,
      });
      pushFloatingText(state, pu.position.x, pu.position.y - 12, label, color, 1.6);
      sound.playPowerup();
      continue;
    }

    pu.prevPosition.x = pu.position.x;
    pu.prevPosition.y = pu.position.y;

    if (!player.dockedStationId && !player.gameOver && distSq <= magnetRSq) {
      const dist = Math.sqrt(distSq) || 1;
      const targetVx = player.velocity.x + (toPx / dist) * magnetSpeed;
      const targetVy = player.velocity.y + (toPy / dist) * magnetSpeed;
      const blend = Math.min(1, physDt * 8.0);
      pu.velocity.x += (targetVx - pu.velocity.x) * blend;
      pu.velocity.y += (targetVy - pu.velocity.y) * blend;
    } else {
      const damp = Math.exp(-physDt * 0.45);
      pu.velocity.x *= damp;
      pu.velocity.y *= damp;
    }

    pu.position.x += pu.velocity.x * physDt;
    pu.position.y += pu.velocity.y * physDt;
    state.powerups[writeIdx++] = pu;
  }

  state.powerups.length = writeIdx;
}

export function stepPlayerDrones(
  state: GameState,
  dt: number,
  effects: VisualEffectEvent[],
  sound: SoundEngine,
): void {
  const player = state.player;
  const targetCount =
    player.upgrades.drones + player.bonuses.startingDrones + getPerkStacks(player, 'free_drone');

  while (player.drones.length < targetCount) {
    player.drones.push({
      angle: (player.drones.length * Math.PI * 2) / Math.max(1, targetCount),
      fireCooldown: 0.3,
      lastShotTarget: null,
      beamTimer: 0,
    });
  }
  if (player.drones.length > targetCount) {
    player.drones.length = targetCount;
  }

  if (player.dockedStationId || player.gameOver || player.drones.length === 0) return;

  const orbitR = 24;
  const rangeSq = 330 * 330;
  const droneDmg = 0.85 * getDamageMultiplier(player);

  for (let i = 0; i < player.drones.length; i++) {
    const d = player.drones[i];
    d.angle += dt * 1.9;
    if (d.fireCooldown > 0) d.fireCooldown = Math.max(0, d.fireCooldown - dt);
    if (d.beamTimer > 0) {
      d.beamTimer = Math.max(0, d.beamTimer - dt);
      if (d.beamTimer <= 0) d.lastShotTarget = null;
    }

    if (d.fireCooldown > 0) continue;

    const dx0 = player.position.x + Math.cos(d.angle) * orbitR;
    const dy0 = player.position.y + Math.sin(d.angle) * orbitR;

    // Prioritize nearest enemy
    let bestEnemy: Enemy | null = null;
    let bestDistSq = rangeSq;
    for (let eIdx = 0; eIdx < state.enemies.length; eIdx++) {
      const e = state.enemies[eIdx];
      if (e.hp <= 0) continue;
      const distSq = (e.position.x - dx0) ** 2 + (e.position.y - dy0) ** 2;
      if (distSq < bestDistSq) {
        bestDistSq = distSq;
        bestEnemy = e;
      }
    }

    if (bestEnemy) {
      d.fireCooldown = 0.6;
      d.lastShotTarget = { x: bestEnemy.position.x, y: bestEnemy.position.y };
      d.beamTimer = 0.11;
      bestEnemy.hp -= droneDmg;
      bestEnemy.hitFlashTimer = 0.12;
      bestEnemy.alerted = true;
      effects.push({
        kind: 'hit',
        x: bestEnemy.position.x,
        y: bestEnemy.position.y,
        radius: 2,
        maxRadius: bestEnemy.radius * 1.4 + 4,
        color: 0x00f5d4,
        secondaryColor: 0xffffff,
        duration: 0.16,
      });
      if (bestEnemy.hp <= 0) {
        bestEnemy.hp = 0;
        awardEnemyKillRewards(state, bestEnemy, effects, sound);
      }
      continue;
    }

    // Fallback: mine nearby asteroid
    let bestAst: Asteroid | null = null;
    bestDistSq = (260) ** 2;
    for (let aIdx = 0; aIdx < state.asteroids.length; aIdx++) {
      const a = state.asteroids[aIdx];
      if (a.hp <= 0) continue;
      const distSq = (a.position.x - dx0) ** 2 + (a.position.y - dy0) ** 2;
      if (distSq < bestDistSq) {
        bestDistSq = distSq;
        bestAst = a;
      }
    }
    if (bestAst) {
      d.fireCooldown = 0.65;
      d.lastShotTarget = { x: bestAst.position.x, y: bestAst.position.y };
      d.beamTimer = 0.11;
      damageAsteroid(state, bestAst, droneDmg, effects, sound);
    }
  }
}
