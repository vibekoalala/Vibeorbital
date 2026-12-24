import { clamp, hillRadius } from '../core/math';
import type { BodyType, CelestialBody, Vec2 } from './body';
import { minSegmentDistanceSq } from './collisions';
import { accumulatePairwiseAccelerations, type PhysicsConfig } from './physics';

export interface TrajectoryPoint {
  x: number;
  y: number;
  t: number;
}

export interface PredictedCollision {
  x: number;
  y: number;
  timeToImpact: number;
  colliderName: string;
  colliderType: BodyType;
}

export interface RelativeBodyPath {
  bodyId: string;
  bodyName: string;
  bodyType: BodyType;
  color: number;
  orbitRadius: number;
}

export interface OrbitalApsis {
  x: number;
  y: number;
  t: number;
  distance: number;
}

export interface RelativeTrajectory {
  referenceBodyId: string;
  referenceBodyName: string;
  referenceBodyType: BodyType;
  referenceOrigin: Vec2;
  influenceRadius: number;
  points: TrajectoryPoint[];
  timeTicks: Vec2[];
  collisionPoint: Vec2 | null;
  periapsis: OrbitalApsis | null;
  apoapsis: OrbitalApsis | null;
  bodyPaths: RelativeBodyPath[];
}

export interface TrajectoryPrediction {
  points: TrajectoryPoint[];
  timeTicks: Vec2[];
  collision: PredictedCollision | null;
  systemRelative: RelativeTrajectory | null;
}

const SHIP_LOCAL_BODY_RANGE = 2_800;
const BASE_PRED_DT = 1 / 60;
const MAX_PRED_STEPS = 600;
const MAX_STORED_POINTS = 220;

const SUN_APPROACH_MIN_RADIUS = 1_150;
const SUN_APPROACH_MAX_RADIUS = 2_200;
const SUN_HILL_APPROACH_FACTOR = 1.2;
const SUN_DEFAULT_APPROACH_RADIUS = 1_800;
const SUN_ENCOUNTER_FACTOR = 0.9;
const SUN_HYSTERESIS_EXIT_FACTOR = 1.15;
const SUN_HYSTERESIS_SWITCH_MARGIN = 0.85;

// Reusable shadow SoA arrays for trajectory prediction.
let cap = 0;
let px = new Float64Array(0);
let py = new Float64Array(0);
let prevPx = new Float64Array(0);
let prevPy = new Float64Array(0);
let vx = new Float64Array(0);
let vy = new Float64Array(0);
let ax = new Float64Array(0);
let ay = new Float64Array(0);
let pax = new Float64Array(0);
let pay = new Float64Array(0);
let mass = new Float64Array(0);
let rad = new Float64Array(0);
let minDistSq = new Float64Array(0);

// Reusable scratch vectors to avoid per-step allocations during swept checks.
const tmpShipPrev: Vec2 = { x: 0, y: 0 };
const tmpShipCurr: Vec2 = { x: 0, y: 0 };
const tmpBodyPrev: Vec2 = { x: 0, y: 0 };
const tmpBodyCurr: Vec2 = { x: 0, y: 0 };

// Reusable flat history buffers for relative-frame projection (zero per-frame allocations).
let histCap = 0;
let histX = new Float64Array(0);
let histY = new Float64Array(0);

let tickCap = 0;
let tickX = new Float64Array(0);
let tickY = new Float64Array(0);

function ensureCapacity(n: number): void {
  if (n <= cap) return;
  cap = Math.max(n, Math.ceil(cap * 1.5), 96);
  px = new Float64Array(cap);
  py = new Float64Array(cap);
  prevPx = new Float64Array(cap);
  prevPy = new Float64Array(cap);
  vx = new Float64Array(cap);
  vy = new Float64Array(cap);
  ax = new Float64Array(cap);
  ay = new Float64Array(cap);
  pax = new Float64Array(cap);
  pay = new Float64Array(cap);
  mass = new Float64Array(cap);
  rad = new Float64Array(cap);
  minDistSq = new Float64Array(cap);
}

function ensureHistoryCapacity(samplesNeeded: number, n: number): void {
  const needed = samplesNeeded * n;
  if (needed <= histCap) return;
  histCap = Math.max(needed, Math.ceil(histCap * 1.5), 4096);
  histX = new Float64Array(histCap);
  histY = new Float64Array(histCap);
}

function ensureTickCapacity(ticksNeeded: number, n: number): void {
  const needed = ticksNeeded * n;
  if (needed <= tickCap) return;
  tickCap = Math.max(needed, Math.ceil(tickCap * 1.5), 1024);
  tickX = new Float64Array(tickCap);
  tickY = new Float64Array(tickCap);
}

