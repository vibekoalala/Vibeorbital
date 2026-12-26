import assert from 'node:assert/strict';
import test from 'node:test';

import { NOOP_AUDIO } from '../src/core/audio';
import { SeededRng } from '../src/core/rng';
import {
  createGameState,
  onNewStarSystemSpawned,
  stepGameWorld,
} from '../src/game/gameWorld';
import {
  deserializeWorldSnapshot,
  parseWorldSnapshotJson,
  serializeWorldSnapshot,
  WORLD_SNAPSHOT_VERSION,
} from '../src/game/snapshot';
import type { GameState, PlayerControlsState, Projectile } from '../src/game/types';
import {
  createTrailBuffer,
  pushTrailPoint,
  type CelestialBody,
} from '../src/simulation/body';
import { resolveCollisionsAndEscapes } from '../src/simulation/collisions';
import { PHYSICS_TIME_SCALE } from '../src/simulation/constants';
import {
  createGalaxy,
  DEFAULT_PHYSICS_CONFIG,
  DEFAULT_TARGET_OBJECT_COUNT,
  spawnNewStarSystem,
} from '../src/simulation/initialState';
import { stepVelocityVerlet, type PhysicsConfig } from '../src/simulation/physics';

const FIXED_DT = 1 / 120;
const TRAIL_SAMPLE_INTERVAL = 8;
const RESPAWN_DELAY_SECONDS = 4.0;

function rollNextSystemMargin(rng: () => number): number {
  return 8 + Math.floor(rng() * 4);
}

interface SimRunner {
  seed: number | string;
  worldRng: SeededRng;
  simRng: SeededRng;
  bodies: CelestialBody[];
  gameState: GameState;
  simTime: number;
  stepCounter: number;
  respawnTimer: number;
  plannedNextSystemSize: number;
  physics: PhysicsConfig;
}

function createSimRunner(seed: number | string): SimRunner {
  const physics: PhysicsConfig = {
    G: DEFAULT_PHYSICS_CONFIG.G,
    softening: DEFAULT_PHYSICS_CONFIG.softening,
  };
  const runRng = new SeededRng(seed);
  const galaxyRng = runRng.fork('galaxy');
  const worldRng = runRng.fork('world');
  const simRng = runRng.fork('sim');

  const bodies = createGalaxy({
    targetObjectCount: DEFAULT_TARGET_OBJECT_COUNT,
    physics,
    rng: galaxyRng.next,
  });
  for (let i = 0; i < bodies.length; i++) {
    pushTrailPoint(bodies[i].trail, bodies[i].position.x, bodies[i].position.y);
  }

  const gameState = createGameState(bodies, physics, {
    preferInvincible: false,
    shipClass: 'vanguard',
    shipSkin: 'classic',
    difficulty: 'standard',
    rng: worldRng.next,
  });

  return {
    seed,
    worldRng,
    simRng,
    bodies,
    gameState,
    simTime: 0,
    stepCounter: 0,
    respawnTimer: 0,
    plannedNextSystemSize: rollNextSystemMargin(worldRng.next),
    physics,
  };
}

function stepSim(runner: SimRunner, controls: PlayerControlsState): void {
  const physDt = FIXED_DT * PHYSICS_TIME_SCALE;
  stepVelocityVerlet(runner.bodies, physDt, runner.physics);
  const colResult = resolveCollisionsAndEscapes(runner.bodies, runner.physics);
  stepGameWorld(
    runner.gameState,
    controls,
    runner.bodies,
    colResult.destroyedIds,
    FIXED_DT,
    physDt,
    runner.physics,
    NOOP_AUDIO,
    runner.simRng.next,
  );
  runner.gameState.pendingShake = 0;

  const deficit = DEFAULT_TARGET_OBJECT_COUNT - runner.bodies.length;
  if (deficit >= runner.plannedNextSystemSize) {
    runner.respawnTimer += FIXED_DT;
    if (runner.respawnTimer >= RESPAWN_DELAY_SECONDS) {
      const spawned = spawnNewStarSystem(
        runner.bodies,
        runner.physics,
        runner.simTime,
        runner.worldRng.next,
      );
      for (let i = 0; i < spawned.spawnedBodies.length; i++) {
        const sb = spawned.spawnedBodies[i];
        pushTrailPoint(sb.trail, sb.position.x, sb.position.y);
      }
      onNewStarSystemSpawned(
        runner.gameState,
        spawned.spawnedBodies,
        runner.bodies,
        runner.physics,
        runner.worldRng.next,
      );
      runner.respawnTimer = 0;
      runner.plannedNextSystemSize = rollNextSystemMargin(runner.worldRng.next);
    }
  } else {
    runner.respawnTimer = 0;
  }

  runner.simTime += FIXED_DT;
  runner.stepCounter++;

  if (runner.stepCounter % TRAIL_SAMPLE_INTERVAL === 0) {
    for (let i = 0; i < runner.bodies.length; i++) {
      const b = runner.bodies[i];
      pushTrailPoint(b.trail, b.position.x, b.position.y);
    }
    if (!runner.gameState.player.gameOver) {
      pushTrailPoint(
        runner.gameState.player.trail,
        runner.gameState.player.position.x,
        runner.gameState.player.position.y,
      );
    }
  }
}

