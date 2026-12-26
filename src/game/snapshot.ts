import { createTrailBuffer, type CelestialBody, type TrailBuffer } from '../simulation/body';
import { evaluateDocking } from './stations';
import type { GameState, PlayerShip, Projectile } from './types';

export const WORLD_SNAPSHOT_VERSION = 1;

export interface SerializedTrailBuffer {
  capacity: number;
  head: number;
  count: number;
  xs: number[];
  ys: number[];
}

export interface SnapshotRngStates {
  world: number;
  sim: number;
  [stream: string]: number;
}

export type SerializedCelestialBody = Omit<CelestialBody, 'trail'> & {
  trail: SerializedTrailBuffer;
};

export type SerializedProjectile = Omit<Projectile, 'hitEnemyIds' | 'trail'> & {
  hitEnemyIds: string[];
  trail: SerializedTrailBuffer;
};

export type SerializedPlayerShip = Omit<PlayerShip, 'trail'> & {
  trail: SerializedTrailBuffer;
};

export type SerializedGameState = Omit<
  GameState,
  | 'player'
  | 'projectiles'
  | 'dockingStatus'
  | 'discoveredSystems'
  | 'populatedGuardianSystems'
  | 'slingshotCooldownByBody'
> & {
  player: SerializedPlayerShip;
  projectiles: SerializedProjectile[];
  discoveredSystems: string[];
  populatedGuardianSystems: string[];
  slingshotCooldownByBody: [string, number][];
};

export interface WorldSnapshot {
  version: number;
  seed: number | string;
  rngStates: SnapshotRngStates;
  simTime: number;
  stepCounter: number;
  respawnTimer: number;
  plannedNextSystemSize: number;
  bodies: SerializedCelestialBody[];
  gameState: SerializedGameState;
}

export interface WorldSnapshotInput {
  seed: number | string;
  rngStates: SnapshotRngStates;
  simTime: number;
  stepCounter: number;
  respawnTimer: number;
  plannedNextSystemSize: number;
  bodies: readonly CelestialBody[];
  gameState: GameState;
}

export interface SerializeSnapshotOptions {
  /** Include Float64Array trail history (default: true). */
  includeTrails?: boolean;
}

export interface DeserializedWorldSnapshot {
  version: number;
  seed: number | string;
  rngStates: SnapshotRngStates;
  simTime: number;
  stepCounter: number;
  respawnTimer: number;
  plannedNextSystemSize: number;
  bodies: CelestialBody[];
  gameState: GameState;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Deep-clones plain JSON-compatible data (objects, arrays, primitives),
 * omitting object properties whose value is `undefined` so serialized
 * snapshots stay identical across `JSON.parse(JSON.stringify(...))`.
 */
function clonePlain<T>(value: T): T {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => clonePlain(item)) as unknown as T;
  }
  const out: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (entry !== undefined) {
      out[key] = clonePlain(entry);
    }
  }
  return out as T;
}

function serializeTrailBuffer(
  trail: TrailBuffer,
  includeTrails: boolean,
): SerializedTrailBuffer {
  if (!includeTrails || trail.count === 0) {
    return {
      capacity: trail.capacity,
      head: 0,
      count: 0,
      xs: [],
      ys: [],
    };
  }
  if (trail.head === trail.count) {
    return {
      capacity: trail.capacity,
      head: trail.head,
      count: trail.count,
      xs: Array.from(trail.xs.subarray(0, trail.count)),
      ys: Array.from(trail.ys.subarray(0, trail.count)),
    };
  }
  return {
    capacity: trail.capacity,
    head: trail.head,
    count: trail.count,
    xs: Array.from(trail.xs),
    ys: Array.from(trail.ys),
  };
}

