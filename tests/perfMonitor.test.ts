import assert from 'node:assert/strict';
import test from 'node:test';
import { PerfMonitor, type PerfFrameSample } from '../src/perf/perfMonitor';

function makeSample(overrides: Partial<PerfFrameSample> = {}): PerfFrameSample {
  return {
    deltaMs: 1000 / 60,
    workMs: 4,
    simMs: 1.5,
    predictionMs: 0.5,
    renderMs: 1.5,
    hudMs: 0.5,
    substeps: 1,
    substepsClamped: false,
    entities: {
      bodies: 5,
      enemies: 12,
      projectiles: 40,
      debris: 10,
      asteroids: 25,
    },
    ...overrides,
  };
}

function assertApprox(actual: number, expected: number, eps = 1e-6): void {
  assert.ok(
    Math.abs(actual - expected) <= eps,
    `Expected ${actual} to be within ${eps} of ${expected}`,
  );
}

test('empty PerfMonitor returns zeroed snapshot with 100% margin', () => {
  const monitor = new PerfMonitor(10);
  const snap = monitor.getSnapshot();

  assert.equal(snap.sampleCount, 0);
  assert.equal(snap.fps, 0);
  assert.equal(snap.fps1PctLow, 0);
  assert.equal(snap.frameBudgetMs, 0);
  assert.equal(snap.avgWorkMs, 0);
  assert.equal(snap.peakWorkMs, 0);
  assert.equal(snap.loadPct, 0);
  assert.equal(snap.marginPct, 100);
  assert.equal(snap.marginMs, 0);
  assert.deepEqual(snap.breakdown, {
    simMs: 0,
    predictionMs: 0,
    renderMs: 0,
    hudMs: 0,
  });
  assert.equal(snap.avgSubsteps, 0);
  assert.equal(snap.maxSubsteps, 0);
  assert.equal(snap.clampedFrames, 0);
  assert.deepEqual(snap.entities, {
    bodies: 0,
    enemies: 0,
    projectiles: 0,
    debris: 0,
    asteroids: 0,
  });
  assert.deepEqual(snap.historyWorkMs, []);
  assert.deepEqual(snap.historyBudgetMs, []);
  assert.equal(snap.memoryUsedMb, null);
});

test('computes FPS, 1% low, load, and margin on a nominal 60 Hz window', () => {
  const monitor = new PerfMonitor(90);
  const budget = 1000 / 60;

  for (let i = 0; i < 59; i += 1) {
    monitor.recordFrame(makeSample({ deltaMs: budget, workMs: 4 }));
  }
  monitor.recordFrame(makeSample({ deltaMs: 40, workMs: 10 }));

  const snap = monitor.getSnapshot(128.5);
  const expectedBudget = (59 * budget + 40) / 60;
  const expectedWork = (59 * 4 + 10) / 60;
  const expectedLoad = (expectedWork / expectedBudget) * 100;

  assert.equal(snap.sampleCount, 60);
  assertApprox(snap.frameBudgetMs, expectedBudget);
  assertApprox(snap.fps, 1000 / expectedBudget);
  assertApprox(snap.fps1PctLow, 1000 / 40);
  assertApprox(snap.avgWorkMs, expectedWork);
  assert.equal(snap.peakWorkMs, 10);
  assertApprox(snap.loadPct, expectedLoad);
  assertApprox(snap.marginPct, 100 - expectedLoad);
  assertApprox(snap.marginMs, expectedBudget - expectedWork);
  assert.equal(snap.memoryUsedMb, 128.5);
});

test('clamps negative values and enforces minimum deltaMs of 0.1 ms', () => {
  const monitor = new PerfMonitor(5);
  monitor.recordFrame(
    makeSample({
      deltaMs: 0,
      workMs: -3,
      simMs: -1,
      predictionMs: -2,
      renderMs: -0.5,
      hudMs: -0.1,
      substeps: -4,
      entities: { bodies: -1, enemies: 2, projectiles: 0, debris: 0, asteroids: 0 },
    }),
  );

  const snap = monitor.getSnapshot();
  assertApprox(snap.frameBudgetMs, 0.1);
  assertApprox(snap.fps, 10_000);
  assert.equal(snap.avgWorkMs, 0);
  assert.deepEqual(snap.breakdown, {
    simMs: 0,
    predictionMs: 0,
    renderMs: 0,
    hudMs: 0,
  });
  assert.equal(snap.avgSubsteps, 0);
  assert.equal(snap.entities.bodies, 0);
  assert.equal(snap.entities.enemies, 2);
});

