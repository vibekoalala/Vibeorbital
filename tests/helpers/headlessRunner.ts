import assert from 'node:assert/strict';

import type { AudioSink } from '../../src/core/audio';
import type { VisualEffectEvent } from '../../src/core/effects';
import { SeededRng } from '../../src/core/rng';
import { tryTriggerEmpNova, tryTriggerWarpDash } from '../../src/game/abilities';
import { abandonActiveContract, acceptContract } from '../../src/game/contracts';
import {
  buyOrEquipWeapon,
  buyUpgrade,
  createGameState,
  dockAtNearestStation,
  extractAtDockedStation,
  onNewStarSystemSpawned,
  stepGameWorld,
  undockFromStation,
  type StepWorldOptions,
} from '../../src/game/gameWorld';
import { selectPerkChoice } from '../../src/game/perks';
import {
  deserializeWorldSnapshot,
  parseWorldSnapshotJson,
  serializeWorldSnapshot,
  type SerializeSnapshotOptions,
  type WorldSnapshot,
} from '../../src/game/snapshot';
import { buyCommodity, sellCommodity } from '../../src/game/trade';
import type {
  CommodityId,
  Contract,
  DifficultyId,
  GameState,
  PerkId,
  PlayerControlsState,
  PlayerShip,
  ShipClassId,
  ShipRunBonuses,
  ShipSkinId,
  UpgradeId,
  WeaponId,
} from '../../src/game/types';
import { pushTrailPoint, type CelestialBody, type Vec2 } from '../../src/simulation/body';
import { resolveCollisionsAndEscapes } from '../../src/simulation/collisions';
import { PHYSICS_TIME_SCALE } from '../../src/simulation/constants';
import {
  createGalaxy,
  DEFAULT_PHYSICS_CONFIG,
  DEFAULT_TARGET_OBJECT_COUNT,
  spawnNewStarSystem,
} from '../../src/simulation/initialState';
import { stepVelocityVerlet, type PhysicsConfig } from '../../src/simulation/physics';

export const FIXED_DT = 1 / 120;
const TRAIL_SAMPLE_INTERVAL = 8;
const RESPAWN_DELAY_SECONDS = 4.0;
const DEFAULT_INVARIANT_INTERVAL = 12;

function rollNextSystemMargin(rng: () => number): number {
  return 8 + Math.floor(rng() * 4);
}

// ---------------------------------------------------------------------------
// Spy AudioSink
// ---------------------------------------------------------------------------

export type AudioMethodName = keyof AudioSink;

export interface SpyAudioEvent {
  method: AudioMethodName;
  args: unknown[];
}

export interface SpyAudioSink extends AudioSink {
  readonly events: SpyAudioEvent[];
  count(method: AudioMethodName): number;
  has(method: AudioMethodName): boolean;
  getCalls(method: AudioMethodName): SpyAudioEvent[];
  clear(): void;
}

export function createSpyAudio(): SpyAudioSink {
  const events: SpyAudioEvent[] = [];
  const record =
    <M extends AudioMethodName>(method: M) =>
    (...args: Parameters<AudioSink[M]>): void => {
      events.push({ method, args: [...args] });
    };

  return {
    events,
    playShoot: record('playShoot'),
    playHit: record('playHit'),
    playShieldHit: record('playShieldHit'),
    playHullHit: record('playHullHit'),
    playExplosion: record('playExplosion'),
    playSupernova: record('playSupernova'),
    playPickup: record('playPickup'),
    playPowerup: record('playPowerup'),
    playWarp: record('playWarp'),
    playEmp: record('playEmp'),
    playSlingshot: record('playSlingshot'),
    playDock: record('playDock'),
    playBuy: record('playBuy'),
    playContractComplete: record('playContractComplete'),
    playDiscovery: record('playDiscovery'),
    playSniperWarn: record('playSniperWarn'),
    playGameOver: record('playGameOver'),
    playLevelUp: record('playLevelUp'),
    playExtract: record('playExtract'),
    count(method: AudioMethodName): number {
      let n = 0;
      for (let i = 0; i < events.length; i++) {
        if (events[i].method === method) n++;
      }
      return n;
    },
    has(method: AudioMethodName): boolean {
      for (let i = 0; i < events.length; i++) {
        if (events[i].method === method) return true;
      }
      return false;
    },
    getCalls(method: AudioMethodName): SpyAudioEvent[] {
      return events.filter((e) => e.method === method);
    },
    clear(): void {
      events.length = 0;
    },
  };
}

// ---------------------------------------------------------------------------
// World Invariant Checker
// ---------------------------------------------------------------------------

function assertFinite(value: number, label: string): void {
  assert.ok(
    typeof value === 'number' && Number.isFinite(value),
    `Invariant violation: ${label} must be finite, got ${String(value)}`,
  );
}

function assertVec2Finite(vec: Vec2, label: string): void {
  assertFinite(vec.x, `${label}.x`);
  assertFinite(vec.y, `${label}.y`);
}

