export interface PerfEntityCounts {
  bodies: number;
  enemies: number;
  projectiles: number;
  debris: number;
  asteroids: number;
}

export interface PerfFrameSample {
  deltaMs: number;
  workMs: number;
  simMs: number;
  predictionMs: number;
  renderMs: number;
  hudMs: number;
  substeps: number;
  substepsClamped: boolean;
  entities: PerfEntityCounts;
}

export interface PerfBreakdown {
  simMs: number;
  predictionMs: number;
  renderMs: number;
  hudMs: number;
}

export interface PerfSnapshot {
  sampleCount: number;
  fps: number;
  fps1PctLow: number;
  frameBudgetMs: number;
  avgWorkMs: number;
  peakWorkMs: number;
  loadPct: number;
  marginPct: number;
  marginMs: number;
  breakdown: PerfBreakdown;
  avgSubsteps: number;
  maxSubsteps: number;
  clampedFrames: number;
  entities: PerfEntityCounts;
  historyWorkMs: number[];
  historyBudgetMs: number[];
  historyDurationSec: number;
  historyMaxPoints: number;
  memoryUsedMb: number | null;
}

const MIN_DELTA_MS = 0.1;
const DEFAULT_HISTORY_DURATION_SEC = 30;
const DEFAULT_HISTORY_BUCKET_MS = 200;

interface HistoryPoint {
  workMs: number;
  budgetMs: number;
}