function deserializeTrailBuffer(raw: unknown, label: string): TrailBuffer {
  if (!isPlainObject(raw)) {
    throw new Error(`Invalid snapshot trail buffer at ${label}: expected object`);
  }
  const { capacity, head, count, xs, ys } = raw;
  if (
    typeof capacity !== 'number' ||
    !Number.isInteger(capacity) ||
    capacity < 2
  ) {
    throw new Error(`Invalid snapshot trail capacity at ${label}: expected integer >= 2`);
  }
  if (
    typeof count !== 'number' ||
    !Number.isInteger(count) ||
    count < 0 ||
    count > capacity
  ) {
    throw new Error(`Invalid snapshot trail count at ${label}: expected integer in [0, ${capacity}]`);
  }
  if (
    typeof head !== 'number' ||
    !Number.isInteger(head) ||
    head < 0 ||
    head >= capacity
  ) {
    throw new Error(`Invalid snapshot trail head at ${label}: expected integer in [0, ${capacity - 1}]`);
  }
  if (!Array.isArray(xs) || !Array.isArray(ys) || xs.length !== ys.length || xs.length > capacity) {
    throw new Error(`Invalid snapshot trail arrays at ${label}: expected equal-length arrays <= ${capacity}`);
  }
  const buf = createTrailBuffer(capacity);
  for (let i = 0; i < xs.length; i++) {
    const x = xs[i];
    const y = ys[i];
    if (typeof x !== 'number' || !Number.isFinite(x) || typeof y !== 'number' || !Number.isFinite(y)) {
      throw new Error(`Invalid snapshot trail coordinate at ${label}[${i}]: expected finite numbers`);
    }
    buf.xs[i] = x;
    buf.ys[i] = y;
  }
  buf.count = count;
  buf.head = count === 0 ? 0 : head;
  return buf;
}

function serializeRngStates(rngStates: SnapshotRngStates): SnapshotRngStates {
  const out: Record<string, number> = {};
  for (const [key, value] of Object.entries(rngStates)) {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      throw new Error(`Invalid rngStates.${key}: expected finite number`);
    }
    out[key] = value >>> 0;
  }
  if (!('world' in out) || !('sim' in out)) {
    throw new Error('rngStates must include numeric "world" and "sim" entries');
  }
  return out as SnapshotRngStates;
}

function deserializeRngStates(raw: unknown): SnapshotRngStates {
  if (!isPlainObject(raw)) {
    throw new Error('Invalid snapshot rngStates: expected object');
  }
  if (typeof raw.world !== 'number' || !Number.isFinite(raw.world)) {
    throw new Error('Invalid snapshot rngStates.world: expected finite number');
  }
  if (typeof raw.sim !== 'number' || !Number.isFinite(raw.sim)) {
    throw new Error('Invalid snapshot rngStates.sim: expected finite number');
  }
  const out: Record<string, number> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      throw new Error(`Invalid snapshot rngStates.${key}: expected finite number`);
    }
    out[key] = value >>> 0;
  }
  return out as SnapshotRngStates;
}

function assertStringArray(raw: unknown, label: string): string[] {
  if (!Array.isArray(raw)) {
    throw new Error(`Invalid snapshot field ${label}: expected array`);
  }
  const out: string[] = new Array(raw.length);
  for (let i = 0; i < raw.length; i++) {
    if (typeof raw[i] !== 'string') {
      throw new Error(`Invalid snapshot field ${label}[${i}]: expected string`);
    }
    out[i] = raw[i];
  }
  return out;
}

function assertSlingshotEntries(raw: unknown): [string, number][] {
  if (!Array.isArray(raw)) {
    throw new Error('Invalid snapshot field gameState.slingshotCooldownByBody: expected array');
  }
  const out: [string, number][] = new Array(raw.length);
  for (let i = 0; i < raw.length; i++) {
    const entry = raw[i];
    if (
      !Array.isArray(entry) ||
      entry.length !== 2 ||
      typeof entry[0] !== 'string' ||
      typeof entry[1] !== 'number' ||
      !Number.isFinite(entry[1])
    ) {
      throw new Error(
        `Invalid snapshot field gameState.slingshotCooldownByBody[${i}]: expected [string, number]`,
      );
    }
    out[i] = [entry[0], entry[1]];
  }
  return out;
}

function assertArrayField(obj: Record<string, unknown>, key: string, prefix: string): unknown[] {
  const val = obj[key];
  if (!Array.isArray(val)) {
    throw new Error(`Invalid snapshot field ${prefix}.${key}: expected array`);
  }
  return val;
}

