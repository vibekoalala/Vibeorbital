import test from 'node:test';
import assert from 'node:assert/strict';

import {
  BASE_BLACK_HOLE_MASS,
  BASE_BLACK_HOLE_RADIUS,
  MAX_BLACK_HOLE_RADIUS,
} from '../src/simulation/constants';
import {
  ESCAPE_DISTANCE,
  resolveCollisionsAndEscapes,
} from '../src/simulation/collisions';
import type { PhysicsConfig } from '../src/simulation/physics';
import { createTestBody } from './helpers/fixtures';

const PHYSICS: PhysicsConfig = { G: 1000, softening: 1.2 };

test('resolveCollisionsAndEscapes idle step returns zero counts and empty collections', () => {
  const bh = createTestBody({
    id: 'black-hole',
    type: 'black_hole',
    mass: BASE_BLACK_HOLE_MASS,
    radius: BASE_BLACK_HOLE_RADIUS,
    position: { x: 0, y: 0 },
  });
  const planet = createTestBody({
    id: 'pl-1',
    type: 'planet',
    mass: 20,
    radius: 6,
    position: { x: 1_500, y: 0 },
    velocity: { x: 0, y: 120 },
  });
  const bodies = [bh, planet];

  const result = resolveCollisionsAndEscapes(bodies, PHYSICS);

  assert.equal(bodies.length, 2);
  assert.equal(result.mergersCount, 0);
  assert.equal(result.supernovasCount, 0);
  assert.equal(result.solarImpactsCount, 0);
  assert.equal(result.accretionsCount, 0);
  assert.equal(result.escapesCount, 0);
  assert.equal(result.destroyedIds.size, 0);
  assert.equal(result.radiusChangedIds.size, 0);
  assert.equal(result.idRemap.size, 0);
  assert.equal(result.effects.length, 0);
});

test('black hole accretion conserves mass and momentum, caps radius at MAX_BLACK_HOLE_RADIUS, and emits accretion effect', () => {
  const bh = createTestBody({
    id: 'black-hole',
    type: 'black_hole',
    mass: BASE_BLACK_HOLE_MASS,
    radius: BASE_BLACK_HOLE_RADIUS,
    position: { x: 0, y: 0 },
    velocity: { x: 10, y: -5 },
  });
  const victim = createTestBody({
    id: 'sun-1',
    type: 'sun',
    mass: 500_000,
    radius: 25,
    color: 0xffe484,
    position: { x: 40, y: 0 },
    velocity: { x: -90, y: 55 },
  });

  const expectedMass = bh.mass + victim.mass;
  const expectedVx = (bh.mass * bh.velocity.x + victim.mass * victim.velocity.x) / expectedMass;
  const expectedVy = (bh.mass * bh.velocity.y + victim.mass * victim.velocity.y) / expectedMass;

  const bodies = [bh, victim];
  const res = resolveCollisionsAndEscapes(bodies, PHYSICS);

  assert.equal(res.accretionsCount, 1);
  assert.equal(res.destroyedIds.has('sun-1'), true);
  assert.equal(res.radiusChangedIds.has('black-hole'), true);
  assert.deepEqual(bodies, [bh]);
  assert.equal(bh.mass, expectedMass);
  assert.ok(Math.abs(bh.velocity.x - expectedVx) < 1e-9);
  assert.ok(Math.abs(bh.velocity.y - expectedVy) < 1e-9);
  assert.ok(bh.radius > BASE_BLACK_HOLE_RADIUS && bh.radius <= MAX_BLACK_HOLE_RADIUS);
  assert.equal(res.effects.length, 1);
  assert.equal(res.effects[0].kind, 'accretion');

  // Extreme mass accretion must clamp radius to MAX_BLACK_HOLE_RADIUS.
  const hugeVictim = createTestBody({
    id: 'sun-huge',
    type: 'sun',
    mass: 50_000_000,
    radius: 30,
    position: { x: 10, y: 0 },
  });
  bodies.push(hugeVictim);
  const resCap = resolveCollisionsAndEscapes(bodies, PHYSICS);
  assert.equal(resCap.accretionsCount, 1);
  assert.equal(bh.radius, MAX_BLACK_HOLE_RADIUS);
});