function computeSunApproachRadius(sun: CelestialBody, blackHole: CelestialBody | null): number {
  if (!blackHole) return SUN_DEFAULT_APPROACH_RADIUS;
  const dist = Math.hypot(
    sun.position.x - blackHole.position.x,
    sun.position.y - blackHole.position.y,
  );
  const hRadius = hillRadius(dist, sun.mass, blackHole.mass);
  return clamp(
    hRadius * SUN_HILL_APPROACH_FACTOR,
    SUN_APPROACH_MIN_RADIUS,
    SUN_APPROACH_MAX_RADIUS,
  );
}

interface ReferenceSelection {
  index: number;
  radius: number;
}

/**
 * Selects the strongest solar-system SOI reference sun with hysteresis:
 * prefers a sun whose approach radius currently encloses the ship, otherwise
 * falls back to the deepest predicted encounter within `approachR * SUN_ENCOUNTER_FACTOR`.
 * If `previousSunId` is provided, that sun keeps a wider exit threshold and a
 * score advantage so the reference frame does not flicker near SOI boundaries.
 */
function selectReferenceSun(
  subset: readonly CelestialBody[],
  blackHole: CelestialBody | null,
  previousSunId: string | null,
): ReferenceSelection | null {
  let bestCurrentIdx = -1;
  let bestCurrentRadius = 0;
  let bestCurrentScore = Infinity;
  let bestEncounterIdx = -1;
  let bestEncounterRadius = 0;
  let bestEncounterScore = Infinity;

  for (let i = 0; i < subset.length; i++) {
    const b = subset[i];
    if (b.type !== 'sun') continue;
    const idx = i + 1;
    const approachR = computeSunApproachRadius(b, blackHole);
    const isPrev = previousSunId !== null && b.id === previousSunId;
    const effectiveApproachR = isPrev ? approachR * SUN_HYSTERESIS_EXIT_FACTOR : approachR;
    const dist0 = Math.hypot(histX[idx] - histX[0], histY[idx] - histY[0]);

    if (dist0 <= effectiveApproachR) {
      const rawScore = dist0 / approachR;
      const score = isPrev ? rawScore * SUN_HYSTERESIS_SWITCH_MARGIN : rawScore;
      if (score < bestCurrentScore) {
        bestCurrentScore = score;
        bestCurrentIdx = idx;
        bestCurrentRadius = approachR;
      }
    } else if (bestCurrentIdx === -1) {
      const encounterR = approachR * SUN_ENCOUNTER_FACTOR;
      const effectiveEncounterR = isPrev ? encounterR * SUN_HYSTERESIS_EXIT_FACTOR : encounterR;
      const minD = Math.sqrt(minDistSq[idx]);
      if (minD <= effectiveEncounterR) {
        const rawScore = minD / encounterR;
        const score = isPrev ? rawScore * SUN_HYSTERESIS_SWITCH_MARGIN : rawScore;
        if (score < bestEncounterScore) {
          bestEncounterScore = score;
          bestEncounterIdx = idx;
          bestEncounterRadius = approachR;
        }
      }
    }
  }

  if (bestCurrentIdx !== -1) {
    return { index: bestCurrentIdx, radius: bestCurrentRadius };
  }
  if (bestEncounterIdx !== -1) {
    return { index: bestEncounterIdx, radius: bestEncounterRadius };
  }
  return null;
}

function refineApsisAtIndex(
  points: readonly TrajectoryPoint[],
  index: number,
  originX: number,
  originY: number,
  dPrev: number,
  dCurr: number,
  dNext: number,
): OrbitalApsis {
  const denom = dPrev - 2 * dCurr + dNext;
  let offset = 0;
  if (Math.abs(denom) > 1e-9) {
    offset = clamp((0.5 * (dPrev - dNext)) / denom, -0.5, 0.5);
  }

  const pCurr = points[index];
  const neighbor = offset >= 0 ? points[index + 1] : points[index - 1];
  const frac = Math.abs(offset);
  const x = pCurr.x + (neighbor.x - pCurr.x) * frac;
  const y = pCurr.y + (neighbor.y - pCurr.y) * frac;
  const t = pCurr.t + (neighbor.t - pCurr.t) * frac;
  const distance = Math.hypot(x - originX, y - originY);

  return { x, y, t, distance };
}