function assertUniqueIds(items: readonly { id: string }[], label: string): Set<string> {
  const seen = new Set<string>();
  for (let i = 0; i < items.length; i++) {
    const id = items[i].id;
    assert.ok(
      typeof id === 'string' && id.length > 0,
      `Invariant violation: ${label}[${i}].id must be a non-empty string`,
    );
    assert.ok(!seen.has(id), `Invariant violation: duplicate id "${id}" in ${label}`);
    seen.add(id);
  }
  return seen;
}

/**
 * Verifies critical simulation invariants:
 * - No NaN / Infinity in coordinates, velocities, gauges, or timers
 * - Valid bounds (`0 <= hull <= maxHull`, `0 <= energy <= maxEnergy`, `shield >= 0`, `debris >= 0`)
 * - Unique IDs across every entity collection
 * - Zero orphan references to destroyed celestial bodies, stations, or active contract targets
 */
export function assertWorldInvariants(bodies: readonly CelestialBody[], state: GameState): void {
  // 1. Unique IDs & finiteness for celestial bodies
  const bodyIds = assertUniqueIds(bodies, 'bodies');
  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    const tag = `bodies[${i}](${b.id})`;
    assertVec2Finite(b.position, `${tag}.position`);
    assertVec2Finite(b.prevPosition, `${tag}.prevPosition`);
    assertVec2Finite(b.velocity, `${tag}.velocity`);
    assertVec2Finite(b.acceleration, `${tag}.acceleration`);
    assertFinite(b.mass, `${tag}.mass`);
    assertFinite(b.radius, `${tag}.radius`);
    assert.ok(b.mass > 0, `Invariant violation: ${tag}.mass must be > 0, got ${b.mass}`);
    assert.ok(b.radius > 0, `Invariant violation: ${tag}.radius must be > 0, got ${b.radius}`);
  }

  // 2. Global GameState scalars
  assertFinite(state.threatLevel, 'state.threatLevel');
  assertFinite(state.nextEventTimer, 'state.nextEventTimer');
  assertFinite(state.solarStormTimer, 'state.solarStormTimer');
  assertFinite(state.nextWaveTimer, 'state.nextWaveTimer');
  assertFinite(state.waveCount, 'state.waveCount');
  assertFinite(state.nextEntityId, 'state.nextEntityId');
  assertFinite(state.pendingShake, 'state.pendingShake');

  // 3. Player invariants
  const p = state.player;
  assertVec2Finite(p.position, 'player.position');
  assertVec2Finite(p.prevPosition, 'player.prevPosition');
  assertVec2Finite(p.velocity, 'player.velocity');
  assertFinite(p.angle, 'player.angle');
  assertFinite(p.radius, 'player.radius');
  assertFinite(p.hull, 'player.hull');
  assertFinite(p.maxHull, 'player.maxHull');
  assertFinite(p.shield, 'player.shield');
  assertFinite(p.maxShield, 'player.maxShield');
  assertFinite(p.energy, 'player.energy');
  assertFinite(p.maxEnergy, 'player.maxEnergy');
  assertFinite(p.debris, 'player.debris');
  assertFinite(p.totalDebrisCollected, 'player.totalDebrisCollected');
  assertFinite(p.score, 'player.score');
  assertFinite(p.xp, 'player.xp');
  assertFinite(p.xpToNextLevel, 'player.xpToNextLevel');
  assertFinite(p.level, 'player.level');
  assertFinite(p.warpCooldown, 'player.warpCooldown');
  assertFinite(p.empCooldown, 'player.empCooldown');
  assertFinite(p.fireCooldown, 'player.fireCooldown');
  assertFinite(p.survivalTimeSec, 'player.survivalTimeSec');

  assert.ok(p.maxHull > 0, `Invariant violation: player.maxHull must be > 0, got ${p.maxHull}`);
  assert.ok(
    p.hull >= 0 && p.hull <= p.maxHull + 1e-6,
    `Invariant violation: player.hull (${p.hull}) out of bounds [0, ${p.maxHull}]`,
  );
  assert.ok(p.maxShield >= 0, `Invariant violation: player.maxShield must be >= 0, got ${p.maxShield}`);
  assert.ok(p.shield >= 0, `Invariant violation: player.shield must be >= 0, got ${p.shield}`);
  assert.ok(p.maxEnergy > 0, `Invariant violation: player.maxEnergy must be > 0, got ${p.maxEnergy}`);
  assert.ok(
    p.energy >= 0 && p.energy <= p.maxEnergy + 1e-6,
    `Invariant violation: player.energy (${p.energy}) out of bounds [0, ${p.maxEnergy}]`,
  );
  assert.ok(p.debris >= 0, `Invariant violation: player.debris must be >= 0, got ${p.debris}`);
  assert.ok(
    p.totalDebrisCollected >= 0,
    `Invariant violation: player.totalDebrisCollected must be >= 0, got ${p.totalDebrisCollected}`,
  );
  assert.ok(p.score >= 0, `Invariant violation: player.score must be >= 0, got ${p.score}`);
  assert.ok(p.xp >= 0, `Invariant violation: player.xp must be >= 0, got ${p.xp}`);
  assert.ok(p.level >= 1, `Invariant violation: player.level must be >= 1, got ${p.level}`);
  assert.ok(p.totalKills >= 0, `Invariant violation: player.totalKills must be >= 0, got ${p.totalKills}`);
  assert.ok(
    p.ownedWeapons.includes(p.equippedWeapon),
    `Invariant violation: player.equippedWeapon "${p.equippedWeapon}" not in ownedWeapons`,
  );
  for (const [commodity, qty] of Object.entries(p.cargo)) {
    assertFinite(qty, `player.cargo.${commodity}`);
    assert.ok(qty >= 0, `Invariant violation: player.cargo.${commodity} must be >= 0, got ${qty}`);
  }

  // 4. Stations: unique IDs, valid numbers, no orphan hostPlanetId
  const stationIds = assertUniqueIds(state.stations, 'stations');
  for (let i = 0; i < state.stations.length; i++) {
    const st = state.stations[i];
    const tag = `stations[${i}](${st.id})`;
    assertVec2Finite(st.position, `${tag}.position`);
    assertVec2Finite(st.prevPosition, `${tag}.prevPosition`);
    assertVec2Finite(st.velocity, `${tag}.velocity`);
    assertFinite(st.radius, `${tag}.radius`);
    assertFinite(st.orbitRadius, `${tag}.orbitRadius`);
    assertFinite(st.orbitAngle, `${tag}.orbitAngle`);
    assertFinite(st.rotation, `${tag}.rotation`);
    if (st.hostPlanetId !== '') {
      assert.ok(
        bodyIds.has(st.hostPlanetId),
        `Invariant violation: ${tag}.hostPlanetId "${st.hostPlanetId}" references a missing body`,
      );
    }
    for (const [cid, entry] of Object.entries(st.market)) {
      assertFinite(entry.buyPrice, `${tag}.market.${cid}.buyPrice`);
      assertFinite(entry.sellPrice, `${tag}.market.${cid}.sellPrice`);
      assertFinite(entry.stock, `${tag}.market.${cid}.stock`);
      assert.ok(
        entry.stock >= 0 && entry.stock <= entry.maxStock,
        `Invariant violation: ${tag}.market.${cid}.stock (${entry.stock}) out of [0, ${entry.maxStock}]`,
      );
      assert.ok(entry.buyPrice > 0, `Invariant violation: ${tag}.market.${cid}.buyPrice must be > 0`);
      assert.ok(entry.sellPrice > 0, `Invariant violation: ${tag}.market.${cid}.sellPrice must be > 0`);
    }
  }

  // 5. Enemies: unique IDs, valid HP/kinematics, no orphan anchorBodyId / evadeBodyId
  const enemyIds = assertUniqueIds(state.enemies, 'enemies');
  for (let i = 0; i < state.enemies.length; i++) {
    const e = state.enemies[i];
    const tag = `enemies[${i}](${e.id})`;
    assertVec2Finite(e.position, `${tag}.position`);
    assertVec2Finite(e.prevPosition, `${tag}.prevPosition`);
    assertVec2Finite(e.velocity, `${tag}.velocity`);
    assertFinite(e.angle, `${tag}.angle`);
    assertFinite(e.radius, `${tag}.radius`);
    assertFinite(e.hp, `${tag}.hp`);
    assertFinite(e.maxHp, `${tag}.maxHp`);
    assertFinite(e.sensorClarity, `${tag}.sensorClarity`);
    assert.ok(e.hp > 0 && e.hp <= e.maxHp + 1e-6, `Invariant violation: ${tag}.hp (${e.hp}) out of (0, ${e.maxHp}]`);
    assert.ok(
      e.sensorClarity >= 0 && e.sensorClarity <= 1 + 1e-6,
      `Invariant violation: ${tag}.sensorClarity (${e.sensorClarity}) out of [0, 1]`,
    );
    if (e.anchorBodyId !== null) {
      assert.ok(
        bodyIds.has(e.anchorBodyId),
        `Invariant violation: ${tag}.anchorBodyId "${e.anchorBodyId}" references a missing body`,
      );
    }
    if (e.role === 'guardian') {
      assert.ok(
        e.anchorBodyId !== null && bodyIds.has(e.anchorBodyId),
        `Invariant violation: guardian ${tag} has no valid anchorBodyId`,
      );
    }
    if (e.evadeBodyId !== null) {
      assert.ok(
        bodyIds.has(e.evadeBodyId),
        `Invariant violation: ${tag}.evadeBodyId "${e.evadeBodyId}" references a missing body`,
      );
    }
  }

  // 6. Asteroids, Wormholes, Powerups, Projectiles, Debris
  assertUniqueIds(state.asteroids, 'asteroids');
  for (let i = 0; i < state.asteroids.length; i++) {
    const a = state.asteroids[i];
    const tag = `asteroids[${i}](${a.id})`;
    assertVec2Finite(a.position, `${tag}.position`);
    assertVec2Finite(a.velocity, `${tag}.velocity`);
    assertFinite(a.hp, `${tag}.hp`);
    assertFinite(a.maxHp, `${tag}.maxHp`);
    assert.ok(a.hp > 0 && a.hp <= a.maxHp + 1e-6, `Invariant violation: ${tag}.hp out of bounds`);
    assert.ok(a.debrisValue >= 0, `Invariant violation: ${tag}.debrisValue must be >= 0`);
  }

  assertUniqueIds(state.wormholes, 'wormholes');
  for (let i = 0; i < state.wormholes.length; i++) {
    const w = state.wormholes[i];
    assertVec2Finite(w.position, `wormholes[${i}].position`);
    assertVec2Finite(w.velocity, `wormholes[${i}].velocity`);
    assertFinite(w.radius, `wormholes[${i}].radius`);
  }

  assertUniqueIds(state.powerups, 'powerups');
  for (let i = 0; i < state.powerups.length; i++) {
    const pu = state.powerups[i];
    assertVec2Finite(pu.position, `powerups[${i}].position`);
    assertVec2Finite(pu.velocity, `powerups[${i}].velocity`);
    assertFinite(pu.age, `powerups[${i}].age`);
  }

  assertUniqueIds(state.projectiles, 'projectiles');
  for (let i = 0; i < state.projectiles.length; i++) {
    const pr = state.projectiles[i];
    const tag = `projectiles[${i}](${pr.id})`;
    assertVec2Finite(pr.position, `${tag}.position`);
    assertVec2Finite(pr.velocity, `${tag}.velocity`);
    assertFinite(pr.damage, `${tag}.damage`);
    assertFinite(pr.age, `${tag}.age`);
    assertFinite(pr.maxAge, `${tag}.maxAge`);
  }

  assertUniqueIds(state.debris, 'debris');
  for (let i = 0; i < state.debris.length; i++) {
    const d = state.debris[i];
    const tag = `debris[${i}](${d.id})`;
    assertVec2Finite(d.position, `${tag}.position`);
    assertVec2Finite(d.velocity, `${tag}.velocity`);
    assertFinite(d.value, `${tag}.value`);
    assert.ok(d.value > 0, `Invariant violation: ${tag}.value must be > 0, got ${d.value}`);
  }

  // 7. Cross-entity references (docking, slingshot cooldowns, active contract)
  if (p.dockedStationId !== null) {
    assert.ok(
      stationIds.has(p.dockedStationId),
      `Invariant violation: player.dockedStationId "${p.dockedStationId}" references a missing station`,
    );
  }
  if (state.dockingStatus !== null) {
    assert.ok(
      stationIds.has(state.dockingStatus.station.id) &&
        state.stations.includes(state.dockingStatus.station),
      `Invariant violation: dockingStatus.station "${state.dockingStatus.station.id}" is orphaned`,
    );
  }
  for (const [bodyId, cd] of state.slingshotCooldownByBody.entries()) {
    assert.ok(
      bodyIds.has(bodyId),
      `Invariant violation: slingshotCooldownByBody contains missing body "${bodyId}"`,
    );
    assertFinite(cd, `slingshotCooldownByBody[${bodyId}]`);
    assert.ok(cd > 0, `Invariant violation: slingshotCooldownByBody[${bodyId}] must be > 0`);
  }
  if (state.activeContract && !state.activeContract.completed) {
    const c = state.activeContract;
    if (c.type === 'delivery' && c.targetStationId) {
      assert.ok(
        stationIds.has(c.targetStationId),
        `Invariant violation: active delivery contract targetStationId "${c.targetStationId}" is missing`,
      );
    }
    if (c.type === 'stellar_scan' && c.targetBodyId) {
      assert.ok(
        bodyIds.has(c.targetBodyId),
        `Invariant violation: active stellar_scan contract targetBodyId "${c.targetBodyId}" is missing`,
      );
    }
    if (c.type === 'bounty' && c.targetEnemyId && !c.targetDefeated) {
      assert.ok(
        enemyIds.has(c.targetEnemyId),
        `Invariant violation: active bounty contract targetEnemyId "${c.targetEnemyId}" is missing`,
      );
    }
  }
}

