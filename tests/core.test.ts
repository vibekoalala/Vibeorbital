import test from 'node:test';
import assert from 'node:assert/strict';

import { NOOP_AUDIO } from '../src/core/audio';
import { createStepContext, type Rng } from '../src/core/context';
import {
  clamp,
  computeCircularOrbitState,
  hillRadius,
  isInBounds,
  lerp,
  randRange,
} from '../src/core/math';
import { normalizeSeed, parseSeedParam, SeededRng } from '../src/core/rng';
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

test('normalizeSeed hashes strings, floats, non-finite numbers, and normalizes integers to uint32', () => {
  assert.equal(normalizeSeed(0), 0);
  assert.equal(normalizeSeed(42), 42);
  assert.equal(normalizeSeed(-1), 0xffffffff);
  assert.equal(normalizeSeed(Number.NaN), 0);
  assert.equal(normalizeSeed(Number.POSITIVE_INFINITY), 0);
  assert.equal(normalizeSeed(Number.NEGATIVE_INFINITY), 0);

  const floatA = normalizeSeed(3.14159);
  const floatB = normalizeSeed(3.14159);
  assert.equal(floatA, floatB);
  assert.ok(Number.isInteger(floatA) && floatA >= 0 && floatA <= 0xffffffff);
  assert.notEqual(normalizeSeed(3.14159), normalizeSeed(2.71828));

  const strA = normalizeSeed('vibeorbital-seed-alpha');
  const strB = normalizeSeed('vibeorbital-seed-alpha');
  const strC = normalizeSeed('vibeorbital-seed-beta');
  assert.equal(strA, strB);
  assert.ok(Number.isInteger(strA) && strA >= 0 && strA <= 0xffffffff);
  assert.notEqual(strA, strC);
});

test('SeededRng.next is deterministic, stays in [0, 1[, works detached, and diverges across seeds', () => {
  const rngA = new SeededRng('galaxy-42');
  const rngB = new SeededRng('galaxy-42');
  const rngC = new SeededRng('galaxy-43');

  const detachedNext: Rng = rngB.next;
  const seqA: number[] = [];
  const seqB: number[] = [];
  const seqC: number[] = [];
  for (let i = 0; i < 64; i++) {
    const a = rngA.next();
    const b = detachedNext();
    const c = rngC.next();
    assert.ok(a >= 0 && a < 1);
    assert.equal(a, b);
    seqA.push(a);
    seqB.push(b);
    seqC.push(c);
  }
  assert.deepEqual(seqA, seqB);
  assert.notDeepEqual(seqA, seqC);
});

test('SeededRng getState/setState replays exact sequences and rejects non-finite states', () => {
  const rng = new SeededRng(12345);
  for (let i = 0; i < 10; i++) {
    rng.next();
  }

  const savedState = rng.getState();
  assert.ok(Number.isInteger(savedState) && savedState >= 0 && savedState <= 0xffffffff);

  const expected = Array.from({ length: 16 }, () => rng.next());

  // Restore on same instance
  rng.setState(savedState);
  const replayedSame = Array.from({ length: 16 }, () => rng.next());
  assert.deepEqual(replayedSame, expected);

  // Restore on fresh instance
  const fresh = new SeededRng(0);
  fresh.setState(savedState);
  const replayedFresh = Array.from({ length: 16 }, () => fresh.next());
  assert.deepEqual(replayedFresh, expected);

  assert.throws(() => rng.setState(Number.NaN), RangeError);
  assert.throws(() => rng.setState(Number.POSITIVE_INFINITY), RangeError);
});

test('SeededRng.fork produces deterministic, independent streams without mutating parent state', () => {
  const parentA = new SeededRng('run-1');
  const parentB = new SeededRng('run-1');
  const initialState = parentA.getState();

  const worldA = parentA.fork('world');
  const worldB = parentB.fork('world');
  const spawning = parentA.fork('spawning');
  const combat = parentA.fork('combat');

  const worldSeqA = Array.from({ length: 12 }, () => worldA.next());
  const worldSeqB = Array.from({ length: 12 }, () => worldB.next());
  const spawningSeq = Array.from({ length: 12 }, () => spawning.next());
  const combatSeq = Array.from({ length: 12 }, () => combat.next());

  assert.deepEqual(worldSeqA, worldSeqB);
  assert.notDeepEqual(worldSeqA, spawningSeq);
  assert.notDeepEqual(worldSeqA, combatSeq);
  assert.notDeepEqual(spawningSeq, combatSeq);

  // Parent state must remain untouched by forking and consuming children
  assert.equal(parentA.getState(), initialState);
  assert.equal(parentA.next(), parentB.next());
});

test('parseSeedParam parses integers, strings, whitespace, and missing values consistently with SeededRng', () => {
  assert.equal(parseSeedParam(null), null);
  assert.equal(parseSeedParam(undefined), null);
  assert.equal(parseSeedParam(''), null);
  assert.equal(parseSeedParam('   '), null);

  assert.equal(parseSeedParam('42'), 42);
  assert.equal(parseSeedParam('  42  '), 42);
  assert.equal(parseSeedParam('-7'), -7);
  assert.equal(parseSeedParam('vibe-run-alpha'), 'vibe-run-alpha');
  assert.equal(parseSeedParam('  vibe-run-alpha  '), 'vibe-run-alpha');
  assert.equal(parseSeedParam('3.14'), '3.14');
  assert.equal(parseSeedParam('9999999999999999999999999'), '9999999999999999999999999');

  // Round-trip: uint32 seed formatted as string parses back to identical SeededRng stream
  const parsed = parseSeedParam('2849103841');
  assert.equal(parsed, 2849103841);
  assert.equal(new SeededRng(parsed!).next(), new SeededRng(2849103841).next());
});
