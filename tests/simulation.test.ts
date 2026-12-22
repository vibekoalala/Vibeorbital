import test from 'node:test';
import assert from 'node:assert/strict';

import { createTrailBuffer, type CelestialBody } from '../src/simulation/body';
import { minSegmentDistanceSq } from '../src/simulation/collisions';
import {
  circularSpeed,
  computeAccelerations,
  stepVelocityVerlet,
  type PhysicsConfig,
} from '../src/simulation/physics';
import { predictShipTrajectory } from '../src/simulation/prediction';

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