// ---------------------------------------------------------------------------
// Mini-pilot helpers
// ---------------------------------------------------------------------------

export function createNeutralControls(): PlayerControlsState {
  return {
    up: false,
    down: false,
    left: false,
    right: false,
    boost: false,
    brake: false,
    firing: false,
    aimWorldX: 0,
    aimWorldY: 0,
  };
}

export interface AimTarget {
  aimWorldX: number;
  aimWorldY: number;
  aimAngle: number;
}

/** Computes world aim coordinates and direct angle from the player ship to `targetPos`. */
export function aimAt(
  player: PlayerShip,
  targetPos: Vec2,
  targetVelocity?: Vec2,
  projectileSpeed?: number,
): AimTarget {
  let aimX = targetPos.x;
  let aimY = targetPos.y;
  if (targetVelocity && projectileSpeed && projectileSpeed > 0) {
    const dx0 = targetPos.x - player.position.x;
    const dy0 = targetPos.y - player.position.y;
    const dist = Math.hypot(dx0, dy0);
    const tFlight = Math.min(2.0, dist / projectileSpeed);
    aimX += (targetVelocity.x - player.velocity.x) * tFlight;
    aimY += (targetVelocity.y - player.velocity.y) * tFlight;
  }
  const dx = aimX - player.position.x;
  const dy = aimY - player.position.y;
  return {
    aimWorldX: aimX,
    aimWorldY: aimY,
    aimAngle: Math.atan2(dy, dx),
  };
}

