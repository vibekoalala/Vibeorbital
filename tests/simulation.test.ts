import test from 'node:test';
import assert from 'node:assert/strict';

import { NOOP_AUDIO } from '../src/core/audio';
import { SeededRng } from '../src/core/rng';
import { damageAsteroid } from '../src/game/asteroids';
import { acceptContract } from '../src/game/contracts';
import { debugSpawnEnemies } from '../src/game/debugTools';
import { awardEnemyKillRewards } from '../src/game/enemyRewards';
import {
  createGameState,
  dockAtNearestStation,
  onNewStarSystemSpawned,
  stepGameWorld,
} from '../src/game/gameWorld';
import { executeHyperdriveJump } from '../src/game/hyperdrive';
import { selectPerkChoice } from '../src/game/perks';
import type { PlayerControlsState } from '../src/game/types';
import {
  clearTrail,
  createTrailBuffer,
  forEachTrailPoint,
  pushTrailPoint,
  type CelestialBody,
} from '../src/simulation/body';
import { minSegmentDistanceSq, resolveCollisionsAndEscapes } from '../src/simulation/collisions';
import { PHYSICS_TIME_SCALE } from '../src/simulation/constants';
import {
  createGalaxy,
  DEFAULT_PHYSICS_CONFIG,
  spawnNewStarSystem,
} from '../src/simulation/initialState';
import {
  circularSpeed,
  computeAccelerations,
  computeGravitationalAccelerationAt,
  computeGravitationalAccelerationInto,
  stepVelocityVerlet,
  type PhysicsConfig,
} from '../src/simulation/physics';
import { predictShipTrajectory } from '../src/simulation/prediction';
import { createSeededRng } from './helpers/fixtures';

const PHYSICS: PhysicsConfig = { G: 1000, softening: 1.2 };

function makeBody(
  id: string,
  type: CelestialBody['type'],
  x: number,
  y: number,
  vx: number,
  vy: number,
  mass: number,
  radius: number,
): CelestialBody {
  return {
    id,
    name: id,
    type,
    mass,
    radius,
    color: 0xffffff,
    position: { x, y },
    prevPosition: { x, y },
    velocity: { x: vx, y: vy },
    acceleration: { x: 0, y: 0 },
    trail: createTrailBuffer(8),
    mergeCount: 0,
    createdAt: 0,
  };
}

test('circularSpeed yields a stable circular orbit under stepVelocityVerlet', () => {
  const orbitR = 200;
  const sunMass = 20_000;
  const speed = circularSpeed(orbitR, sunMass, PHYSICS);
  const sun = makeBody('sun', 'sun', 0, 0, 0, 0, sunMass, 20);
  const planet = makeBody('planet', 'planet', orbitR, 0, 0, speed, 1, 5);
  const bodies = [sun, planet];

  computeAccelerations(bodies, PHYSICS);
  for (let i = 0; i < 1200; i++) {
    stepVelocityVerlet(bodies, 1 / 120, PHYSICS);
  }

  const dist = Math.hypot(
    planet.position.x - sun.position.x,
    planet.position.y - sun.position.y,
  );
  assert.ok(
    Math.abs(dist - orbitR) < 1.5,
    `Expected orbital radius to stay near ${orbitR}, got ${dist.toFixed(2)}`,
  );
});

test('predictShipTrajectory detects an imminent collision', () => {
  const sun = makeBody('sun', 'sun', 180, 0, 0, 0, 15_000, 25);
  const prediction = predictShipTrajectory(
    { position: { x: 0, y: 0 }, velocity: { x: 180, y: 0 }, radius: 5 },
    [sun],
    3.0,
    PHYSICS,
    1.0,
  );

  assert.ok(prediction.collision !== null, 'Expected predicted collision with sun');
  assert.equal(prediction.collision.colliderName, 'sun');
  assert.ok(prediction.collision.timeToImpact > 0 && prediction.collision.timeToImpact < 1.2);
});

test('minSegmentDistanceSq detects high-speed swept crossing', () => {
  const dSq = minSegmentDistanceSq(
    { x: -100, y: 0 },
    { x: 100, y: 0 },
    { x: 0, y: -100 },
    { x: 0, y: 100 },
  );
  assert.equal(dSq, 0);
});

