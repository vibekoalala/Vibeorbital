import type { AudioSink } from '../core/audio';
import type { Rng } from '../core/context';
import type { VisualEffectEvent } from '../core/effects';
import { clamp, computeCircularOrbitState, randRange } from '../core/math';
import { clearTrail, type CelestialBody } from '../simulation/body';
import { circularSpeed, type PhysicsConfig } from '../simulation/physics';
import {
  UPGRADES,
  UPGRADE_ORDER,
  WEAPON_ORDER,
  getEmpStats,
  getMaxEnergy,
  getMaxHull,
  getMaxShield,
  getWarpStats,
} from './catalog';
import { ENEMY_BALANCE } from './enemyConfig';
import { createEnemy, configureSpawnedEnemy } from './enemyFactory';
import { getPerkStacks, grantPlayerXp } from './perks';
import { pickClearSpawnPointNearPlayer } from './enemySpawning';
import { dockAtNearestStation, undockFromStation } from './gameWorld';
import { PERKS } from './rogueliteConfig';
import { evaluateDocking } from './stations';
import type {
  Asteroid,
  DebrisPiece,
  EliteAffix,
  Enemy,
  EnemyRole,
  EnemyType,
  GameState,
  PerkId,
  PowerUpKind,
  PowerUpPickup,
  Station,
  UpgradeId,
  WeaponId,
} from './types';

/** Outils de debug/triche (écran caché : double-clic sur le bouton Performances). */

export function findNearestStation(state: GameState): Station | null {
  const p = state.player.position;
  let best: Station | null = null;
  let bestD = Infinity;
  for (const st of state.stations) {
    const d = Math.hypot(st.position.x - p.x, st.position.y - p.y);
    if (d < bestD) {
      bestD = d;
      best = st;
    }
  }
  return best;
}

/** Téléporte le vaisseau (vitesse = vitesse de la cible, trajectoire effacée). */
export function debugTeleport(
  state: GameState,
  x: number,
  y: number,
  vx = 0,
  vy = 0,
): void {
  const pl = state.player;
  if (pl.dockedStationId) return;
  pl.position.x = x;
  pl.position.y = y;
  pl.prevPosition.x = x;
  pl.prevPosition.y = y;
  pl.velocity.x = vx;
  pl.velocity.y = vy;
  clearTrail(pl.trail);
  state.dockingStatus = evaluateDocking(pl, state.stations);
}

/** Arrime immédiatement à la station la plus proche, sans condition de distance/vitesse. */
export function debugDockNearest(
  state: GameState,
  bodies: CelestialBody[],
  effects: VisualEffectEvent[],
  sound: AudioSink,
  rng: Rng = Math.random,
): boolean {
  const st = findNearestStation(state);
  if (!st || state.player.gameOver || state.player.dockedStationId) return false;
  debugTeleport(state, st.position.x + st.radius + 10, st.position.y, st.velocity.x, st.velocity.y);
  const status = evaluateDocking(state.player, state.stations);
  state.dockingStatus = {
    station: st,
    distance: status?.station === st ? status.distance : st.radius + 10,
    relSpeed: 0,
    maxDistance: status?.maxDistance ?? 0,
    maxRelSpeed: status?.maxRelSpeed ?? 0,
    distanceOk: true,
    speedOk: true,
    canDock: true,
  };
  return dockAtNearestStation(state, bodies, effects, sound, rng);
}

export function debugAddDebris(state: GameState, amount: number): void {
  state.player.debris = Math.max(0, state.player.debris + amount);
  if (amount > 0) state.player.totalDebrisCollected += amount;
}

/** Fait apparaître `count` ennemis du type donné autour du joueur (ignore les plafonds). */
export function debugSpawnEnemies(
  state: GameState,
  bodies: CelestialBody[],
  type: EnemyType,
  count: number,
  elite = false,
  rng: Rng = Math.random,
): number {
  const pl = state.player;
  let spawned = 0;
  for (let i = 0; i < count; i++) {
    const pt = pickClearSpawnPointNearPlayer(pl.position.x, pl.position.y, bodies, rng);
    const enemy = configureSpawnedEnemy(
      createEnemy(
        `en-${state.nextEntityId++}`,
        type,
        'pursuer',
        pt.x + (rng() - 0.5) * 60,
        pt.y + (rng() - 0.5) * 60,
        pl.velocity.x,
        pl.velocity.y,
        null,
        0,
        0,
        1,
        ENEMY_BALANCE.aggro.defaultAlertRadius,
        rng,
      ),
      state.difficulty,
      state.threatLevel,
      elite ? true : false,
      rng,
    );
    enemy.alerted = true;
    state.enemies.push(enemy);
    spawned++;
  }
  return spawned;
}