/**
 * Serializes the full simulation world state into a pure JSON-compatible snapshot
 * with zero shared references to the input objects.
 */
export function serializeWorldSnapshot(
  input: WorldSnapshotInput,
  options?: SerializeSnapshotOptions,
): WorldSnapshot {
  const includeTrails = options?.includeTrails ?? true;

  const bodies: SerializedCelestialBody[] = input.bodies.map((body) => {
    const { trail, ...rest } = body;
    return {
      ...clonePlain(rest),
      trail: serializeTrailBuffer(trail, includeTrails),
    };
  });

  const gs = input.gameState;
  const {
    player,
    projectiles,
    dockingStatus: _omittedDockingStatus,
    discoveredSystems,
    populatedGuardianSystems,
    slingshotCooldownByBody,
    ...gameStateRest
  } = gs;

  const { trail: playerTrail, ...playerRest } = player;
  const serializedPlayer: SerializedPlayerShip = {
    ...clonePlain(playerRest),
    trail: serializeTrailBuffer(playerTrail, includeTrails),
  };

  const serializedProjectiles: SerializedProjectile[] = projectiles.map((proj) => {
    const { hitEnemyIds, trail, ...projRest } = proj;
    return {
      ...clonePlain(projRest),
      hitEnemyIds: Array.from(hitEnemyIds),
      trail: serializeTrailBuffer(trail, includeTrails),
    };
  });

  const serializedGameState: SerializedGameState = {
    ...clonePlain(gameStateRest),
    player: serializedPlayer,
    projectiles: serializedProjectiles,
    discoveredSystems: Array.from(discoveredSystems),
    populatedGuardianSystems: Array.from(populatedGuardianSystems),
    slingshotCooldownByBody: Array.from(slingshotCooldownByBody.entries()),
  };

  return {
    version: WORLD_SNAPSHOT_VERSION,
    seed: input.seed,
    rngStates: serializeRngStates(input.rngStates),
    simTime: input.simTime,
    stepCounter: input.stepCounter,
    respawnTimer: input.respawnTimer,
    plannedNextSystemSize: input.plannedNextSystemSize,
    bodies,
    gameState: serializedGameState,
  };
}

/**
 * Validates and deserializes a parsed snapshot object back into live simulation
 * structures (`CelestialBody[]`, `GameState`, `Set`, `Map`, `TrailBuffer`),
 * deep-cloning all data and recomputing `dockingStatus` via `evaluateDocking`.
 */