test('sun + sun supernova destroys both suns, vaporizes nearby planet, pushes distant body, and emits supernova & vaporize effects', () => {
  const sunA = createTestBody({
    id: 'sun-a',
    type: 'sun',
    mass: 20_000,
    radius: 25,
    position: { x: -10, y: 0 },
  });
  const sunB = createTestBody({
    id: 'sun-b',
    type: 'sun',
    mass: 20_000,
    radius: 25,
    position: { x: 10, y: 0 },
  });
  const nearPlanet = createTestBody({
    id: 'pl-near',
    type: 'planet',
    mass: 15,
    radius: 5,
    position: { x: 120, y: 0 },
  });
  const distantPlanet = createTestBody({
    id: 'pl-distant',
    type: 'planet',
    mass: 20,
    radius: 6,
    position: { x: 600, y: 0 },
    velocity: { x: 0, y: 0 },
  });
  const farPlanet = createTestBody({
    id: 'pl-far',
    type: 'planet',
    mass: 20,
    radius: 6,
    position: { x: 2_000, y: 0 },
    velocity: { x: 0, y: 0 },
  });

  const bodies = [sunA, sunB, nearPlanet, distantPlanet, farPlanet];
  const res = resolveCollisionsAndEscapes(bodies, PHYSICS);

  assert.equal(res.supernovasCount, 1);
  assert.equal(res.destroyedIds.has('sun-a'), true);
  assert.equal(res.destroyedIds.has('sun-b'), true);
  assert.equal(res.destroyedIds.has('pl-near'), true);
  assert.equal(res.destroyedIds.has('pl-distant'), false);
  assert.equal(res.destroyedIds.has('pl-far'), false);

  assert.deepEqual(
    bodies.map((b) => b.id),
    ['pl-distant', 'pl-far'],
  );

  // Distant planet inside blastRadius (1500) receives radial outward delta-v.
  assert.ok(distantPlanet.velocity.x > 40, `Expected radial push, got vx=${distantPlanet.velocity.x}`);
  assert.ok(Math.abs(distantPlanet.velocity.y) < 1e-9);

  // Far planet outside blastRadius (1500) is unaffected.
  assert.equal(farPlanet.velocity.x, 0);
  assert.equal(farPlanet.velocity.y, 0);

  const kinds = res.effects.map((e) => e.kind);
  assert.ok(kinds.includes('vaporize'));
  assert.ok(kinds.includes('supernova'));
});

test('sun + planet solar impact absorbs mass and momentum, removes planet, and emits solar_impact effect', () => {
  const sun = createTestBody({
    id: 'sun-1',
    type: 'sun',
    mass: 20_000,
    radius: 25,
    position: { x: 0, y: 0 },
    velocity: { x: 10, y: 20 },
  });
  const planet = createTestBody({
    id: 'pl-1',
    type: 'planet',
    mass: 50,
    radius: 6,
    position: { x: 20, y: 0 },
    velocity: { x: -100, y: -40 },
  });

  const expectedMass = sun.mass + planet.mass;
  const expectedVx = (sun.mass * sun.velocity.x + planet.mass * planet.velocity.x) / expectedMass;
  const expectedVy = (sun.mass * sun.velocity.y + planet.mass * planet.velocity.y) / expectedMass;

  const bodies = [sun, planet];
  const res = resolveCollisionsAndEscapes(bodies, PHYSICS);

  assert.equal(res.solarImpactsCount, 1);
  assert.equal(res.destroyedIds.has('pl-1'), true);
  assert.deepEqual(bodies, [sun]);
  assert.equal(sun.mass, expectedMass);
  assert.ok(Math.abs(sun.velocity.x - expectedVx) < 1e-9);
  assert.ok(Math.abs(sun.velocity.y - expectedVy) < 1e-9);
  assert.equal(res.effects.length, 1);
  assert.equal(res.effects[0].kind, 'solar_impact');
  assert.equal(res.effects[0].x, 25);
  assert.equal(res.effects[0].y, 0);
});