export function debugClearEnemies(state: GameState): number {
  const n = state.enemies.length;
  state.enemies.length = 0;
  state.projectiles = state.projectiles.filter((p) => p.owner !== 'enemy');
  return n;
}

export function debugHealAll(state: GameState): void {
  const p = state.player;
  p.hull = p.maxHull;
  p.shield = p.maxShield;
  p.energy = p.maxEnergy;
  p.warpCooldown = 0;
  p.empCooldown = 0;
}

export function debugUnlockAllWeapons(state: GameState): void {
  for (const w of WEAPON_ORDER) {
    if (!state.player.ownedWeapons.includes(w)) state.player.ownedWeapons.push(w);
  }
}

export function debugMaxUpgrades(state: GameState): void {
  for (const id of UPGRADE_ORDER) {
    state.player.upgrades[id] = UPGRADES[id].maxLevel;
  }
}

export function debugAddXp(
  state: GameState,
  amount: number,
  sound: AudioSink,
  rng: Rng = Math.random,
): void {
  grantPlayerXp(state, amount, sound, rng);
}

export interface DebugSpawnEnemyOptions {
  type: EnemyType;
  x: number;
  y: number;
  vx?: number;
  vy?: number;
  role?: EnemyRole;
  elite?: boolean;
  eliteAffix?: EliteAffix;
  alerted?: boolean;
  anchorBody?: CelestialBody | null;
  anchorBodyId?: string | null;
  orbitRadius?: number;
  orbitAngle?: number;
  orbitSpin?: 1 | -1;
  alertRadius?: number;
  sensorClarity?: number;
  name?: string;
  isContractTarget?: boolean;
  rng?: Rng;
}

/** Fait apparaître un ennemi à une position et avec une configuration précises. */
export function debugSpawnEnemyAt(state: GameState, opts: DebugSpawnEnemyOptions): Enemy {
  const role = opts.role ?? 'pursuer';
  const vx = opts.vx ?? 0;
  const vy = opts.vy ?? 0;
  const rng = opts.rng ?? Math.random;
  const anchorBody = opts.anchorBody ?? null;
  const anchorBodyId = opts.anchorBodyId !== undefined ? opts.anchorBodyId : (anchorBody?.id ?? null);
  const orbitRadius =
    opts.orbitRadius ??
    (anchorBody ? Math.hypot(opts.x - anchorBody.position.x, opts.y - anchorBody.position.y) : 0);
  const orbitAngle =
    opts.orbitAngle ??
    (anchorBody ? Math.atan2(opts.y - anchorBody.position.y, opts.x - anchorBody.position.x) : 0);
  const orbitSpin = opts.orbitSpin ?? 1;
  const alertRadius = opts.alertRadius ?? ENEMY_BALANCE.aggro.defaultAlertRadius;

  const enemy = createEnemy(
    `en-${state.nextEntityId++}`,
    opts.type,
    role,
    opts.x,
    opts.y,
    vx,
    vy,
    anchorBodyId,
    orbitRadius,
    orbitAngle,
    orbitSpin,
    alertRadius,
    rng,
  );

  const wantElite = opts.elite ?? (opts.eliteAffix !== undefined);
  configureSpawnedEnemy(enemy, state.difficulty, state.threatLevel, wantElite, rng);

  if (opts.elite === false) {
    enemy.eliteAffix = undefined;
  }
  if (opts.eliteAffix !== undefined && opts.elite !== false) {
    if (!enemy.eliteAffix) {
      enemy.hp = Math.max(1, Math.round(enemy.hp * ENEMY_BALANCE.elites.hpMul * 10) / 10);
      enemy.maxHp = enemy.hp;
      enemy.radius *= ENEMY_BALANCE.elites.radiusMul;
    }
    enemy.eliteAffix = opts.eliteAffix;
  }

  if (opts.alerted !== undefined) enemy.alerted = opts.alerted;
  if (opts.sensorClarity !== undefined) enemy.sensorClarity = clamp(opts.sensorClarity, 0, 1);
  if (opts.name !== undefined) enemy.name = opts.name;
  if (opts.isContractTarget !== undefined) enemy.isContractTarget = opts.isContractTarget;

  state.enemies.push(enemy);
  return enemy;
}