test('predictShipTrajectory computes circular system-relative orbit and planet path for a moving solar system', () => {
  const bhMass = 4_500_000;
  const sunMass = 22_000;
  const bh = makeBody('bh', 'black_hole', 0, 0, 0, 0, bhMass, 88);

  const sunDist = 14_000;
  const sunGalSpeed = circularSpeed(sunDist, bhMass, PHYSICS);
  const sun = makeBody('sun-1', 'sun', sunDist, 0, 0, sunGalSpeed, sunMass, 25);
  sun.name = 'Lyra-12';
  sun.systemName = 'Lyra-12';

  const planetOrbitR = 220;
  const planetRelV = circularSpeed(planetOrbitR, sunMass, PHYSICS);
  const planet = makeBody(
    'pl-1',
    'planet',
    sunDist + planetOrbitR,
    0,
    0,
    sunGalSpeed + planetRelV,
    18,
    6,
  );
  planet.name = 'Lyra-12 I';
  planet.systemName = 'Lyra-12';

  const shipOrbitR = 360;
  const shipRelV = circularSpeed(shipOrbitR, sunMass, PHYSICS);
  const ship = {
    position: { x: sunDist, y: shipOrbitR },
    velocity: { x: -shipRelV, y: sunGalSpeed },
    radius: 5,
  };

  const prediction = predictShipTrajectory(ship, [bh, sun, planet], 5.0, PHYSICS, 0.35);

  assert.ok(prediction.systemRelative !== null, 'Expected systemRelative trajectory near sun');
  assert.equal(prediction.systemRelative.referenceBodyId, sun.id);

  // Relative trajectory starts at ship position.
  assert.equal(prediction.systemRelative.points[0].x, ship.position.x);
  assert.equal(prediction.systemRelative.points[0].y, ship.position.y);

  // Relative trajectory stays near circular radius around sun(0), while inertial trajectory drifts with sun.
  let maxRelRadiusErr = 0;
  for (const pt of prediction.systemRelative.points) {
    const r = Math.hypot(pt.x - sun.position.x, pt.y - sun.position.y);
    maxRelRadiusErr = Math.max(maxRelRadiusErr, Math.abs(r - shipOrbitR));
  }
  assert.ok(
    maxRelRadiusErr < 15,
    `Expected system-relative orbit to stay near radius ${shipOrbitR}, max error was ${maxRelRadiusErr.toFixed(2)}`,
  );

  const lastInertial = prediction.points[prediction.points.length - 1];
  const inertialDriftFromSun0 = Math.hypot(
    lastInertial.x - sun.position.x,
    lastInertial.y - sun.position.y,
  );
  assert.ok(
    inertialDriftFromSun0 > shipOrbitR + 300,
    `Expected inertial trajectory to drift away from sun(0), got dist ${inertialDriftFromSun0.toFixed(1)}`,
  );

  // Planet orbital ring metadata is included without a forward prediction curve.
  assert.equal(prediction.systemRelative.bodyPaths.length, 1);
  const plPath = prediction.systemRelative.bodyPaths[0];
  assert.equal(plPath.bodyId, planet.id);
  assert.ok(Math.abs(plPath.orbitRadius - planetOrbitR) < 1e-6);
  assert.equal('points' in plPath, false);
});

