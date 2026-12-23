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
  memoryUsedMb: number | null;
}

const MIN_DELTA_MS = 0.1;

function clampNonNegative(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

function clampDeltaMs(value: number): number {
  return Number.isFinite(value) && value > MIN_DELTA_MS ? value : MIN_DELTA_MS;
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

  constructor(capacity = 90) {
    this.capacity = Math.max(1, Math.floor(capacity));
    this.samples = new Array<PerfFrameSample | undefined>(this.capacity);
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
  }

  reset(): void {
    this.samples.fill(undefined);
    this.writeIndex = 0;
    this.count = 0;
  }

  getSnapshot(memoryUsedMb: number | null = null): PerfSnapshot {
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
        memoryUsedMb,
      };
    }

    const startIndex = this.count < this.capacity ? 0 : this.writeIndex;
    const historyWorkMs = new Array<number>(this.count);
    const historyBudgetMs = new Array<number>(this.count);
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

      historyWorkMs[i] = sample.workMs;
      historyBudgetMs[i] = sample.deltaMs;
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
      memoryUsedMb,
    };
  }
}