export interface ControlsTowardOptions {
  fire?: boolean;
  boost?: boolean;
  brake?: boolean;
  /** Whether to thrust forward toward the target (default: `!brake`). */
  thrust?: boolean;
  /** Stop thrusting forward when within this distance of `targetPos` (default: 0). */
  stopDistance?: number;
  /** Optional target velocity + projectile speed for linear lead aiming. */
  targetVelocity?: Vec2;
  projectileSpeed?: number;
}

/** Builds a `PlayerControlsState` aiming at `targetPos` and optionally thrusting/firing/boosting/braking. */
export function controlsToward(
  player: PlayerShip,
  targetPos: Vec2,
  options: ControlsTowardOptions = {},
): PlayerControlsState {
  const aim = aimAt(player, targetPos, options.targetVelocity, options.projectileSpeed);
  const brake = Boolean(options.brake);
  const stopDist = options.stopDistance ?? 0;
  const dist = Math.hypot(targetPos.x - player.position.x, targetPos.y - player.position.y);
  const shouldThrust = (options.thrust ?? !brake) && dist > stopDist;

  return {
    up: shouldThrust,
    down: false,
    left: false,
    right: false,
    boost: shouldThrust && Boolean(options.boost),
    brake,
    firing: Boolean(options.fire),
    aimWorldX: aim.aimWorldX,
    aimWorldY: aim.aimWorldY,
  };
}