test('predictShipTrajectory applies hysteresis to keep sun reference stable near SOI boundary and between two suns', () => {
  const sunA = makeBody('sun-a', 'sun', 0, 0, 0, 0, 20_000, 24);
  const sunB = makeBody('sun-b', 'sun', 3_000, 0, 0, 0, 20_000, 24);

  // Without black hole, default sun approach radius is 1800u (exit with hysteresis = 2070u).
  // 1) Just outside sunA's nominal approach radius (1900u), stationary ship:
  //    without previousSunId -> no relative frame; with previousSunId='sun-a' -> stays locked on sun-a.
  const boundaryShip = {
    position: { x: 1_900, y: 0 },
    velocity: { x: 0, y: 0 },
    radius: 5,
  };
  const withoutPrev = predictShipTrajectory(boundaryShip, [sunA], 0.5, PHYSICS, 1.0, true, null);
  assert.equal(withoutPrev.systemRelative, null);

  const withPrev = predictShipTrajectory(boundaryShip, [sunA], 0.5, PHYSICS, 1.0, true, sunA.id);
  assert.ok(withPrev.systemRelative !== null, 'Expected hysteresis to retain sun-a slightly outside approachR');
  assert.equal(withPrev.systemRelative.referenceBodyId, sunA.id);

  // Far outside exit threshold (2200u > 2070u) -> releases lock.
  const farShip = {
    position: { x: 2_200, y: 0 },
    velocity: { x: 0, y: 0 },
    radius: 5,
  };
  const released = predictShipTrajectory(farShip, [sunA], 0.5, PHYSICS, 1.0, true, sunA.id);
  assert.equal(released.systemRelative, null);

  // 2) Between two suns: ship is slightly closer to sunB (1460u) than sunA (1540u),
  //    but within the switch hysteresis margin so previousSunId='sun-a' is retained.
  const midShip = {
    position: { x: 1_540, y: 0 },
    velocity: { x: 0, y: 0 },
    radius: 5,
  };
  const keptSunA = predictShipTrajectory(midShip, [sunA, sunB], 0.5, PHYSICS, 1.0, true, sunA.id);
  assert.ok(keptSunA.systemRelative !== null);
  assert.equal(keptSunA.systemRelative.referenceBodyId, sunA.id);

  // Once clearly closer to sunB (1100u vs 1900u), it switches cleanly to sunB.
  const nearSunBShip = {
    position: { x: 1_900, y: 0 },
    velocity: { x: 0, y: 0 },
    radius: 5,
  };
  const switchedSunB = predictShipTrajectory(
    nearSunBShip,
    [sunA, sunB],
    0.5,
    PHYSICS,
    1.0,
    true,
    sunA.id,
  );
  assert.ok(switchedSunB.systemRelative !== null);
  assert.equal(switchedSunB.systemRelative.referenceBodyId, sunB.id);
});

test('predictShipTrajectory leaves relative trajectories null in deep galactic space', () => {
  const bh = makeBody('bh', 'black_hole', 0, 0, 0, 0, 4_500_000, 88);
  const sun = makeBody('sun-1', 'sun', 14_000, 0, 0, 500, 20_000, 24);
  const ship = {
    position: { x: -12_000, y: 0 },
    velocity: { x: 0, y: -500 },
    radius: 5,
  };

  const prediction = predictShipTrajectory(ship, [bh, sun], 5.0, PHYSICS, 0.35);
  assert.equal(prediction.systemRelative, null);
});

test('predictShipTrajectory maps moving-sun collision point onto sun current surface in relative frame', () => {
  const sun = makeBody('sun-1', 'sun', 240, 0, 0, 600, 18_000, 25);
  const ship = {
    position: { x: 0, y: 0 },
    velocity: { x: 240, y: 600 },
    radius: 5,
  };

  const prediction = predictShipTrajectory(ship, [sun], 3.0, PHYSICS, 1.0);
  assert.ok(prediction.collision !== null, 'Expected collision with moving sun');
  assert.ok(prediction.systemRelative !== null, 'Expected systemRelative trajectory');
  assert.ok(prediction.systemRelative.collisionPoint !== null, 'Expected relative collision point');

  const relDist = Math.hypot(
    prediction.systemRelative.collisionPoint.x - sun.position.x,
    prediction.systemRelative.collisionPoint.y - sun.position.y,
  );
  const contactR = ship.radius + sun.radius;
  assert.ok(
    relDist <= contactR + 2 && relDist >= contactR - 12,
    `Expected relative collision point on sun surface (~${contactR}), got ${relDist.toFixed(2)}`,
  );
});

test('predictShipTrajectory respects includeRelativeFrames toggle using shared horizon', () => {
  const sun = makeBody('sun-1', 'sun', 300, 0, 0, 40, 18_000, 25);
  sun.systemName = 'Helios';
  const ship = {
    position: { x: 0, y: 0 },
    velocity: { x: 0, y: 120 },
    radius: 5,
  };

  const disabled = predictShipTrajectory(ship, [sun], 4.0, PHYSICS, 1.0, false);
  assert.equal(disabled.systemRelative, null);

  const enabled = predictShipTrajectory(ship, [sun], 4.0, PHYSICS, 1.0, true);
  assert.ok(enabled.systemRelative !== null);
  const lastInertial = enabled.points[enabled.points.length - 1];
  const lastRelative = enabled.systemRelative.points[enabled.systemRelative.points.length - 1];
  assert.equal(lastRelative.t, lastInertial.t);
});