/**
 * Detects the closest local minimum (periapsis) and farthest local maximum (apoapsis)
 * of radial distance to `(originX, originY)` along a sampled relative trajectory.
 * Only interior turning points are considered so monotonic escapes or horizon cutoffs
 * are not misreported as apsides.
 */
function findRelativeApsides(
  points: readonly TrajectoryPoint[],
  originX: number,
  originY: number,
): { periapsis: OrbitalApsis | null; apoapsis: OrbitalApsis | null } {
  const len = points.length;
  if (len < 3) {
    return { periapsis: null, apoapsis: null };
  }

  let periapsis: OrbitalApsis | null = null;
  let apoapsis: OrbitalApsis | null = null;

  let dPrev = Math.hypot(points[0].x - originX, points[0].y - originY);
  let dCurr = Math.hypot(points[1].x - originX, points[1].y - originY);

  for (let i = 1; i < len - 1; i++) {
    const dNext = Math.hypot(points[i + 1].x - originX, points[i + 1].y - originY);

    if (dCurr <= dPrev && dCurr < dNext) {
      const candidate = refineApsisAtIndex(points, i, originX, originY, dPrev, dCurr, dNext);
      if (!periapsis || candidate.distance < periapsis.distance) {
        periapsis = candidate;
      }
    } else if (dCurr >= dPrev && dCurr > dNext) {
      const candidate = refineApsisAtIndex(points, i, originX, originY, dPrev, dCurr, dNext);
      if (!apoapsis || candidate.distance > apoapsis.distance) {
        apoapsis = candidate;
      }
    }

    dPrev = dCurr;
    dCurr = dNext;
  }

  return { periapsis, apoapsis };
}

function buildRelativeTrajectory(
  refIdx: number,
  refBody: CelestialBody,
  influenceRadius: number,
  n: number,
  sampleCount: number,
  tickCount: number,
  worldPoints: TrajectoryPoint[],
  hasCollision: boolean,
  subset: CelestialBody[],
  childBodyIndices: number[],
): RelativeTrajectory {
  const originX = histX[refIdx];
  const originY = histY[refIdx];

  const relPoints: TrajectoryPoint[] = new Array(sampleCount);
  for (let s = 0; s < sampleCount; s++) {
    const base = s * n;
    relPoints[s] = {
      x: originX + (histX[base] - histX[base + refIdx]),
      y: originY + (histY[base] - histY[base + refIdx]),
      t: worldPoints[s].t,
    };
  }

  const relTicks: Vec2[] = new Array(tickCount);
  for (let k = 0; k < tickCount; k++) {
    const base = k * n;
    relTicks[k] = {
      x: originX + (tickX[base] - tickX[base + refIdx]),
      y: originY + (tickY[base] - tickY[base + refIdx]),
    };
  }

  const collisionPoint: Vec2 | null =
    hasCollision && sampleCount > 0
      ? { x: relPoints[sampleCount - 1].x, y: relPoints[sampleCount - 1].y }
      : null;

  const { periapsis, apoapsis } = findRelativeApsides(relPoints, originX, originY);

  const bodyPaths: RelativeBodyPath[] = [];
  for (let c = 0; c < childBodyIndices.length; c++) {
    const idx = childBodyIndices[c];
    const body = subset[idx - 1];
    const orbitRadius = Math.hypot(histX[idx] - originX, histY[idx] - originY);
    bodyPaths.push({
      bodyId: body.id,
      bodyName: body.name,
      bodyType: body.type,
      color: body.glowColor ?? body.color,
      orbitRadius,
    });
  }

  return {
    referenceBodyId: refBody.id,
    referenceBodyName: refBody.name,
    referenceBodyType: refBody.type,
    referenceOrigin: { x: originX, y: originY },
    influenceRadius,
    points: relPoints,
    timeTicks: relTicks,
    collisionPoint,
    periapsis,
    apoapsis,
    bodyPaths,
  };
}

/**
 * Predicts the future N-body trajectory of the player ship (zero gravitational mass)
 * over `horizonSeconds` using a fast shadow Velocity-Verlet rollout including the
 * black hole, all suns, and all nearby planets/moons.
 *
 * Also computes a sun-relative trajectory (sun SOI + planetary orbital rings) when
 * approaching or inside a solar system, with hysteresis on `previousSystemReferenceId`.
 */