function makeControlsForStep(step: number, runner: SimRunner): PlayerControlsState {
  const sec = Math.floor(step / 120);
  const p = runner.gameState.player.position;
  return {
    up: sec % 4 === 0 || sec % 4 === 1,
    down: false,
    left: sec % 3 === 0,
    right: sec % 3 === 1,
    boost: sec % 5 === 0,
    brake: false,
    firing: step % 15 < 8,
    aimWorldX: p.x + Math.cos(step * 0.02) * 300,
    aimWorldY: p.y + Math.sin(step * 0.02) * 300,
  };
}

/**
 * Normalizes `-0` to `+0` recursively so `assert.deepEqual` ignores the
 * JSON-serialization distinction between `-0` and `+0` while still checking
 * exact types, `Float64Array` buffers, `Set`, `Map`, and every bit of nonzero floats.
 */
function normalizeSignedZero(value: unknown): unknown {
  if (typeof value === 'number') {
    return value === 0 ? 0 : value;
  }
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (value instanceof Float64Array) {
    const copy = new Float64Array(value.length);
    for (let i = 0; i < value.length; i++) {
      copy[i] = value[i] === 0 ? 0 : value[i];
    }
    return copy;
  }
  if (value instanceof Set) {
    return new Set(Array.from(value, normalizeSignedZero));
  }
  if (value instanceof Map) {
    const m = new Map();
    for (const [k, v] of value.entries()) {
      m.set(k, normalizeSignedZero(v));
    }
    return m;
  }
  if (Array.isArray(value)) {
    return value.map(normalizeSignedZero);
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (v !== undefined) {
      out[k] = normalizeSignedZero(v);
    }
  }
  return out;
}