test('predictShipTrajectory detects periapsis and apoapsis on an eccentric sun-relative orbit', () => {
  const sunMass = 22_000;
  const sun = makeBody('sun-1', 'sun', 0, 0, 0, 0, sunMass, 25);
  sun.name = 'Helios';
  sun.systemName = 'Helios';

  // Start at x=250 with speed above circular velocity to swing out to apoapsis and return to periapsis.
  const startR = 250;
  const vCirc = circularSpeed(startR, sunMass, PHYSICS);
  const ship = {
    position: { x: startR, y: 0 },
    velocity: { x: 0, y: vCirc * 1.18 },
    radius: 5,
  };

  // Run long enough to complete more than one full eccentric orbit.
  const prediction = predictShipTrajectory(ship, [sun], 18.0, PHYSICS, 1.0, true);
  assert.ok(prediction.systemRelative !== null);
  const { periapsis, apoapsis } = prediction.systemRelative;
  assert.ok(periapsis !== null, 'Expected periapsis on eccentric orbit');
  assert.ok(apoapsis !== null, 'Expected apoapsis on eccentric orbit');
  assert.ok(
    periapsis.distance < apoapsis.distance,
    `Expected periapsis (${periapsis.distance}) < apoapsis (${apoapsis.distance})`,
  );
  assert.ok(
    apoapsis.distance > startR * 1.2,
    `Expected apoapsis beyond start radius ${startR}, got ${apoapsis.distance.toFixed(1)}`,
  );
  assert.ok(
    Math.abs(periapsis.distance - startR) < 15,
    `Expected periapsis near start radius ${startR}, got ${periapsis.distance.toFixed(1)}`,
  );
});

test('predictShipTrajectory omits apsides when distance only increases monotonically', () => {
  const sun = makeBody('sun-1', 'sun', 0, 0, 0, 0, 18_000, 25);
  const ship = {
    position: { x: 300, y: 0 },
    velocity: { x: 260, y: 0 },
    radius: 5,
  };

  const prediction = predictShipTrajectory(ship, [sun], 2.0, PHYSICS, 1.0, true);
  assert.ok(prediction.systemRelative !== null);
  assert.equal(prediction.systemRelative.periapsis, null);
  assert.equal(prediction.systemRelative.apoapsis, null);
});

test('createGalaxy is deterministic when given a seeded RNG', () => {
  const galaxyA = createGalaxy({
    targetObjectCount: 110,
    physics: DEFAULT_PHYSICS_CONFIG,
    rng: createSeededRng(1337),
  });
  const galaxyB = createGalaxy({
    targetObjectCount: 110,
    physics: DEFAULT_PHYSICS_CONFIG,
    rng: createSeededRng(1337),
  });
  const galaxyC = createGalaxy({
    targetObjectCount: 110,
    physics: DEFAULT_PHYSICS_CONFIG,
    rng: createSeededRng(9001),
  });

  assert.equal(galaxyA.length, galaxyB.length);
  for (let i = 0; i < galaxyA.length; i++) {
    assert.equal(galaxyA[i].id, galaxyB[i].id);
    assert.equal(galaxyA[i].name, galaxyB[i].name);
    assert.equal(galaxyA[i].mass, galaxyB[i].mass);
    assert.equal(galaxyA[i].radius, galaxyB[i].radius);
    assert.deepEqual(galaxyA[i].position, galaxyB[i].position);
    assert.deepEqual(galaxyA[i].velocity, galaxyB[i].velocity);
  }

  // Different seed produces distinct layout
  const anyDiff = galaxyA.some(
    (b, i) =>
      !galaxyC[i] ||
      b.position.x !== galaxyC[i].position.x ||
      b.position.y !== galaxyC[i].position.y,
  );
  assert.equal(anyDiff, true);
});

test('forEachTrailPoint iterates oldest-to-newest across circular buffer wrap-around', () => {
  const trail = createTrailBuffer(4);
  pushTrailPoint(trail, 1, 10);
  pushTrailPoint(trail, 2, 20);
  pushTrailPoint(trail, 3, 30);
  pushTrailPoint(trail, 4, 40);
  pushTrailPoint(trail, 5, 50);
  pushTrailPoint(trail, 6, 60);

  const visited: Array<{ x: number; y: number; index: number; count: number }> = [];
  forEachTrailPoint(trail, (x, y, index, count) => {
    visited.push({ x, y, index, count });
  });

  assert.deepEqual(visited, [
    { x: 3, y: 30, index: 0, count: 4 },
    { x: 4, y: 40, index: 1, count: 4 },
    { x: 5, y: 50, index: 2, count: 4 },
    { x: 6, y: 60, index: 3, count: 4 },
  ]);
});