test('overload (>100% load) clamps marginPct and marginMs to 0', () => {
  const monitor = new PerfMonitor(10);
  monitor.recordFrame(makeSample({ deltaMs: 16, workMs: 24 }));
  monitor.recordFrame(makeSample({ deltaMs: 16, workMs: 20 }));

  const snap = monitor.getSnapshot();
  assertApprox(snap.avgWorkMs, 22);
  assertApprox(snap.loadPct, (22 / 16) * 100);
  assert.ok(snap.loadPct > 100);
  assert.equal(snap.marginPct, 0);
  assert.equal(snap.marginMs, 0);
});

test('averages breakdown phases and tracks substeps and clampedFrames', () => {
  const monitor = new PerfMonitor(10);
  monitor.recordFrame(
    makeSample({
      simMs: 2,
      predictionMs: 1,
      renderMs: 3,
      hudMs: 0.5,
      substeps: 1,
      substepsClamped: false,
    }),
  );
  monitor.recordFrame(
    makeSample({
      simMs: 6,
      predictionMs: 3,
      renderMs: 5,
      hudMs: 1.5,
      substeps: 4,
      substepsClamped: true,
    }),
  );

  const snap = monitor.getSnapshot();
  assertApprox(snap.breakdown.simMs, 4);
  assertApprox(snap.breakdown.predictionMs, 2);
  assertApprox(snap.breakdown.renderMs, 4);
  assertApprox(snap.breakdown.hudMs, 1);
  assertApprox(snap.avgSubsteps, 2.5);
  assert.equal(snap.maxSubsteps, 4);
  assert.equal(snap.clampedFrames, 1);
});

test('circular buffer overwrites oldest samples and keeps chronological history', () => {
  // 10ms bucket -> each frame (>=10ms) flushes a bucket; 30ms duration -> 3 buckets max
  const monitor = new PerfMonitor(3, 0.03, 10);
  monitor.recordFrame(
    makeSample({
      deltaMs: 10,
      workMs: 1,
      entities: { bodies: 1, enemies: 1, projectiles: 1, debris: 1, asteroids: 1 },
    }),
  );
  monitor.recordFrame(
    makeSample({
      deltaMs: 12,
      workMs: 2,
      entities: { bodies: 2, enemies: 2, projectiles: 2, debris: 2, asteroids: 2 },
    }),
  );
  monitor.recordFrame(
    makeSample({
      deltaMs: 14,
      workMs: 3,
      entities: { bodies: 3, enemies: 3, projectiles: 3, debris: 3, asteroids: 3 },
    }),
  );
  monitor.recordFrame(
    makeSample({
      deltaMs: 16,
      workMs: 4,
      entities: { bodies: 4, enemies: 4, projectiles: 4, debris: 4, asteroids: 4 },
    }),
  );

  const snap = monitor.getSnapshot();
  assert.equal(snap.sampleCount, 3);
  assert.deepEqual(snap.historyWorkMs, [2, 3, 4]);
  assert.deepEqual(snap.historyBudgetMs, [12, 14, 16]);
  assert.deepEqual(snap.entities, {
    bodies: 4,
    enemies: 4,
    projectiles: 4,
    debris: 4,
    asteroids: 4,
  });
});

test('30s sparkline history aggregates 200ms buckets up to 150 points', () => {
  const monitor = new PerfMonitor(90, 30, 200);

  // Feed 32 seconds at 50 Hz (20 ms/frame -> 10 frames per 200 ms bucket -> 160 buckets total)
  for (let b = 0; b < 160; b += 1) {
    for (let f = 0; f < 10; f += 1) {
      monitor.recordFrame(makeSample({ deltaMs: 20, workMs: b + 1 }));
    }
  }

  const snap = monitor.getSnapshot();
  assert.equal(snap.historyDurationSec, 30);
  assert.equal(snap.historyMaxPoints, 150);
  assert.equal(snap.historyWorkMs.length, 150);
  assert.equal(snap.historyBudgetMs.length, 150);
  // Oldest 10 buckets (1..10) were overwritten; remaining are 11..160
  assertApprox(snap.historyWorkMs[0], 11);
  assertApprox(snap.historyWorkMs[149], 160);
  assertApprox(snap.historyBudgetMs[0], 20);
});

test('reset clears buffered samples and returns empty state', () => {
  const monitor = new PerfMonitor(5);
  monitor.recordFrame(makeSample({ workMs: 8, substepsClamped: true }));
  monitor.recordFrame(makeSample({ workMs: 12, substepsClamped: false }));

  monitor.reset();
  const snap = monitor.getSnapshot();

  assert.equal(snap.sampleCount, 0);
  assert.equal(snap.marginPct, 100);
  assert.equal(snap.clampedFrames, 0);
  assert.deepEqual(snap.historyWorkMs, []);
  assert.deepEqual(snap.historyBudgetMs, []);
});