test('round-trip JSON snapshot preserves Set, Map, Float64Array, wrapped TrailBuffer, dockingStatus, and isolates references', () => {
  const runner = createSimRunner('snapshot-roundtrip-seed');
  const gs = runner.gameState;

  // Populate a wrapped trail buffer on the first body
  const wrappedBody = runner.bodies[0];
  wrappedBody.trail = createTrailBuffer(4);
  for (let i = 1; i <= 6; i++) {
    pushTrailPoint(wrappedBody.trail, i * 10, i * -5);
  }
  assert.equal(wrappedBody.trail.count, 4);
  assert.equal(wrappedBody.trail.head, 2);

  // Populate Sets, Map, drones, dockedState, projectiles, waypoint, floatingTexts, alerts
  gs.discoveredSystems.add('Alpha-10');
  gs.discoveredSystems.add('Beta-20');
  gs.populatedGuardianSystems.add('Alpha-10');
  gs.slingshotCooldownByBody.set(wrappedBody.id, 3.25);
  gs.customWaypoint = { x: 420, y: -180, label: 'Balise Test' };
  gs.player.drones.push({
    angle: 1.2,
    fireCooldown: 0.4,
    lastShotTarget: { x: 99, y: -44 },
    beamTimer: 0.12,
  });
  const firstStation = gs.stations[0];
  gs.player.position.x = firstStation.position.x + 12;
  gs.player.position.y = firstStation.position.y;
  gs.player.velocity.x = firstStation.velocity.x;
  gs.player.velocity.y = firstStation.velocity.y;
  gs.player.dockedState = {
    stationX: firstStation.position.x,
    stationY: firstStation.position.y,
    stationVx: firstStation.velocity.x,
    stationVy: firstStation.velocity.y,
    position: { x: gs.player.position.x, y: gs.player.position.y },
    prevPosition: { x: gs.player.prevPosition.x, y: gs.player.prevPosition.y },
    velocity: { x: gs.player.velocity.x, y: gs.player.velocity.y },
    angle: gs.player.angle,
  };
  const projTrail = createTrailBuffer(6);
  pushTrailPoint(projTrail, 1, 2);
  pushTrailPoint(projTrail, 3, 4);
  const projectile: Projectile = {
    id: 'proj-test-1',
    owner: 'player',
    weaponId: 'rail_lance',
    position: { x: 100, y: 200 },
    prevPosition: { x: 95, y: 198 },
    velocity: { x: 500, y: 0 },
    radius: 4,
    damage: 7,
    gravityScale: 0.85,
    age: 0.25,
    maxAge: 2.0,
    color: 0xffffff,
    pierceLeft: 2,
    splashRadius: 0,
    homingTurnRate: 0,
    vortexPullRadius: 0,
    bouncesLeft: 1,
    hitEnemyIds: new Set(['en-1', 'en-2']),
    trail: projTrail,
  };
  gs.projectiles.push(projectile);
  gs.floatingTexts.push({
    id: 7,
    x: 10,
    y: 20,
    vy: -30,
    text: '+50',
    color: '#ffd166',
    age: 0.1,
    duration: 1.0,
  });
  gs.alerts.push({
    id: 3,
    message: 'Test alert',
    tone: 'info',
    age: 0.2,
    duration: 2.0,
  });

  const snapshot = serializeWorldSnapshot({
    seed: runner.seed,
    rngStates: {
      world: runner.worldRng.getState(),
      sim: runner.simRng.getState(),
    },
    simTime: 12.5,
    stepCounter: 1500,
    respawnTimer: 0.75,
    plannedNextSystemSize: 9,
    bodies: runner.bodies,
    gameState: gs,
  });

  assert.equal(snapshot.version, WORLD_SNAPSHOT_VERSION);
  assert.equal(snapshot.seed, 'snapshot-roundtrip-seed');
  assert.equal('dockingStatus' in snapshot.gameState, false);

  // Mutate original state after serialization to confirm zero shared references
  gs.discoveredSystems.add('MUTATED');
  gs.slingshotCooldownByBody.set(wrappedBody.id, 999);
  gs.projectiles[0].hitEnemyIds.add('en-mutated');
  gs.player.drones[0].lastShotTarget!.x = -9999;
  wrappedBody.position.x = -123456;

  const json = JSON.stringify(snapshot);
  const parsed = JSON.parse(json) as unknown;
  const restored = deserializeWorldSnapshot(parsed);

  // Mutate parsed snapshot after deserialization to confirm isolation
  (parsed as typeof snapshot).bodies[0].position.y = 999999;
  (parsed as typeof snapshot).gameState.discoveredSystems.push('MUTATED_AFTER');
  (parsed as typeof snapshot).gameState.projectiles[0].hitEnemyIds.push('en-after');

  assert.equal(restored.version, WORLD_SNAPSHOT_VERSION);
  assert.equal(restored.seed, 'snapshot-roundtrip-seed');
  assert.equal(restored.simTime, 12.5);
  assert.equal(restored.stepCounter, 1500);
  assert.equal(restored.respawnTimer, 0.75);
  assert.equal(restored.plannedNextSystemSize, 9);
  assert.deepEqual(restored.rngStates, {
    world: runner.worldRng.getState(),
    sim: runner.simRng.getState(),
  });

  assert.ok(restored.gameState.discoveredSystems instanceof Set);
  assert.equal(restored.gameState.discoveredSystems.has('Alpha-10'), true);
  assert.equal(restored.gameState.discoveredSystems.has('MUTATED'), false);
  assert.equal(restored.gameState.discoveredSystems.has('MUTATED_AFTER'), false);

  assert.ok(restored.gameState.populatedGuardianSystems instanceof Set);
  assert.deepEqual(Array.from(restored.gameState.populatedGuardianSystems), ['Alpha-10']);

  assert.ok(restored.gameState.slingshotCooldownByBody instanceof Map);
  assert.equal(restored.gameState.slingshotCooldownByBody.get(wrappedBody.id), 3.25);

  assert.ok(restored.bodies[0].trail.xs instanceof Float64Array);
  assert.ok(restored.bodies[0].trail.ys instanceof Float64Array);
  assert.equal(restored.bodies[0].trail.capacity, 4);
  assert.equal(restored.bodies[0].trail.count, 4);
  assert.equal(restored.bodies[0].trail.head, 2);
  assert.deepEqual(Array.from(restored.bodies[0].trail.xs), [50, 60, 30, 40]);
  assert.deepEqual(Array.from(restored.bodies[0].trail.ys), [-25, -30, -15, -20]);
  assert.notEqual(restored.bodies[0].position.x, -123456);
  assert.notEqual(restored.bodies[0].position.y, 999999);

  assert.ok(restored.gameState.player.trail.xs instanceof Float64Array);
  assert.equal(restored.gameState.player.drones[0].lastShotTarget?.x, 99);

  const restoredProj = restored.gameState.projectiles[0];
  assert.ok(restoredProj.hitEnemyIds instanceof Set);
  assert.deepEqual(Array.from(restoredProj.hitEnemyIds), ['en-1', 'en-2']);
  assert.ok(restoredProj.trail.xs instanceof Float64Array);
  assert.deepEqual(Array.from(restoredProj.trail.xs.subarray(0, 2)), [1, 3]);

  // dockingStatus recomputed and linked to the restored Station instance
  assert.ok(restored.gameState.dockingStatus !== null);
  assert.equal(restored.gameState.dockingStatus.station.id, firstStation.id);
  assert.equal(restored.gameState.dockingStatus.station, restored.gameState.stations[0]);
});