test('computeGravitationalAccelerationAt and computeGravitationalAccelerationInto handle zero bodies and Newton third-law symmetry', () => {
  const zeroAcc = computeGravitationalAccelerationAt(100, -50, [], PHYSICS);
  assert.deepEqual(zeroAcc, { x: 0, y: 0 });

  const bodyA = makeBody('a', 'sun', -120, 40, 0, 0, 15_000, 20);
  const bodyB = makeBody('b', 'planet', 200, -80, 0, 0, 5_000, 8);

  const accOnB = computeGravitationalAccelerationAt(
    bodyB.position.x,
    bodyB.position.y,
    [bodyA],
    PHYSICS,
  );
  const accOnA = { x: 0, y: 0 };
  computeGravitationalAccelerationInto(
    bodyA.position.x,
    bodyA.position.y,
    [bodyB],
    PHYSICS,
    accOnA,
  );

  // F_AB = m_B * a_B == -m_A * a_A = -F_BA
  const forceOnBx = bodyB.mass * accOnB.x;
  const forceOnBy = bodyB.mass * accOnB.y;
  const forceOnAx = bodyA.mass * accOnA.x;
  const forceOnAy = bodyA.mass * accOnA.y;

  assert.ok(Math.abs(forceOnBx + forceOnAx) < 1e-9);
  assert.ok(Math.abs(forceOnBy + forceOnAy) < 1e-9);
  assert.ok(forceOnBx < 0, 'Body B should be pulled left toward body A');
});

test('createGalaxy keeps seeded IDs isolated across interleaved runs, zeros center-of-mass velocity, and anchors black hole', () => {
  const galaxyA = createGalaxy({
    targetObjectCount: 80,
    physics: DEFAULT_PHYSICS_CONFIG,
    rng: createSeededRng(42),
  });

  // Run an unrelated galaxy + spawnNewStarSystem in between to ensure no global ID counter leaks.
  const other = createGalaxy({
    targetObjectCount: 50,
    physics: DEFAULT_PHYSICS_CONFIG,
    rng: createSeededRng(999),
  });
  spawnNewStarSystem(other, DEFAULT_PHYSICS_CONFIG, 10, createSeededRng(777));

  const galaxyB = createGalaxy({
    targetObjectCount: 80,
    physics: DEFAULT_PHYSICS_CONFIG,
    rng: createSeededRng(42),
  });

  assert.equal(galaxyA.length, galaxyB.length);
  for (let i = 0; i < galaxyA.length; i++) {
    assert.equal(galaxyA[i].id, galaxyB[i].id);
    assert.equal(galaxyA[i].name, galaxyB[i].name);
    assert.deepEqual(galaxyA[i].position, galaxyB[i].position);
  }

  const bh = galaxyA.find((b) => b.type === 'black_hole');
  assert.ok(bh, 'Expected central black hole in galaxy');

  let totalMass = 0;
  let cmVx = 0;
  let cmVy = 0;
  for (const b of galaxyA) {
    totalMass += b.mass;
    cmVx += b.mass * b.velocity.x;
    cmVy += b.mass * b.velocity.y;
  }
  assert.ok(Math.abs(cmVx / totalMass) < 1e-9);
  assert.ok(Math.abs(cmVy / totalMass) < 1e-9);
});

test('spawnNewStarSystem creates a sun and planets with unique non-colliding IDs and emits a spawn effect', () => {
  const bodies = createGalaxy({
    targetObjectCount: 40,
    physics: DEFAULT_PHYSICS_CONFIG,
    rng: createSeededRng(101),
  });
  const existingIds = new Set(bodies.map((b) => b.id));
  const countBefore = bodies.length;

  const result = spawnNewStarSystem(bodies, DEFAULT_PHYSICS_CONFIG, 25, createSeededRng(202));

  assert.ok(result.spawnedBodies.length >= 3);
  assert.equal(result.spawnedBodies[0].type, 'sun');
  assert.ok(result.spawnedBodies.some((b) => b.type === 'planet'));
  assert.equal(bodies.length, countBefore + result.spawnedBodies.length);
  assert.equal(result.event.kind, 'spawn');

  for (const b of result.spawnedBodies) {
    assert.equal(existingIds.has(b.id), false, `Duplicate ID generated: ${b.id}`);
    existingIds.add(b.id);
  }
});