function clampNonNegative(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

function clampDeltaMs(value: number): number {
  return Number.isFinite(value) && value > MIN_DELTA_MS ? value : MIN_DELTA_MS;
}

export function normalizeMemoryUsedMb(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

export function readMemoryUsedMb(perf: Performance = performance): number | null {
  const perfWithMemory = perf as Performance & {
    memory?: { usedJSHeapSize?: number };
  };
  const usedBytes = perfWithMemory?.memory?.usedJSHeapSize;
  if (typeof usedBytes !== 'number' || !Number.isFinite(usedBytes) || usedBytes <= 0) {
    return null;
  }
  return usedBytes / (1024 * 1024);
}

function emptyEntities(): PerfEntityCounts {
  return {
    bodies: 0,
    enemies: 0,
    projectiles: 0,
    debris: 0,
    asteroids: 0,
  };
}

function copyEntities(entities: PerfEntityCounts): PerfEntityCounts {
  return {
    bodies: clampNonNegative(entities.bodies),
    enemies: clampNonNegative(entities.enemies),
    projectiles: clampNonNegative(entities.projectiles),
    debris: clampNonNegative(entities.debris),
    asteroids: clampNonNegative(entities.asteroids),
  };
}

/**
 * Pure (DOM-free) circular-buffer frame performance tracker.
 */
export class PerfMonitor {
  private readonly capacity: number;
  private readonly samples: Array<PerfFrameSample | undefined>;
  private writeIndex = 0;
  private count = 0;

  private readonly historyDurationSec: number;
  private readonly historyBucketMs: number;
  private readonly historyCapacity: number;
  private readonly history: Array<HistoryPoint | undefined>;
  private historyWriteIndex = 0;
  private historyCount = 0;
  private bucketElapsedMs = 0;
  private bucketWorkSum = 0;
  private bucketBudgetSum = 0;
  private bucketFrames = 0;

  constructor(
    capacity = 90,
    historyDurationSec = DEFAULT_HISTORY_DURATION_SEC,
    historyBucketMs = DEFAULT_HISTORY_BUCKET_MS,
  ) {
    this.capacity = Math.max(1, Math.floor(capacity));
    this.samples = new Array<PerfFrameSample | undefined>(this.capacity);

    this.historyDurationSec = Math.max(0.01, historyDurationSec);
    this.historyBucketMs = Math.max(10, historyBucketMs);
    this.historyCapacity = Math.max(
      1,
      Math.round((this.historyDurationSec * 1000) / this.historyBucketMs),
    );
    this.history = new Array<HistoryPoint | undefined>(this.historyCapacity);
  }

  recordFrame(sample: PerfFrameSample): void {
    const normalized: PerfFrameSample = {
      deltaMs: clampDeltaMs(sample.deltaMs),
      workMs: clampNonNegative(sample.workMs),
      simMs: clampNonNegative(sample.simMs),
      predictionMs: clampNonNegative(sample.predictionMs),
      renderMs: clampNonNegative(sample.renderMs),
      hudMs: clampNonNegative(sample.hudMs),
      substeps: clampNonNegative(sample.substeps),
      substepsClamped: Boolean(sample.substepsClamped),
      entities: copyEntities(sample.entities),
    };

    this.samples[this.writeIndex] = normalized;
    this.writeIndex = (this.writeIndex + 1) % this.capacity;
    if (this.count < this.capacity) {
      this.count += 1;
    }

    // Accumulate into the 30s time-bucketed sparkline history
    this.bucketElapsedMs += normalized.deltaMs;
    this.bucketWorkSum += normalized.workMs;
    this.bucketBudgetSum += normalized.deltaMs;
    this.bucketFrames += 1;

    if (this.bucketElapsedMs >= this.historyBucketMs) {
      this.history[this.historyWriteIndex] = {
        workMs: this.bucketWorkSum / this.bucketFrames,
        budgetMs: this.bucketBudgetSum / this.bucketFrames,
      };
      this.historyWriteIndex = (this.historyWriteIndex + 1) % this.historyCapacity;
      if (this.historyCount < this.historyCapacity) {
        this.historyCount += 1;
      }
      this.bucketElapsedMs = 0;
      this.bucketWorkSum = 0;
      this.bucketBudgetSum = 0;
      this.bucketFrames = 0;
    }
  }

  reset(): void {
    this.samples.fill(undefined);
    this.writeIndex = 0;
    this.count = 0;

    this.history.fill(undefined);
    this.historyWriteIndex = 0;
    this.historyCount = 0;
    this.bucketElapsedMs = 0;
    this.bucketWorkSum = 0;
    this.bucketBudgetSum = 0;
    this.bucketFrames = 0;
  }

  getSnapshot(memoryUsedMb: number | null = null): PerfSnapshot {
    const normalizedMemoryMb = normalizeMemoryUsedMb(memoryUsedMb);
    if (this.count === 0) {
      return {
        sampleCount: 0,
        fps: 0,
        fps1PctLow: 0,
        frameBudgetMs: 0,
        avgWorkMs: 0,
        peakWorkMs: 0,
        loadPct: 0,
        marginPct: 100,
        marginMs: 0,
        breakdown: {
          simMs: 0,
          predictionMs: 0,
          renderMs: 0,
          hudMs: 0,
        },
        avgSubsteps: 0,
        maxSubsteps: 0,
        clampedFrames: 0,
        entities: emptyEntities(),
        historyWorkMs: [],
        historyBudgetMs: [],
        historyDurationSec: this.historyDurationSec,
        historyMaxPoints: this.historyCapacity,
        memoryUsedMb: normalizedMemoryMb,
      };
    }

    const startIndex = this.count < this.capacity ? 0 : this.writeIndex;
    const sortedDeltasDesc = new Array<number>(this.count);

    let sumDeltaMs = 0;
    let sumWorkMs = 0;
    let peakWorkMs = 0;
    let sumSimMs = 0;
    let sumPredictionMs = 0;
    let sumRenderMs = 0;
    let sumHudMs = 0;
    let sumSubsteps = 0;
    let maxSubsteps = 0;
    let clampedFrames = 0;
    let lastEntities = emptyEntities();

    for (let i = 0; i < this.count; i += 1) {
      const idx = (startIndex + i) % this.capacity;
      const sample = this.samples[idx]!;

      sortedDeltasDesc[i] = sample.deltaMs;

      sumDeltaMs += sample.deltaMs;
      sumWorkMs += sample.workMs;
      if (sample.workMs > peakWorkMs) peakWorkMs = sample.workMs;

      sumSimMs += sample.simMs;
      sumPredictionMs += sample.predictionMs;
      sumRenderMs += sample.renderMs;
      sumHudMs += sample.hudMs;

      sumSubsteps += sample.substeps;
      if (sample.substeps > maxSubsteps) maxSubsteps = sample.substeps;
      if (sample.substepsClamped) clampedFrames += 1;

      if (i === this.count - 1) {
        lastEntities = copyEntities(sample.entities);
      }
    }

    const frameBudgetMs = sumDeltaMs / this.count;
    const fps = 1000 / frameBudgetMs;

    sortedDeltasDesc.sort((a, b) => b - a);
    const worstCount = Math.max(1, Math.ceil(this.count * 0.01));
    let worstDeltaSum = 0;
    for (let i = 0; i < worstCount; i += 1) {
      worstDeltaSum += sortedDeltasDesc[i];
    }
    const fps1PctLow = 1000 / (worstDeltaSum / worstCount);

    const avgWorkMs = sumWorkMs / this.count;
    const loadPct = (avgWorkMs / frameBudgetMs) * 100;
    const marginPct = Math.max(0, 100 - loadPct);
    const marginMs = Math.max(0, frameBudgetMs - avgWorkMs);

    const hasPendingBucket = this.bucketFrames > 0;
    const totalHistoryLen = this.historyCount + (hasPendingBucket ? 1 : 0);
    const historyWorkMs = new Array<number>(totalHistoryLen);
    const historyBudgetMs = new Array<number>(totalHistoryLen);
    const historyStart =
      this.historyCount < this.historyCapacity ? 0 : this.historyWriteIndex;

    for (let i = 0; i < this.historyCount; i += 1) {
      const idx = (historyStart + i) % this.historyCapacity;
      const point = this.history[idx]!;
      historyWorkMs[i] = point.workMs;
      historyBudgetMs[i] = point.budgetMs;
    }
    if (hasPendingBucket) {
      historyWorkMs[this.historyCount] = this.bucketWorkSum / this.bucketFrames;
      historyBudgetMs[this.historyCount] = this.bucketBudgetSum / this.bucketFrames;
    }

    return {
      sampleCount: this.count,
      fps,
      fps1PctLow,
      frameBudgetMs,
      avgWorkMs,
      peakWorkMs,
      loadPct,
      marginPct,
      marginMs,
      breakdown: {
        simMs: sumSimMs / this.count,
        predictionMs: sumPredictionMs / this.count,
        renderMs: sumRenderMs / this.count,
        hudMs: sumHudMs / this.count,
      },
      avgSubsteps: sumSubsteps / this.count,
      maxSubsteps,
      clampedFrames,
      entities: lastEntities,
      historyWorkMs,
      historyBudgetMs,
      historyDurationSec: this.historyDurationSec,
      historyMaxPoints: this.historyCapacity,
      memoryUsedMb: normalizedMemoryMb,
    };
  }
}