export function predictShipTrajectory(
  ship: { position: Vec2; velocity: Vec2; radius: number },
  bodies: CelestialBody[],
  horizonSeconds: number,
  config: PhysicsConfig,
  physicsTimeScale = 1.0,
  includeRelativeFrames = true,
  previousSystemReferenceId: string | null = null,
): TrajectoryPrediction {
  const shipX = ship.position.x;
  const shipY = ship.position.y;
  const localRangeSq = SHIP_LOCAL_BODY_RANGE * SHIP_LOCAL_BODY_RANGE;

  let blackHole: CelestialBody | null = null;
  const nearbySunNames = new Set<string>();
  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    if (b.type === 'black_hole') {
      blackHole = b;
    } else if (b.type === 'sun') {
      const dx = b.position.x - shipX;
      const dy = b.position.y - shipY;
      if (dx * dx + dy * dy <= localRangeSq) {
        nearbySunNames.add(b.name);
      }
    }
  }

  const subset: CelestialBody[] = [];
  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    if (b.type === 'black_hole' || b.type === 'sun') {
      subset.push(b);
      continue;
    }

    if (b.type === 'planet' && b.systemName && nearbySunNames.has(b.systemName)) {
      subset.push(b);
      continue;
    }

    const dx = b.position.x - shipX;
    const dy = b.position.y - shipY;
    if (dx * dx + dy * dy <= localRangeSq) {
      subset.push(b);
    }
  }

  const n = 1 + subset.length;
  ensureCapacity(n);

  const { G, softening } = config;
  const softeningSq = softening * softening;

  // Index 0 is the massless player ship.
  px[0] = shipX;
  py[0] = shipY;
  vx[0] = ship.velocity.x;
  vy[0] = ship.velocity.y;
  mass[0] = 0;
  rad[0] = ship.radius;
  ax[0] = 0;
  ay[0] = 0;
  minDistSq[0] = 0;

  for (let i = 0; i < subset.length; i++) {
    const b = subset[i];
    const idx = i + 1;
    px[idx] = b.position.x;
    py[idx] = b.position.y;
    vx[idx] = b.velocity.x;
    vy[idx] = b.velocity.y;
    mass[idx] = b.mass;
    rad[idx] = b.radius;
    ax[idx] = 0;
    ay[idx] = 0;
    const dx0 = b.position.x - shipX;
    const dy0 = b.position.y - shipY;
    minDistSq[idx] = dx0 * dx0 + dy0 * dy0;
  }

  // Initial accelerations for the shadow subset.
  accumulatePairwiseAccelerations(n, px, py, mass, ax, ay, G, softeningSq);

  const rawSteps = Math.max(1, Math.ceil((horizonSeconds * physicsTimeScale) / BASE_PRED_DT));
  const steps = Math.min(MAX_PRED_STEPS, rawSteps);
  const realStepDt = horizonSeconds / steps;
  const dt = realStepDt * physicsTimeScale;
  const halfDt = 0.5 * dt;
  const halfDtSq = 0.5 * dt * dt;
  const sampleStride = Math.max(1, Math.ceil(steps / MAX_STORED_POINTS));

  const maxSamples = Math.ceil(steps / sampleStride) + 3;
  const maxTicks = Math.max(4, Math.ceil(horizonSeconds) + 2);
  ensureHistoryCapacity(maxSamples, n);
  ensureTickCapacity(maxTicks, n);

  const points: TrajectoryPoint[] = [{ x: px[0], y: py[0], t: 0 }];
  const timeTicks: Vec2[] = [];
  let sampleCount = 0;
  let tickCount = 0;

  // Record initial state at sample 0.
  for (let i = 0; i < n; i++) {
    histX[i] = px[i];
    histY[i] = py[i];
  }
  sampleCount = 1;

  let nextTickTime = 1.0;
  let collision: PredictedCollision | null = null;

  for (let step = 1; step <= steps; step++) {
    const t = step * realStepDt;

    for (let i = 0; i < n; i++) {
      prevPx[i] = px[i];
      prevPy[i] = py[i];
      pax[i] = ax[i];
      pay[i] = ay[i];
      px[i] += vx[i] * dt + pax[i] * halfDtSq;
      py[i] += vy[i] * dt + pay[i] * halfDtSq;
      ax[i] = 0;
      ay[i] = 0;
    }

    accumulatePairwiseAccelerations(n, px, py, mass, ax, ay, G, softeningSq);

    for (let i = 0; i < n; i++) {
      vx[i] += (pax[i] + ax[i]) * halfDt;
      vy[i] += (pay[i] + ay[i]) * halfDt;
    }

    const sx = px[0];
    const sy = py[0];
    const sr = rad[0];
    tmpShipPrev.x = prevPx[0];
    tmpShipPrev.y = prevPy[0];
    tmpShipCurr.x = sx;
    tmpShipCurr.y = sy;

    let bestHitU = Infinity;
    let bestHitIdx = -1;

    for (let j = 1; j < n; j++) {
      tmpBodyPrev.x = prevPx[j];
      tmpBodyPrev.y = prevPy[j];
      tmpBodyCurr.x = px[j];
      tmpBodyCurr.y = py[j];

      const dSq = minSegmentDistanceSq(tmpShipPrev, tmpShipCurr, tmpBodyPrev, tmpBodyCurr);
      if (dSq < minDistSq[j]) {
        minDistSq[j] = dSq;
      }

      const minDist = sr + rad[j];
      if (dSq <= minDist * minDist) {
        const p0x = prevPx[0] - prevPx[j];
        const p0y = prevPy[0] - prevPy[j];
        const ddx = sx - px[j] - p0x;
        const ddy = sy - py[j] - p0y;
        const a = ddx * ddx + ddy * ddy;
        const b = p0x * ddx + p0y * ddy;
        const c = p0x * p0x + p0y * p0y - minDist * minDist;

        let uHit = 0;
        if (c > 0 && a > 1e-12) {
          const disc = Math.max(0, b * b - a * c);
          uHit = clamp((-b - Math.sqrt(disc)) / a, 0, 1);
        }

        if (uHit < bestHitU) {
          bestHitU = uHit;
          bestHitIdx = j;
        }
      }
    }

    if (bestHitIdx !== -1) {
      const collider = subset[bestHitIdx - 1];
      const tHit = (step - 1 + bestHitU) * realStepDt;
      const hx = prevPx[0] + bestHitU * (sx - prevPx[0]);
      const hy = prevPy[0] + bestHitU * (sy - prevPy[0]);
      collision = {
        x: hx,
        y: hy,
        timeToImpact: tHit,
        colliderName: collider.name,
        colliderType: collider.type,
      };
      points.push({ x: hx, y: hy, t: tHit });
      const base = sampleCount * n;
      for (let k = 0; k < n; k++) {
        histX[base + k] = prevPx[k] + bestHitU * (px[k] - prevPx[k]);
        histY[base + k] = prevPy[k] + bestHitU * (py[k] - prevPy[k]);
      }
      sampleCount++;
      break;
    }

    if (step % sampleStride === 0 || step === steps) {
      points.push({ x: sx, y: sy, t });
      const base = sampleCount * n;
      for (let k = 0; k < n; k++) {
        histX[base + k] = px[k];
        histY[base + k] = py[k];
      }
      sampleCount++;
    }

    if (t >= nextTickTime && nextTickTime <= horizonSeconds + 1e-6) {
      timeTicks.push({ x: sx, y: sy });
      if (tickCount < maxTicks) {
        const tBase = tickCount * n;
        for (let k = 0; k < n; k++) {
          tickX[tBase + k] = px[k];
          tickY[tBase + k] = py[k];
        }
        tickCount++;
      }
      nextTickTime += 1.0;
    }
  }

  if (!includeRelativeFrames) {
    return { points, timeTicks, collision, systemRelative: null };
  }

  // Select active solar system reference (sun) with hysteresis: prefer sun whose SOI
  // the ship is currently inside, otherwise pick a sun whose SOI the predicted trajectory enters.
  const sunSelection = selectReferenceSun(subset, blackHole, previousSystemReferenceId);

  let systemRelative: RelativeTrajectory | null = null;

  if (sunSelection !== null) {
    const refSunIdx = sunSelection.index;
    const refSunRadius = sunSelection.radius;
    const refSunBody = subset[refSunIdx - 1];
    const planetIndices: number[] = [];
    const maxUnlabeledPlanetDist = refSunRadius * 0.75;
    for (let i = 0; i < subset.length; i++) {
      const b = subset[i];
      if (b.type !== 'planet') continue;
      const idx = i + 1;
      const matchesName = Boolean(b.systemName && b.systemName === refSunBody.name);
      if (matchesName) {
        planetIndices.push(idx);
      } else if (!b.systemName) {
        const dSun = Math.hypot(histX[idx] - histX[refSunIdx], histY[idx] - histY[refSunIdx]);
        if (dSun <= maxUnlabeledPlanetDist) {
          planetIndices.push(idx);
        }
      }
    }

    systemRelative = buildRelativeTrajectory(
      refSunIdx,
      refSunBody,
      refSunRadius,
      n,
      sampleCount,
      tickCount,
      points,
      collision !== null,
      subset,
      planetIndices,
    );
  }

  return { points, timeTicks, collision, systemRelative };
}