test('predictShipTrajectory swept collision detects a fast ship crossing a small planet during a coarse step', () => {
  // With horizon=30s and MAX_PRED_STEPS=600, each step is dt=0.05s.
  // At vx=1000 u/s, the ship advances 50u per step, jumping right over a radius-4 planet at x=25.
  const planet = makeBody('pl-small', 'planet', 25, 0, 0, 0, 0.001, 4);
  const ship = {
    position: { x: 0, y: 0 },
    velocity: { x: 1000, y: 0 },
    radius: 4,
  };

  const prediction = predictShipTrajectory(ship, [planet], 30.0, PHYSICS, 1.0, false);

  assert.ok(prediction.collision !== null, 'Expected swept collision detection to prevent tunneling');
  assert.equal(prediction.collision.colliderName, planet.name);
  assert.ok(
    prediction.collision.timeToImpact > 0.01 && prediction.collision.timeToImpact < 0.03,
    `Expected impact around 0.017s, got ${prediction.collision.timeToImpact}`,
  );
  assert.ok(
    Math.abs(prediction.collision.x - 17) < 1.5,
    `Expected impact near surface x=17, got ${prediction.collision.x}`,
  );
});

test('TrailBuffer clamps minimum capacity to 2 and clearTrail resets count and head', () => {
  const trail = createTrailBuffer(1);
  assert.equal(trail.capacity, 2);

  pushTrailPoint(trail, 10, 20);
  pushTrailPoint(trail, 30, 40);
  assert.equal(trail.count, 2);

  clearTrail(trail);
  assert.equal(trail.count, 0);
  assert.equal(trail.head, 0);

  let visitedCount = 0;
  forEachTrailPoint(trail, () => {
    visitedCount++;
  });
  assert.equal(visitedCount, 0);
});

test('createGalaxy and createGameState (plus new system spawn & contract refill) are 100% deterministic with SeededRng and never touch Math.random', () => {
  const originalRandom = Math.random;
  const buildWorld = (seed: string) => {
    const rng = new SeededRng(seed);
    const bodies = createGalaxy({
      targetObjectCount: 95,
      physics: DEFAULT_PHYSICS_CONFIG,
      rng: rng.fork('galaxy').next,
    });
    const state = createGameState(bodies, DEFAULT_PHYSICS_CONFIG, {
      rng: rng.fork('world').next,
    });
    return { rng, bodies, state };
  };

  let worldA: ReturnType<typeof buildWorld>;
  let worldB: ReturnType<typeof buildWorld>;
  let worldC: ReturnType<typeof buildWorld>;

  try {
    Math.random = () => {
      throw new Error('Unexpected call to Math.random during seeded world generation');
    };

    worldA = buildWorld('vibeorbital-seed-42');
    worldB = buildWorld('vibeorbital-seed-42');
    worldC = buildWorld('vibeorbital-seed-99');

    // Initial full state equality (bodies, stations, markets, contracts, asteroids, wormholes, player, timers)
    assert.deepEqual(worldA.bodies, worldB.bodies);
    assert.deepEqual(worldA.state, worldB.state);

    // Different seed produces distinct world across all generated categories
    assert.notDeepEqual(worldA.bodies, worldC.bodies);
    assert.notDeepEqual(worldA.state.stations, worldC.state.stations);
    assert.notDeepEqual(worldA.state.asteroids, worldC.state.asteroids);
    assert.notDeepEqual(worldA.state.wormholes, worldC.state.wormholes);
    assert.notDeepEqual(worldA.state.player.position, worldC.state.player.position);
    assert.notDeepEqual(
      worldA.state.stations[0].market,
      worldC.state.stations[0].market,
    );
    assert.notDeepEqual(
      worldA.state.stations[0].contracts,
      worldC.state.stations[0].contracts,
    );

    // Dynamic star system spawn + station/contract/asteroid generation stays deterministic
    const spawnRngA = worldA.rng.fork('spawn');
    const spawnRngB = worldB.rng.fork('spawn');
    const spawnedA = spawnNewStarSystem(
      worldA.bodies,
      DEFAULT_PHYSICS_CONFIG,
      12.5,
      spawnRngA.next,
    );
    const spawnedB = spawnNewStarSystem(
      worldB.bodies,
      DEFAULT_PHYSICS_CONFIG,
      12.5,
      spawnRngB.next,
    );
    onNewStarSystemSpawned(
      worldA.state,
      spawnedA.spawnedBodies,
      worldA.bodies,
      DEFAULT_PHYSICS_CONFIG,
      spawnRngA.next,
    );
    onNewStarSystemSpawned(
      worldB.state,
      spawnedB.spawnedBodies,
      worldB.bodies,
      DEFAULT_PHYSICS_CONFIG,
      spawnRngB.next,
    );
    assert.deepEqual(worldA.bodies, worldB.bodies);
    assert.deepEqual(worldA.state, worldB.state);

    // Refilling empty station contracts inside dockAtNearestStation is deterministic
    const prepareDock = (world: ReturnType<typeof buildWorld>) => {
      const st = world.state.stations[world.state.stations.length - 1];
      st.contracts = [];
      world.state.dockingStatus = {
        station: st,
        distance: 10,
        relSpeed: 0,
        maxDistance: 54,
        maxRelSpeed: 58,
        distanceOk: true,
        speedOk: true,
        canDock: true,
      };
      const docked = dockAtNearestStation(
        world.state,
        world.bodies,
        [],
        NOOP_AUDIO,
        world.rng.fork('dock').next,
      );
      assert.equal(docked, true);
    };

    prepareDock(worldA);
    prepareDock(worldB);
    assert.deepEqual(worldA.state, worldB.state);
  } finally {
    Math.random = originalRandom;
  }
});