// ---------------------------------------------------------------------------
// Headless Simulation Runner
// ---------------------------------------------------------------------------

export type ControlsProvider =
  | Partial<PlayerControlsState>
  | ((run: HeadlessRun, tickIndex: number) => Partial<PlayerControlsState>);

export interface CreateHeadlessRunOptions {
  seed?: number | string;
  difficulty?: DifficultyId;
  shipClass?: ShipClassId;
  shipSkin?: ShipSkinId;
  preferInvincible?: boolean;
  bonuses?: ShipRunBonuses;
  stepOptions?: StepWorldOptions;
  snapshot?: WorldSnapshot | string;
  /** Run `assertWorldInvariants` every N ticks and at end of step calls (default: 12; 0 disables). */
  checkInvariantsEvery?: number;
}

export interface HeadlessRunSummary {
  seed: number | string;
  simTime: number;
  stepCounter: number;
  player: {
    position: Vec2;
    velocity: Vec2;
    angle: number;
    hull: number;
    maxHull: number;
    shield: number;
    maxShield: number;
    energy: number;
    maxEnergy: number;
    debris: number;
    totalDebrisCollected: number;
    score: number;
    xp: number;
    xpToNextLevel: number;
    level: number;
    totalKills: number;
    eliteKills: number;
    bossKills: number;
    equippedWeapon: WeaponId;
    ownedWeapons: WeaponId[];
    upgrades: Record<UpgradeId, number>;
    perks: Partial<Record<PerkId, number>>;
    pendingPerkChoices: PerkId[];
    cargo: Record<CommodityId, number>;
    dockedStationId: string | null;
    gameOver: boolean;
    runEndReason: PlayerShip['runEndReason'];
    warpCooldown: number;
    empCooldown: number;
  };
  entities: {
    bodies: number;
    stations: number;
    enemies: number;
    asteroids: number;
    wormholes: number;
    powerups: number;
    projectiles: number;
    debris: number;
  };
  contracts: {
    active: {
      id: string;
      type: Contract['type'];
      title: string;
      reward: number;
      completed: boolean;
    } | null;
    completedCount: number;
  };
  world: {
    difficulty: DifficultyId;
    threatLevel: number;
    waveCount: number;
    shopOpen: boolean;
    perkModalOpen: boolean;
    discoveredSystemsCount: number;
  };
}

export interface StepUntilResult {
  ticks: number;
  elapsedSeconds: number;
}

export interface HeadlessRun {
  seed: number | string;
  readonly physics: PhysicsConfig;
  bodies: CelestialBody[];
  state: GameState;
  simTime: number;
  stepCounter: number;
  respawnTimer: number;
  plannedNextSystemSize: number;
  worldRng: SeededRng;
  simRng: SeededRng;
  readonly audio: SpyAudioSink;
  stepOptions?: StepWorldOptions;
  lastEffects: VisualEffectEvent[];

  stepTicks(count: number, controlsOrFn?: ControlsProvider): void;
  stepSeconds(sec: number, controlsOrFn?: ControlsProvider): void;
  stepUntil(
    predicate: (run: HeadlessRun) => boolean,
    maxSeconds: number,
    controlsOrFn?: ControlsProvider,
  ): StepUntilResult;
  snapshot(options?: SerializeSnapshotOptions): WorldSnapshot;
  restore(snapshot: WorldSnapshot | string): void;
  summarize(): HeadlessRunSummary;
  assertInvariants(): void;