export function deserializeWorldSnapshot(raw: unknown): DeserializedWorldSnapshot {
  if (!isPlainObject(raw)) {
    throw new Error('Invalid world snapshot: expected an object');
  }

  if (raw.version !== WORLD_SNAPSHOT_VERSION) {
    throw new Error(
      `Unsupported snapshot version: ${String(raw.version)} (expected ${WORLD_SNAPSHOT_VERSION})`,
    );
  }

  const { seed } = raw;
  if (typeof seed !== 'string' && (typeof seed !== 'number' || !Number.isFinite(seed))) {
    throw new Error('Invalid snapshot seed: expected finite number or string');
  }

  const rngStates = deserializeRngStates(raw.rngStates);

  const { simTime, stepCounter, respawnTimer, plannedNextSystemSize } = raw;
  if (typeof simTime !== 'number' || !Number.isFinite(simTime)) {
    throw new Error('Invalid snapshot simTime: expected finite number');
  }
  if (typeof stepCounter !== 'number' || !Number.isInteger(stepCounter) || stepCounter < 0) {
    throw new Error('Invalid snapshot stepCounter: expected non-negative integer');
  }
  if (typeof respawnTimer !== 'number' || !Number.isFinite(respawnTimer) || respawnTimer < 0) {
    throw new Error('Invalid snapshot respawnTimer: expected non-negative finite number');
  }
  if (
    typeof plannedNextSystemSize !== 'number' ||
    !Number.isInteger(plannedNextSystemSize) ||
    plannedNextSystemSize < 1
  ) {
    throw new Error('Invalid snapshot plannedNextSystemSize: expected integer >= 1');
  }

  if (!Array.isArray(raw.bodies)) {
    throw new Error('Invalid snapshot bodies: expected array');
  }
  const bodies: CelestialBody[] = raw.bodies.map((entry, idx) => {
    if (!isPlainObject(entry)) {
      throw new Error(`Invalid snapshot body at bodies[${idx}]: expected object`);
    }
    const { trail, ...rest } = entry;
    return {
      ...clonePlain(rest),
      trail: deserializeTrailBuffer(trail, `bodies[${idx}].trail`),
    } as CelestialBody;
  });

  if (!isPlainObject(raw.gameState)) {
    throw new Error('Invalid snapshot gameState: expected object');
  }
  const gs = raw.gameState;

  if (!isPlainObject(gs.player)) {
    throw new Error('Invalid snapshot gameState.player: expected object');
  }
  assertArrayField(gs, 'stations', 'gameState');
  assertArrayField(gs, 'enemies', 'gameState');
  assertArrayField(gs, 'asteroids', 'gameState');
  assertArrayField(gs, 'wormholes', 'gameState');
  assertArrayField(gs, 'powerups', 'gameState');
  const rawProjectiles = assertArrayField(gs, 'projectiles', 'gameState');
  assertArrayField(gs, 'debris', 'gameState');
  assertArrayField(gs, 'floatingTexts', 'gameState');
  assertArrayField(gs, 'alerts', 'gameState');

  const discoveredList = assertStringArray(gs.discoveredSystems, 'gameState.discoveredSystems');
  const populatedList = assertStringArray(
    gs.populatedGuardianSystems,
    'gameState.populatedGuardianSystems',
  );
  const slingshotEntries = assertSlingshotEntries(gs.slingshotCooldownByBody);

  const { trail: rawPlayerTrail, ...rawPlayerRest } = gs.player;
  const player: PlayerShip = {
    ...clonePlain(rawPlayerRest),
    trail: deserializeTrailBuffer(rawPlayerTrail, 'gameState.player.trail'),
  } as PlayerShip;

  const projectiles: Projectile[] = rawProjectiles.map((entry, idx) => {
    if (!isPlainObject(entry)) {
      throw new Error(`Invalid snapshot projectile at gameState.projectiles[${idx}]: expected object`);
    }
    const { hitEnemyIds, trail, ...rest } = entry;
    return {
      ...clonePlain(rest),
      hitEnemyIds: new Set<string>(
        assertStringArray(hitEnemyIds, `gameState.projectiles[${idx}].hitEnemyIds`),
      ),
      trail: deserializeTrailBuffer(trail, `gameState.projectiles[${idx}].trail`),
    } as Projectile;
  });

  const {
    player: _p,
    projectiles: _pr,
    discoveredSystems: _ds,
    populatedGuardianSystems: _pg,
    slingshotCooldownByBody: _sc,
    dockingStatus: _dk,
    ...gameStateRest
  } = gs;

  const gameStateBase = clonePlain(gameStateRest) as Omit<
    GameState,
    | 'player'
    | 'projectiles'
    | 'dockingStatus'
    | 'discoveredSystems'
    | 'populatedGuardianSystems'
    | 'slingshotCooldownByBody'
  >;

  const gameState: GameState = {
    ...gameStateBase,
    player,
    projectiles,
    discoveredSystems: new Set<string>(discoveredList),
    populatedGuardianSystems: new Set<string>(populatedList),
    slingshotCooldownByBody: new Map<string, number>(slingshotEntries),
    dockingStatus: null,
  };

  gameState.dockingStatus = evaluateDocking(gameState.player, gameState.stations);

  return {
    version: WORLD_SNAPSHOT_VERSION,
    seed,
    rngStates,
    simTime,
    stepCounter,
    respawnTimer,
    plannedNextSystemSize,
    bodies,
    gameState,
  };
}

/**
 * Parses a JSON string and deserializes it via `deserializeWorldSnapshot`.
 */
export function parseWorldSnapshotJson(json: string): DeserializedWorldSnapshot {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(`Invalid snapshot JSON: ${detail}`);
  }
  return deserializeWorldSnapshot(parsed);
}