test('stepGameWorld full simulation loop is strictly deterministic over 1320 ticks with identical seed and inputs', () => {
  const originalRandom = Math.random;
  const FIXED_DT = 1 / 120;
  const PHYS_DT = FIXED_DT * PHYSICS_TIME_SCALE;
  const TICKS = 1320; // 11 seconds of gameplay: triggers wave spawn, random event, firing, asteroid combat, movement

  const runSimulation = (seed: string) => {
    const runRng = new SeededRng(seed);
    const bodies = createGalaxy({
      targetObjectCount: 70,
      physics: DEFAULT_PHYSICS_CONFIG,
      rng: runRng.fork('galaxy').next,
    });
    const state = createGameState(bodies, DEFAULT_PHYSICS_CONFIG, {
      rng: runRng.fork('world').next,
    });
    // Pull first random event into the 11-second window so random events (rich asteroids / elite squad / solar storm) run too
    state.nextEventTimer = 4.0;
    const simRng = runRng.fork('sim');

    let totalEffects = 0;
    let totalShotsFired = 0;

    for (let tick = 0; tick < TICKS; tick++) {
      // Aim at nearest enemy or asteroid when present, otherwise sweep ahead of ship
      const px = state.player.position.x;
      const py = state.player.position.y;
      let aimX = px + Math.cos(tick * 0.02) * 300;
      let aimY = py + Math.sin(tick * 0.02) * 300;
      let bestDistSq = 900 * 900;

      for (let i = 0; i < state.enemies.length; i++) {
        const e = state.enemies[i];
        const dSq = (e.position.x - px) ** 2 + (e.position.y - py) ** 2;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          aimX = e.position.x;
          aimY = e.position.y;
        }
      }
      if (bestDistSq === 900 * 900) {
        for (let i = 0; i < state.asteroids.length; i++) {
          const a = state.asteroids[i];
          const dSq = (a.position.x - px) ** 2 + (a.position.y - py) ** 2;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            aimX = a.position.x;
            aimY = a.position.y;
          }
        }
      }

      const controls: PlayerControlsState = {
        up: tick % 180 < 90,
        down: false,
        left: tick % 240 < 40,
        right: tick % 240 >= 120 && tick % 240 < 160,
        boost: tick % 300 < 30,
        brake: false,
        firing: tick % 24 < 12,
        aimWorldX: aimX,
        aimWorldY: aimY,
      };

      stepVelocityVerlet(bodies, PHYS_DT, DEFAULT_PHYSICS_CONFIG);
      const colResult = resolveCollisionsAndEscapes(bodies, DEFAULT_PHYSICS_CONFIG);
      const prevProjCount = state.projectiles.length;
      const fx = stepGameWorld(
        state,
        controls,
        bodies,
        colResult.destroyedIds,
        FIXED_DT,
        PHYS_DT,
        DEFAULT_PHYSICS_CONFIG,
        NOOP_AUDIO,
        simRng.next,
      );
      totalEffects += fx.length;
      if (state.projectiles.length > prevProjCount) {
        totalShotsFired += state.projectiles.length - prevProjCount;
      }
    }

    return { bodies, state, simRngState: simRng.getState(), totalEffects, totalShotsFired };
  };

  try {
    Math.random = () => {
      throw new Error('Unexpected call to Math.random during seeded gameplay simulation');
    };

    const runA = runSimulation('vibeorbital-loop-seed-101');
    const runB = runSimulation('vibeorbital-loop-seed-101');
    const runC = runSimulation('vibeorbital-loop-seed-202');

    // Verify meaningful gameplay actually happened
    assert.ok(runA.state.waveCount >= 1, 'Expected at least one enemy wave to spawn');
    assert.ok(runA.state.enemies.length > 0, 'Expected enemies present during simulation');
    assert.ok(runA.totalShotsFired > 0, 'Expected player projectiles fired');
    assert.ok(runA.state.player.survivalTimeSec > 10, 'Expected simulation survival clock to advance');

    // Strict bit-for-bit equality across identical seeds
    assert.equal(runA.simRngState, runB.simRngState);
    assert.equal(runA.totalEffects, runB.totalEffects);
    assert.equal(runA.totalShotsFired, runB.totalShotsFired);
    assert.deepEqual(runA.bodies, runB.bodies);
    assert.deepEqual(runA.state, runB.state);

    // Distinct seed yields distinct end state
    assert.notEqual(runA.simRngState, runC.simRngState);
    assert.notDeepEqual(runA.state, runC.state);
  } finally {
    Math.random = originalRandom;
  }
});