  // Convenience gameplay actions wired to internal simRng and spyAudio
  dock(): boolean;
  undock(): void;
  extract(): boolean;
  buyUpgrade(id: UpgradeId): boolean;
  buyOrEquipWeapon(id: WeaponId): boolean;
  buyCommodity(id: CommodityId, qty: number): number;
  sellCommodity(id: CommodityId, qty: number): number;
  acceptContract(contract: Contract): boolean;
  abandonContract(): void;
  pickPerk(id: PerkId): boolean;
  triggerEmp(): boolean;
  triggerWarp(aimX: number, aimY: number): boolean;
}

function resolveControls(
  run: HeadlessRun,
  tickIndex: number,
  controlsOrFn?: ControlsProvider,
): PlayerControlsState {
  if (!controlsOrFn) {
    return createNeutralControls();
  }
  const partial = typeof controlsOrFn === 'function' ? controlsOrFn(run, tickIndex) : controlsOrFn;
  return {
    ...createNeutralControls(),
    ...partial,
  };
}

/**
 * Creates a deterministic headless simulation harness matching `src/main.ts`'s fixed-timestep loop
 * (`FIXED_DT = 1 / 120`: Velocity-Verlet -> collisions/escapes -> `stepGameWorld` -> star-system auto-respawn -> trail sampling).
 */