test('serializeWorldSnapshot with includeTrails: false clears trails while keeping capacity', () => {
  const runner = createSimRunner(42);
  pushTrailPoint(runner.bodies[0].trail, 11, 22);
  pushTrailPoint(runner.gameState.player.trail, 33, 44);
  const projTrail = createTrailBuffer(10);
  pushTrailPoint(projTrail, 55, 66);
  runner.gameState.projectiles.push({
    id: 'p-1',
    owner: 'player',
    position: { x: 0, y: 0 },
    prevPosition: { x: 0, y: 0 },
    velocity: { x: 1, y: 0 },
    radius: 3,
    damage: 1,
    gravityScale: 1,
    age: 0,
    maxAge: 1,
    color: 0xffffff,
    pierceLeft: 0,
    splashRadius: 0,
    homingTurnRate: 0,
    vortexPullRadius: 0,
    bouncesLeft: 0,
    hitEnemyIds: new Set(),
    trail: projTrail,
  });

  const snap = serializeWorldSnapshot(
    {
      seed: runner.seed,
      rngStates: {
        world: runner.worldRng.getState(),
        sim: runner.simRng.getState(),
      },
      simTime: 0,
      stepCounter: 0,
      respawnTimer: 0,
      plannedNextSystemSize: 10,
      bodies: runner.bodies,
      gameState: runner.gameState,
    },
    { includeTrails: false },
  );

  assert.equal(snap.bodies[0].trail.count, 0);
  assert.equal(snap.bodies[0].trail.head, 0);
  assert.deepEqual(snap.bodies[0].trail.xs, []);
  assert.equal(snap.bodies[0].trail.capacity, runner.bodies[0].trail.capacity);

  assert.equal(snap.gameState.player.trail.count, 0);
  assert.deepEqual(snap.gameState.player.trail.xs, []);
  assert.equal(snap.gameState.projectiles[0].trail.count, 0);
  assert.deepEqual(snap.gameState.projectiles[0].trail.xs, []);

  const restored = parseWorldSnapshotJson(JSON.stringify(snap));
  assert.equal(restored.bodies[0].trail.count, 0);
  assert.equal(restored.bodies[0].trail.xs.length, runner.bodies[0].trail.capacity);
  assert.equal(restored.gameState.player.trail.count, 0);
  assert.equal(restored.gameState.projectiles[0].trail.count, 0);
});