test('seeded gameplay actions (asteroid drops, elite splitter rewards, bounty contracts, perks, hyperdrive, debug spawn) never call Math.random', () => {
  const originalRandom = Math.random;

  const runActions = (seed: string) => {
    const runRng = new SeededRng(seed);
    const bodies = createGalaxy({
      targetObjectCount: 60,
      physics: DEFAULT_PHYSICS_CONFIG,
      rng: runRng.fork('galaxy').next,
    });
    const state = createGameState(bodies, DEFAULT_PHYSICS_CONFIG, {
      rng: runRng.fork('world').next,
    });
    const simRng = runRng.fork('sim');
    const fx: ReturnType<typeof stepGameWorld> = [];

    // 1. Debug-spawn elite enemies and force splitter kill rewards + XP perk draft
    debugSpawnEnemies(state, bodies, 'dreadnought', 3, true, simRng.next);
    state.enemies[0].eliteAffix = 'splitter';
    state.enemies[0].hp = 0;
    awardEnemyKillRewards(state, state.enemies[0], fx, NOOP_AUDIO, true, simRng.next);

    // 2. Break several asteroids to exercise debris, iridium cargo & powerup drops
    for (let i = 0; i < Math.min(8, state.asteroids.length); i++) {
      damageAsteroid(state, state.asteroids[i], 999, fx, NOOP_AUDIO, true, simRng.next);
    }

    // 3. Pick perk if a draft opened
    if (state.player.pendingPerkChoices.length > 0) {
      selectPerkChoice(state, state.player.pendingPerkChoices[0], NOOP_AUDIO, simRng.next);
    }

    // 4. Accept a bounty contract (spawns bounty boss + escorts)
    const bounty = state.stations.flatMap((s) => s.contracts).find((c) => c.type === 'bounty');
    assert.ok(bounty, 'Expected a bounty contract to exist');
    assert.equal(
      acceptContract(state, bounty, bodies, DEFAULT_PHYSICS_CONFIG, NOOP_AUDIO, simRng.next),
      true,
    );

    // 5. Execute a hyperdrive jump to a non-target-system station
    state.player.debris += 100;
    const jumpTarget = state.stations.find(
      (s) => s.systemName && s.systemName !== bounty.targetSystemName,
    );
    assert.ok(jumpTarget, 'Expected a valid hyperdrive destination');
    assert.equal(
      executeHyperdriveJump(state, jumpTarget, fx, NOOP_AUDIO, simRng.next),
      true,
    );

    return { state, simRngState: simRng.getState(), effectCount: fx.length };
  };

  try {
    Math.random = () => {
      throw new Error('Unexpected call to Math.random during seeded gameplay actions');
    };

    const a = runActions('actions-seed-7');
    const b = runActions('actions-seed-7');
    const c = runActions('actions-seed-8');

    assert.equal(a.simRngState, b.simRngState);
    assert.equal(a.effectCount, b.effectCount);
    assert.deepEqual(a.state, b.state);
    assert.notDeepEqual(a.state, c.state);
  } finally {
    Math.random = originalRandom;
  }
});