export function createHeadlessRun(options: CreateHeadlessRunOptions = {}): HeadlessRun {
  const physics: PhysicsConfig = {
    G: DEFAULT_PHYSICS_CONFIG.G,
    softening: DEFAULT_PHYSICS_CONFIG.softening,
  };
  const audio = createSpyAudio();
  const checkEvery = options.checkInvariantsEvery ?? DEFAULT_INVARIANT_INTERVAL;

  let seed: number | string = options.seed ?? 1337;
  let worldRng: SeededRng;
  let simRng: SeededRng;
  let bodies: CelestialBody[];
  let state: GameState;
  let simTime = 0;
  let stepCounter = 0;
  let respawnTimer = 0;
  let plannedNextSystemSize = 8;

  if (options.snapshot !== undefined) {
    const restored =
      typeof options.snapshot === 'string'
        ? parseWorldSnapshotJson(options.snapshot)
        : deserializeWorldSnapshot(options.snapshot);
    seed = restored.seed;
    const runRng = new SeededRng(seed);
    worldRng = runRng.fork('world');
    worldRng.setState(restored.rngStates.world);
    simRng = runRng.fork('sim');
    simRng.setState(restored.rngStates.sim);
    bodies = restored.bodies;
    state = restored.gameState;
    simTime = restored.simTime;
    stepCounter = restored.stepCounter;
    respawnTimer = restored.respawnTimer;
    plannedNextSystemSize = restored.plannedNextSystemSize;
  } else {
    const runRng = new SeededRng(seed);
    const galaxyRng = runRng.fork('galaxy');
    worldRng = runRng.fork('world');
    simRng = runRng.fork('sim');

    bodies = createGalaxy({
      targetObjectCount: DEFAULT_TARGET_OBJECT_COUNT,
      physics,
      rng: galaxyRng.next,
    });
    for (let i = 0; i < bodies.length; i++) {
      pushTrailPoint(bodies[i].trail, bodies[i].position.x, bodies[i].position.y);
    }

    state = createGameState(bodies, physics, {
      preferInvincible: options.preferInvincible ?? false,
      shipClass: options.shipClass ?? 'vanguard',
      shipSkin: options.shipSkin ?? 'classic',
      difficulty: options.difficulty ?? 'standard',
      bonuses: options.bonuses,
      rng: worldRng.next,
    });
    plannedNextSystemSize = rollNextSystemMargin(worldRng.next);
  }

  const run: HeadlessRun = {
    seed,
    physics,
    bodies,
    state,
    simTime,
    stepCounter,
    respawnTimer,
    plannedNextSystemSize,
    worldRng,
    simRng,
    audio,
    stepOptions: options.stepOptions,
    lastEffects: [],

    assertInvariants(): void {
      assertWorldInvariants(run.bodies, run.state);
    },

    stepTicks(count: number, controlsOrFn?: ControlsProvider): void {
      const total = Math.max(0, Math.floor(count));
      const physDt = FIXED_DT * PHYSICS_TIME_SCALE;

      for (let i = 0; i < total; i++) {
        const controls = resolveControls(run, i, controlsOrFn);
        stepOneTick(controls, physDt);
        if (checkEvery > 0 && run.stepCounter % checkEvery === 0) {
          assertWorldInvariants(run.bodies, run.state);
        }
      }

      if (checkEvery > 0 && total > 0) {
        assertWorldInvariants(run.bodies, run.state);
      }
    },

    stepSeconds(sec: number, controlsOrFn?: ControlsProvider): void {
      const ticks = Math.max(0, Math.round(sec / FIXED_DT));
      run.stepTicks(ticks, controlsOrFn);
    },

    stepUntil(
      predicate: (currentRun: HeadlessRun) => boolean,
      maxSeconds: number,
      controlsOrFn?: ControlsProvider,
    ): StepUntilResult {
      if (predicate(run)) {
        if (checkEvery > 0) {
          assertWorldInvariants(run.bodies, run.state);
        }
        return { ticks: 0, elapsedSeconds: 0 };
      }

      const maxTicks = Math.max(0, Math.round(maxSeconds / FIXED_DT));
      const physDt = FIXED_DT * PHYSICS_TIME_SCALE;

      for (let i = 0; i < maxTicks; i++) {
        const controls = resolveControls(run, i, controlsOrFn);
        stepOneTick(controls, physDt);

        if (checkEvery > 0 && run.stepCounter % checkEvery === 0) {
          assertWorldInvariants(run.bodies, run.state);
        }

        if (predicate(run)) {
          if (checkEvery > 0) {
            assertWorldInvariants(run.bodies, run.state);
          }
          const ticks = i + 1;
          return { ticks, elapsedSeconds: ticks * FIXED_DT };
        }
      }

      if (checkEvery > 0) {
        assertWorldInvariants(run.bodies, run.state);
      }

      throw new Error(
        `HeadlessRun.stepUntil timed out after ${maxSeconds}s (${maxTicks} ticks).\n` +
          `State summary:\n${JSON.stringify(run.summarize(), null, 2)}`,
      );
    },

    snapshot(snapOptions?: SerializeSnapshotOptions): WorldSnapshot {
      return serializeWorldSnapshot(
        {
          seed: run.seed,
          rngStates: {
            world: run.worldRng.getState(),
            sim: run.simRng.getState(),
          },
          simTime: run.simTime,
          stepCounter: run.stepCounter,
          respawnTimer: run.respawnTimer,
          plannedNextSystemSize: run.plannedNextSystemSize,
          bodies: run.bodies,
          gameState: run.state,
        },
        snapOptions,
      );
    },

    restore(snapshot: WorldSnapshot | string): void {
      const restored =
        typeof snapshot === 'string'
          ? parseWorldSnapshotJson(snapshot)
          : deserializeWorldSnapshot(snapshot);

      run.seed = restored.seed;
      const runRng = new SeededRng(restored.seed);
      run.worldRng = runRng.fork('world');
      run.worldRng.setState(restored.rngStates.world);
      run.simRng = runRng.fork('sim');
      run.simRng.setState(restored.rngStates.sim);

      run.bodies = restored.bodies;
      run.state = restored.gameState;
      run.simTime = restored.simTime;
      run.stepCounter = restored.stepCounter;
      run.respawnTimer = restored.respawnTimer;
      run.plannedNextSystemSize = restored.plannedNextSystemSize;
      run.lastEffects = [];

      if (checkEvery > 0) {
        assertWorldInvariants(run.bodies, run.state);
      }
    },

    summarize(): HeadlessRunSummary {
      const p = run.state.player;
      const c = run.state.activeContract;
      return {
        seed: run.seed,
        simTime: Number(run.simTime.toFixed(6)),
        stepCounter: run.stepCounter,
        player: {
          position: { x: p.position.x, y: p.position.y },
          velocity: { x: p.velocity.x, y: p.velocity.y },
          angle: p.angle,
          hull: p.hull,
          maxHull: p.maxHull,
          shield: p.shield,
          maxShield: p.maxShield,
          energy: p.energy,
          maxEnergy: p.maxEnergy,
          debris: p.debris,
          totalDebrisCollected: p.totalDebrisCollected,
          score: p.score,
          xp: p.xp,
          xpToNextLevel: p.xpToNextLevel,
          level: p.level,
          totalKills: p.totalKills,
          eliteKills: p.eliteKills,
          bossKills: p.bossKills,
          equippedWeapon: p.equippedWeapon,
          ownedWeapons: [...p.ownedWeapons],
          upgrades: { ...p.upgrades },
          perks: { ...p.perks },
          pendingPerkChoices: [...p.pendingPerkChoices],
          cargo: { ...p.cargo },
          dockedStationId: p.dockedStationId,
          gameOver: p.gameOver,
          runEndReason: p.runEndReason,
          warpCooldown: p.warpCooldown,
          empCooldown: p.empCooldown,
        },
        entities: {
          bodies: run.bodies.length,
          stations: run.state.stations.length,
          enemies: run.state.enemies.length,
          asteroids: run.state.asteroids.length,
          wormholes: run.state.wormholes.length,
          powerups: run.state.powerups.length,
          projectiles: run.state.projectiles.length,
          debris: run.state.debris.length,
        },
        contracts: {
          active: c
            ? {
                id: c.id,
                type: c.type,
                title: c.title,
                reward: c.reward,
                completed: c.completed,
              }
            : null,
          completedCount: p.contractsCompleted,
        },
        world: {
          difficulty: run.state.difficulty,
          threatLevel: run.state.threatLevel,
          waveCount: run.state.waveCount,
          shopOpen: run.state.shopOpen,
          perkModalOpen: run.state.perkModalOpen,
          discoveredSystemsCount: run.state.discoveredSystems.size,
        },
      };
    },

    dock(): boolean {
      const fx: VisualEffectEvent[] = [];
      const ok = dockAtNearestStation(run.state, run.bodies, fx, run.audio, run.simRng.next);
      if (fx.length > 0) run.lastEffects = fx;
      return ok;
    },

    undock(): void {
      undockFromStation(run.state);
    },

    extract(): boolean {
      return extractAtDockedStation(run.state, run.audio);
    },

    buyUpgrade(id: UpgradeId): boolean {
      return buyUpgrade(run.state, id, run.audio);
    },

    buyOrEquipWeapon(id: WeaponId): boolean {
      return buyOrEquipWeapon(run.state, id, run.audio);
    },

    buyCommodity(id: CommodityId, qty: number): number {
      const st = run.state.player.dockedStationId
        ? run.state.stations.find((s) => s.id === run.state.player.dockedStationId)
        : undefined;
      if (!st) return 0;
      return buyCommodity(run.state, st, id, qty, run.audio);
    },

    sellCommodity(id: CommodityId, qty: number): number {
      const st = run.state.player.dockedStationId
        ? run.state.stations.find((s) => s.id === run.state.player.dockedStationId)
        : undefined;
      if (!st) return 0;
      return sellCommodity(run.state, st, id, qty, run.audio);
    },

    acceptContract(contract: Contract): boolean {
      return acceptContract(
        run.state,
        contract,
        run.bodies,
        run.physics,
        run.audio,
        run.simRng.next,
      );
    },

    abandonContract(): void {
      abandonActiveContract(run.state);
    },

    pickPerk(id: PerkId): boolean {
      return selectPerkChoice(run.state, id, run.audio, run.simRng.next);
    },

    triggerEmp(): boolean {
      const fx: VisualEffectEvent[] = [];
      const ok = tryTriggerEmpNova(run.state, {
        effects: fx,
        audio: run.audio,
        rng: run.simRng.next,
      });
      if (fx.length > 0) run.lastEffects = fx;
      return ok;
    },

    triggerWarp(aimX: number, aimY: number): boolean {
      const fx: VisualEffectEvent[] = [];
      const ok = tryTriggerWarpDash(run.state, aimX, aimY, run.bodies, {
        effects: fx,
        audio: run.audio,
        rng: run.simRng.next,
      });
      if (fx.length > 0) run.lastEffects = fx;
      return ok;
    },
  };

  function stepOneTick(controls: PlayerControlsState, physDt: number): void {
    stepVelocityVerlet(run.bodies, physDt, run.physics);

    const colResult = resolveCollisionsAndEscapes(run.bodies, run.physics);
    if (colResult.supernovasCount > 0) {
      for (let i = 0; i < colResult.effects.length; i++) {
        const ev = colResult.effects[i];
        if (ev.kind === 'supernova') {
          const dist = Math.hypot(
            ev.x - run.state.player.position.x,
            ev.y - run.state.player.position.y,
          );
          run.audio.playSupernova(dist);
        }
      }
    }

    const gameFx = stepGameWorld(
      run.state,
      controls,
      run.bodies,
      colResult.destroyedIds,
      FIXED_DT,
      physDt,
      run.physics,
      run.audio,
      run.simRng.next,
      run.stepOptions,
    );
    run.state.pendingShake = 0;

    // Emergent auto-respawn when body deficit allows a new star system.
    const deficit = DEFAULT_TARGET_OBJECT_COUNT - run.bodies.length;
    if (deficit >= run.plannedNextSystemSize) {
      run.respawnTimer += FIXED_DT;
      if (run.respawnTimer >= RESPAWN_DELAY_SECONDS) {
        const spawned = spawnNewStarSystem(
          run.bodies,
          run.physics,
          run.simTime,
          run.worldRng.next,
        );
        for (let i = 0; i < spawned.spawnedBodies.length; i++) {
          const sb = spawned.spawnedBodies[i];
          pushTrailPoint(sb.trail, sb.position.x, sb.position.y);
        }
        onNewStarSystemSpawned(
          run.state,
          spawned.spawnedBodies,
          run.bodies,
          run.physics,
          run.worldRng.next,
        );
        run.respawnTimer = 0;
        run.plannedNextSystemSize = rollNextSystemMargin(run.worldRng.next);
      }
    } else {
      run.respawnTimer = 0;
    }

    run.simTime += FIXED_DT;
    run.stepCounter++;

    if (run.stepCounter % TRAIL_SAMPLE_INTERVAL === 0) {
      for (let i = 0; i < run.bodies.length; i++) {
        const b = run.bodies[i];
        pushTrailPoint(b.trail, b.position.x, b.position.y);
      }
      if (!run.state.player.gameOver) {
        pushTrailPoint(
          run.state.player.trail,
          run.state.player.position.x,
          run.state.player.position.y,
        );
      }
    }

    if (colResult.effects.length > 0 && gameFx.length > 0) {
      run.lastEffects = [...colResult.effects, ...gameFx];
    } else if (gameFx.length > 0) {
      run.lastEffects = gameFx;
    } else if (colResult.effects.length > 0) {
      run.lastEffects = [...colResult.effects];
    } else {
      run.lastEffects = [];
    }
  }

  if (checkEvery > 0) {
    assertWorldInvariants(run.bodies, run.state);
  }

  return run;
}