test('continuous 20s simulation matches 10s -> JSON snapshot -> restore -> 10s identically', () => {
  const SEED = 'equivalence-20s-seed';
  const HALF_STEPS = 10 * 120;
  const TOTAL_STEPS = 20 * 120;

  // Path A: continuous 20 seconds
  const continuous = createSimRunner(SEED);
  for (let step = 0; step < TOTAL_STEPS; step++) {
    stepSim(continuous, makeControlsForStep(step, continuous));
  }

  // Path B: 10 seconds -> snapshot -> JSON round-trip -> restore -> 10 seconds
  const split = createSimRunner(SEED);
  for (let step = 0; step < HALF_STEPS; step++) {
    stepSim(split, makeControlsForStep(step, split));
  }

  const json = JSON.stringify(
    serializeWorldSnapshot({
      seed: split.seed,
      rngStates: {
        world: split.worldRng.getState(),
        sim: split.simRng.getState(),
      },
      simTime: split.simTime,
      stepCounter: split.stepCounter,
      respawnTimer: split.respawnTimer,
      plannedNextSystemSize: split.plannedNextSystemSize,
      bodies: split.bodies,
      gameState: split.gameState,
    }),
  );

  const restored = parseWorldSnapshotJson(json);
  const runRng = new SeededRng(restored.seed);
  const worldRng = runRng.fork('world');
  worldRng.setState(restored.rngStates.world);
  const simRng = runRng.fork('sim');
  simRng.setState(restored.rngStates.sim);

  const resumed: SimRunner = {
    seed: restored.seed,
    worldRng,
    simRng,
    bodies: restored.bodies,
    gameState: restored.gameState,
    simTime: restored.simTime,
    stepCounter: restored.stepCounter,
    respawnTimer: restored.respawnTimer,
    plannedNextSystemSize: restored.plannedNextSystemSize,
    physics: { ...DEFAULT_PHYSICS_CONFIG },
  };

  for (let step = HALF_STEPS; step < TOTAL_STEPS; step++) {
    stepSim(resumed, makeControlsForStep(step, resumed));
  }

  assert.equal(resumed.worldRng.getState(), continuous.worldRng.getState());
  assert.equal(resumed.simRng.getState(), continuous.simRng.getState());
  assert.equal(resumed.simTime, continuous.simTime);
  assert.equal(resumed.stepCounter, continuous.stepCounter);
  assert.equal(resumed.respawnTimer, continuous.respawnTimer);
  assert.equal(resumed.plannedNextSystemSize, continuous.plannedNextSystemSize);

  assert.deepEqual(
    normalizeSignedZero(resumed.bodies),
    normalizeSignedZero(continuous.bodies),
  );
  assert.deepEqual(
    normalizeSignedZero(resumed.gameState),
    normalizeSignedZero(continuous.gameState),
  );
});

test('deserializeWorldSnapshot and parseWorldSnapshotJson reject incompatible versions and malformed payloads', () => {
  const runner = createSimRunner(123);
  const valid = serializeWorldSnapshot({
    seed: runner.seed,
    rngStates: {
      world: runner.worldRng.getState(),
      sim: runner.simRng.getState(),
    },
    simTime: 0,
    stepCounter: 0,
    respawnTimer: 0,
    plannedNextSystemSize: 8,
    bodies: runner.bodies,
    gameState: runner.gameState,
  });

  // Unsupported versions
  for (const badVersion of [0, WORLD_SNAPSHOT_VERSION + 1, '1', undefined]) {
    assert.throws(
      () => deserializeWorldSnapshot({ ...valid, version: badVersion }),
      /Unsupported snapshot version/,
    );
  }

  // Malformed JSON and non-objects
  assert.throws(() => parseWorldSnapshotJson('{not json'), /Invalid snapshot JSON/);
  assert.throws(() => deserializeWorldSnapshot(null), /expected an object/);
  assert.throws(() => deserializeWorldSnapshot([]), /expected an object/);

  // Invalid seed
  assert.throws(() => deserializeWorldSnapshot({ ...valid, seed: null }), /Invalid snapshot seed/);
  assert.throws(
    () => deserializeWorldSnapshot({ ...valid, seed: Number.NaN }),
    /Invalid snapshot seed/,
  );

  // Invalid rngStates
  assert.throws(
    () => deserializeWorldSnapshot({ ...valid, rngStates: { world: 1 } }),
    /rngStates\.sim/,
  );
  assert.throws(
    () => deserializeWorldSnapshot({ ...valid, rngStates: { world: Number.NaN, sim: 2 } }),
    /rngStates\.world/,
  );

  // Invalid trail buffer metadata
  const badTrailBody = {
    ...valid.bodies[0],
    trail: { capacity: 1, head: 0, count: 0, xs: [], ys: [] },
  };
  assert.throws(
    () => deserializeWorldSnapshot({ ...valid, bodies: [badTrailBody] }),
    /Invalid snapshot trail capacity/,
  );
});