test('planet/moon merger conserves mass and momentum, promotes moon >= 8 to planet, and records remap & merge effect', () => {
  const moonA = createTestBody({
    id: 'mn-a',
    type: 'moon',
    mass: 6,
    radius: 2.5,
    position: { x: 0, y: 0 },
    velocity: { x: 12, y: -6 },
    mergeCount: 0,
  });
  const moonB = createTestBody({
    id: 'mn-b',
    type: 'moon',
    mass: 3,
    radius: 2.0,
    position: { x: 3, y: 0 },
    velocity: { x: -6, y: 12 },
    mergeCount: 1,
  });

  const totalMass = moonA.mass + moonB.mass;
  const expectedX = (moonA.position.x * moonA.mass + moonB.position.x * moonB.mass) / totalMass;
  const expectedVx = (moonA.velocity.x * moonA.mass + moonB.velocity.x * moonB.mass) / totalMass;
  const expectedVy = (moonA.velocity.y * moonA.mass + moonB.velocity.y * moonB.mass) / totalMass;
  const expectedRadius = Math.cbrt(moonA.radius ** 3 + moonB.radius ** 3);

  const bodies = [moonA, moonB];
  const res = resolveCollisionsAndEscapes(bodies, PHYSICS);

  assert.equal(res.mergersCount, 1);
  assert.deepEqual(bodies, [moonA]);
  assert.equal(moonA.mass, totalMass);
  assert.equal(moonA.type, 'planet');
  assert.equal(moonA.mergeCount, 2);
  assert.ok(Math.abs(moonA.position.x - expectedX) < 1e-9);
  assert.ok(Math.abs(moonA.velocity.x - expectedVx) < 1e-9);
  assert.ok(Math.abs(moonA.velocity.y - expectedVy) < 1e-9);
  assert.ok(Math.abs(moonA.radius - expectedRadius) < 1e-9);

  assert.equal(res.destroyedIds.has('mn-b'), true);
  assert.equal(res.radiusChangedIds.has('mn-a'), true);
  assert.equal(res.idRemap.get('mn-b'), 'mn-a');
  assert.equal(res.effects.length, 1);
  assert.equal(res.effects[0].kind, 'merge');
});

test('deep-space escape retires outward unbound bodies beyond ESCAPE_DISTANCE and retains bound or inward bodies', () => {
  const bh = createTestBody({
    id: 'black-hole',
    type: 'black_hole',
    mass: BASE_BLACK_HOLE_MASS,
    radius: BASE_BLACK_HOLE_RADIUS,
    position: { x: 0, y: 0 },
  });
  const farR = ESCAPE_DISTANCE + 2_000;

  // Specific energy = 0.5*v^2 - G*M/r. At r=67000, G*M/r ~= 67164 -> escape speed ~= 366.5.
  const unboundOutward = createTestBody({
    id: 'rogue-outward',
    type: 'planet',
    mass: 10,
    radius: 5,
    position: { x: farR, y: 0 },
    velocity: { x: 600, y: 0 },
  });
  const boundOutward = createTestBody({
    id: 'bound-outward',
    type: 'planet',
    mass: 10,
    radius: 5,
    position: { x: 0, y: farR },
    velocity: { x: 0, y: 10 },
  });
  const unboundInward = createTestBody({
    id: 'rogue-inward',
    type: 'planet',
    mass: 10,
    radius: 5,
    position: { x: -farR, y: 0 },
    velocity: { x: 600, y: 0 },
  });

  const bodies = [bh, unboundOutward, boundOutward, unboundInward];
  const res = resolveCollisionsAndEscapes(bodies, PHYSICS);

  assert.equal(res.escapesCount, 1);
  assert.equal(res.destroyedIds.has('rogue-outward'), true);
  assert.equal(res.destroyedIds.has('bound-outward'), false);
  assert.equal(res.destroyedIds.has('rogue-inward'), false);
  assert.deepEqual(
    bodies.map((b) => b.id),
    ['black-hole', 'bound-outward', 'rogue-inward'],
  );
});