export interface DebugSpawnAsteroidOptions {
  x: number;
  y: number;
  vx?: number;
  vy?: number;
  rich?: boolean;
  radius?: number;
  hp?: number;
  debrisValue?: number;
  rng?: Rng;
}

/** Fait apparaître un astéroïde à une position précise. */
export function debugSpawnAsteroidAt(state: GameState, opts: DebugSpawnAsteroidOptions): Asteroid {
  const rng = opts.rng ?? Math.random;
  const rich = opts.rich ?? false;
  const radius = opts.radius ?? (rich ? 11.5 : 10.0);
  const hp = opts.hp ?? Math.round((rich ? 9 : 6) + radius * 0.65);
  const debrisValue =
    opts.debrisValue ?? (rich ? Math.round(20 + radius * 1.4) : Math.round(10 + radius * 0.9));

  const vCount = 7 + Math.floor(rng() * 3);
  const vertices: number[] = [];
  for (let i = 0; i < vCount; i++) {
    vertices.push(randRange(0.72, 1.18, rng));
  }

  const asteroid: Asteroid = {
    id: `ast-${state.nextEntityId++}`,
    position: { x: opts.x, y: opts.y },
    prevPosition: { x: opts.x, y: opts.y },
    velocity: { x: opts.vx ?? 0, y: opts.vy ?? 0 },
    radius,
    hp,
    maxHp: hp,
    rotation: randRange(0, Math.PI * 2, rng),
    rotSpeed: randRange(-0.9, 0.9, rng),
    vertices,
    rich,
    debrisValue,
    color: rich ? 0x4ea8de : 0x7c8594,
  };

  state.asteroids.push(asteroid);
  return asteroid;
}

/** Fait apparaître un bonus (power-up) à une position précise sans gigue aléatoire. */
export function debugSpawnPowerUpAt(
  state: GameState,
  kind: PowerUpKind,
  x: number,
  y: number,
  vx = 0,
  vy = 0,
): PowerUpPickup {
  const pickup: PowerUpPickup = {
    id: `pu-${state.nextEntityId++}`,
    kind,
    position: { x, y },
    prevPosition: { x, y },
    velocity: { x: vx, y: vy },
    radius: 7.5,
    age: 0,
    maxAge: 36,
    phase: 0,
  };
  state.powerups.push(pickup);
  return pickup;
}

/** Fait apparaître un débris à une position précise. */
export function debugSpawnDebrisAt(
  state: GameState,
  x: number,
  y: number,
  value = 10,
  vx = 0,
  vy = 0,
): DebrisPiece {
  const cleanValue = Math.max(1, Math.round(value));
  const debris: DebrisPiece = {
    id: `db-${state.nextEntityId++}`,
    position: { x, y },
    prevPosition: { x, y },
    velocity: { x: vx, y: vy },
    value: cleanValue,
    radius: cleanValue >= 8 ? 3.8 : cleanValue >= 4 ? 3.1 : 2.5,
    age: 0,
    maxAge: 45,
    rotation: 0,
    rotSpeed: 0,
    magnetized: false,
    color: 0xffd166,
  };
  state.debris.push(debris);
  return debris;
}

/** Place le joueur en orbite circulaire stable autour du corps céleste donné. */
export function debugPlacePlayerInOrbit(
  state: GameState,
  body: CelestialBody,
  physics: PhysicsConfig,
  orbitRadius: number,
  angle = 0,
  spin: 1 | -1 = 1,
): void {
  if (state.player.dockedStationId) {
    undockFromStation(state);
  }
  const pl = state.player;
  const r = Math.max(1, orbitRadius);
  const speed = circularSpeed(r, body.mass, physics);
  const orb = computeCircularOrbitState(
    body.position.x,
    body.position.y,
    body.velocity.x,
    body.velocity.y,
    r,
    angle,
    speed,
    spin,
  );
  pl.position.x = orb.x;
  pl.position.y = orb.y;
  pl.prevPosition.x = orb.x;
  pl.prevPosition.y = orb.y;
  pl.velocity.x = orb.vx;
  pl.velocity.y = orb.vy;
  pl.angle = angle + (spin >= 0 ? Math.PI / 2 : -Math.PI / 2);
  pl.thrustDir.x = 0;
  pl.thrustDir.y = 0;
  pl.localThrust.x = 0;
  pl.localThrust.y = 0;
  pl.isBoosting = false;
  pl.isBraking = false;
  clearTrail(pl.trail);
  state.dockingStatus = evaluateDocking(pl, state.stations);
}

