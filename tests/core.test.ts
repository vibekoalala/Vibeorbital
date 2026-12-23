import test from 'node:test';
import assert from 'node:assert/strict';

import { NOOP_AUDIO } from '../src/core/audio';
import { createStepContext } from '../src/core/context';
import {
  clamp,
  computeCircularOrbitState,
  hillRadius,
  isInBounds,
  lerp,
  randRange,
} from '../src/core/math';
import { createSeededRng } from './helpers/fixtures';

test('math helpers clamp, lerp, randRange, hillRadius, isInBounds, and computeCircularOrbitState work as expected', () => {
  assert.equal(clamp(-5, 0, 10), 0);
  assert.equal(clamp(15, 0, 10), 10);
  assert.equal(clamp(4, 0, 10), 4);

  assert.equal(lerp(10, 20, 0), 10);
  assert.equal(lerp(10, 20, 1), 20);
  assert.equal(lerp(10, 20, 0.25), 12.5);

  const rngA = createSeededRng(77);
  const rngB = createSeededRng(77);
  const vA = randRange(-50, 50, rngA);
  const vB = randRange(-50, 50, rngB);
  assert.equal(vA, vB);
  assert.ok(vA >= -50 && vA < 50);

  // Hill radius: dist * cbrt(mass / (3 * max(parentMass, 1)))
  assert.equal(hillRadius(300, 3, 1), 300);
  assert.equal(hillRadius(100, 24, 1), 200);

  const bounds = { minX: -10, maxX: 10, minY: -20, maxY: 20 };
  assert.equal(isInBounds(0, 0, 0, bounds), true);
  assert.equal(isInBounds(15, 0, 5, bounds), true);
  assert.equal(isInBounds(16, 0, 5, bounds), false);
  assert.equal(isInBounds(0, -25, 4, bounds), false);

  const ccw = computeCircularOrbitState(100, 200, 5, -3, 50, 0, 40, 1);
  assert.deepEqual(ccw, { x: 150, y: 200, vx: 5, vy: 37 });

  const cw = computeCircularOrbitState(100, 200, 5, -3, 50, Math.PI * 0.5, 40, -1);
  assert.ok(Math.abs(cw.x - 100) < 1e-12);
  assert.ok(Math.abs(cw.y - 250) < 1e-12);
  assert.ok(Math.abs(cw.vx - 45) < 1e-12);
  assert.ok(Math.abs(cw.vy - -3) < 1e-12);
});

test('createStepContext provides default NOOP_AUDIO, empty effects, and custom overrides', () => {
  const physics = { G: 1000, softening: 1.2 };
  const ctx = createStepContext(physics);
  assert.equal(ctx.physics, physics);
  assert.equal(ctx.audio, NOOP_AUDIO);
  assert.deepEqual(ctx.effects, []);
  assert.equal(ctx.rng, Math.random);

  // Calling NOOP_AUDIO methods does not throw
  assert.doesNotThrow(() => {
    ctx.audio.playShoot('pulse_cannon');
    ctx.audio.playExplosion(1, 0);
    ctx.audio.playSupernova(0);
    ctx.audio.playExtract();
  });

  const seeded = createSeededRng(1);
  const customCtx = createStepContext(physics, NOOP_AUDIO, [], seeded);
  assert.equal(customCtx.rng, seeded);
});