export interface DebugPlayerLoadoutOptions {
  weapon?: WeaponId;
  ownedWeapons?: WeaponId[];
  upgrades?: Partial<Record<UpgradeId, number>>;
  resetUpgrades?: boolean;
  perks?: Partial<Record<PerkId, number>>;
  resetPerks?: boolean;
  hull?: number;
  shield?: number;
  energy?: number;
  debris?: number;
}

/** Configure l'équipement, les améliorations, les talents et les jauges du joueur. */
export function debugSetPlayerLoadout(state: GameState, opts: DebugPlayerLoadoutOptions): void {
  const pl = state.player;

  if (opts.ownedWeapons !== undefined) {
    pl.ownedWeapons = [...new Set(opts.ownedWeapons)];
  }
  if (opts.weapon !== undefined) {
    if (!pl.ownedWeapons.includes(opts.weapon)) {
      pl.ownedWeapons.push(opts.weapon);
    }
    pl.equippedWeapon = opts.weapon;
  }
  if (pl.ownedWeapons.length === 0) {
    pl.ownedWeapons.push('pulse_cannon');
  }
  if (!pl.ownedWeapons.includes(pl.equippedWeapon)) {
    pl.equippedWeapon = pl.ownedWeapons[0] ?? 'pulse_cannon';
  }

  if (opts.resetUpgrades) {
    for (const id of UPGRADE_ORDER) {
      pl.upgrades[id] = 0;
    }
  }
  if (opts.upgrades) {
    for (const id of UPGRADE_ORDER) {
      const level = opts.upgrades[id];
      if (level !== undefined) {
        pl.upgrades[id] = clamp(Math.floor(level), 0, UPGRADES[id].maxLevel);
      }
    }
  }

  if (opts.resetPerks) {
    pl.perks = {};
  }
  if (opts.perks) {
    for (const [id, stacks] of Object.entries(opts.perks) as Array<[PerkId, number | undefined]>) {
      if (stacks !== undefined) {
        const clamped = clamp(Math.floor(stacks), 0, PERKS[id].maxStacks);
        if (clamped <= 0) {
          delete pl.perks[id];
        } else {
          pl.perks[id] = clamped;
        }
      }
    }
  }

  pl.maxHull = getMaxHull(pl);
  pl.maxShield = getMaxShield(pl);
  pl.maxEnergy = getMaxEnergy(pl);
  pl.warpMaxCooldown = getWarpStats(pl).cooldown;
  pl.empMaxCooldown = getEmpStats(pl).cooldown;
  pl.warpCooldown = Math.min(pl.warpCooldown, pl.warpMaxCooldown);
  pl.empCooldown = Math.min(pl.empCooldown, pl.empMaxCooldown);

  const targetCount = pl.upgrades.drones + pl.bonuses.startingDrones + getPerkStacks(pl, 'free_drone');
  while (pl.drones.length < targetCount) {
    pl.drones.push({
      angle: (pl.drones.length * Math.PI * 2) / Math.max(1, targetCount),
      fireCooldown: 0.3,
      lastShotTarget: null,
      beamTimer: 0,
    });
  }
  if (pl.drones.length > targetCount) {
    pl.drones.length = targetCount;
  }

  pl.hull = clamp(opts.hull ?? pl.hull, 0, pl.maxHull);
  pl.shield = opts.shield !== undefined ? Math.max(0, opts.shield) : clamp(pl.shield, 0, pl.maxShield);
  pl.energy = clamp(opts.energy ?? pl.energy, 0, pl.maxEnergy);
  if (opts.debris !== undefined) {
    pl.debris = Math.max(0, opts.debris);
  }

  state.dockingStatus = evaluateDocking(pl, state.stations);
}
