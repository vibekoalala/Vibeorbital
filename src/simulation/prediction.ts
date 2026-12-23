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
  points: Vec2[];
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
  bodyPaths: RelativeBodyPath[];
}

export interface TrajectoryPrediction {
  points: TrajectoryPoint[];
  timeTicks: Vec2[];
  collision: PredictedCollision | null;
  systemRelative: RelativeTrajectory | null;
  planetRelative: RelativeTrajectory | null;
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

const PLANET_APPROACH_MIN_RADIUS = 65;
const PLANET_APPROACH_MAX_RADIUS = 160;
const PLANET_HILL_APPROACH_FACTOR = 2.2;
const PLANET_DEFAULT_APPROACH_RADIUS = 110;
const PLANET_ENCOUNTER_FACTOR = 0.75;
const MOON_HOST_MAX_DIST = 45;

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

function computePlanetApproachRadius(planet: CelestialBody, hostSun: CelestialBody | null): number {
  if (!hostSun) return PLANET_DEFAULT_APPROACH_RADIUS;
  const dist = Math.hypot(
    planet.position.x - hostSun.position.x,
    planet.position.y - hostSun.position.y,
  );
  const hRadius = hillRadius(dist, planet.mass, hostSun.mass);
  return clamp(
    hRadius * PLANET_HILL_APPROACH_FACTOR,
    PLANET_APPROACH_MIN_RADIUS,
    PLANET_APPROACH_MAX_RADIUS,
  );
}

interface ReferenceSelection {
  index: number;
  radius: number;
}

/**
 * Selects the strongest SOI reference body of `bodyType`: prefers a body whose
 * approach radius currently encloses the ship, otherwise falls back to the
 * deepest predicted encounter within `approachR * encounterFactor`.
 */
function selectReferenceBody(
  subset: readonly CelestialBody[],
  bodyType: BodyType,
  encounterFactor: number,
  getApproachRadius: (body: CelestialBody) => number,
): ReferenceSelection | null {
  let bestCurrentIdx = -1;
  let bestCurrentRadius = 0;
  let bestCurrentScore = Infinity;
  let bestEncounterIdx = -1;
  let bestEncounterRadius = 0;
  let bestEncounterScore = Infinity;

  for (let i = 0; i < subset.length; i++) {
    const b = subset[i];
    if (b.type !== bodyType) continue;
    const idx = i + 1;
    const approachR = getApproachRadius(b);
    const dist0 = Math.hypot(histX[idx] - histX[0], histY[idx] - histY[0]);

    if (dist0 <= approachR) {
      const score = dist0 / approachR;
      if (score < bestCurrentScore) {
        bestCurrentScore = score;
        bestCurrentIdx = idx;
        bestCurrentRadius = approachR;
      }
    } else if (bestCurrentIdx === -1) {
      const encounterR = approachR * encounterFactor;
      const minD = Math.sqrt(minDistSq[idx]);
      if (minD <= encounterR) {
        const score = minD / encounterR;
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

  const bodyPaths: RelativeBodyPath[] = [];
  for (let c = 0; c < childBodyIndices.length; c++) {
    const idx = childBodyIndices[c];
    const body = subset[idx - 1];
    const orbitRadius = Math.hypot(histX[idx] - originX, histY[idx] - originY);
    const pts: Vec2[] = new Array(sampleCount);
    for (let s = 0; s < sampleCount; s++) {
      const base = s * n;
      pts[s] = {
        x: originX + (histX[base + idx] - histX[base + refIdx]),
        y: originY + (histY[base + idx] - histY[base + refIdx]),
      };
    }
    bodyPaths.push({
      bodyId: body.id,
      bodyName: body.name,
      bodyType: body.type,
      color: body.glowColor ?? body.color,
      orbitRadius,
      points: pts,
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
    bodyPaths,
  };
}

/**
 * Predicts the future N-body trajectory of the player ship (zero gravitational mass)
 * over `horizonSeconds` using a fast shadow Velocity-Verlet rollout including the
 * black hole, all suns, and all nearby planets/moons.
 *
 * Also computes KSP-style relative trajectories when approaching or inside a solar
 * system (sun reference frame + planetary paths) or a planet's local SOI.
 */
export function predictShipTrajectory(
  ship: { position: Vec2; velocity: Vec2; radius: number },
  bodies: CelestialBody[],
  horizonSeconds: number,
  config: PhysicsConfig,
  physicsTimeScale = 1.0,
  includeRelativeFrames = true,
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
    return { points, timeTicks, collision, systemRelative: null, planetRelative: null };
  }

  // Select active solar system reference (sun): prefer sun whose SOI the ship is currently inside,
  // otherwise pick a sun whose SOI the predicted trajectory enters.
  const sunSelection = selectReferenceBody(
    subset,
    'sun',
    SUN_ENCOUNTER_FACTOR,
    (b) => computeSunApproachRadius(b, blackHole),
  );

  let systemRelative: RelativeTrajectory | null = null;
  let refSunBody: CelestialBody | null = null;

  if (sunSelection !== null) {
    const refSunIdx = sunSelection.index;
    const refSunRadius = sunSelection.radius;
    refSunBody = subset[refSunIdx - 1];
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

  // Select optional planet-level SOI reference when close to or encountering a planet.
  const planetSelection = selectReferenceBody(
    subset,
    'planet',
    PLANET_ENCOUNTER_FACTOR,
    (b) => {
      let hostSun: CelestialBody | null = null;
      if (refSunBody && (!b.systemName || b.systemName === refSunBody.name)) {
        hostSun = refSunBody;
      } else if (b.systemName) {
        for (let s = 0; s < subset.length; s++) {
          if (subset[s].type === 'sun' && subset[s].name === b.systemName) {
            hostSun = subset[s];
            break;
          }
        }
      }
      return computePlanetApproachRadius(b, hostSun);
    },
  );

  let planetRelative: RelativeTrajectory | null = null;
  if (planetSelection !== null) {
    const refPlanetIdx = planetSelection.index;
    const refPlanetRadius = planetSelection.radius;
    const refPlanetBody = subset[refPlanetIdx - 1];
    const moonIndices: number[] = [];
    for (let i = 0; i < subset.length; i++) {
      const b = subset[i];
      if (b.type !== 'moon') continue;
      const idx = i + 1;
      const dPl = Math.hypot(histX[idx] - histX[refPlanetIdx], histY[idx] - histY[refPlanetIdx]);
      if (dPl <= MOON_HOST_MAX_DIST) {
        moonIndices.push(idx);
      }
    }

    planetRelative = buildRelativeTrajectory(
      refPlanetIdx,
      refPlanetBody,
      refPlanetRadius,
      n,
      sampleCount,
      tickCount,
      points,
      collision !== null,
      subset,
      moonIndices,
    );
  }

  return { points, timeTicks, collision, systemRelative, planetRelative };
}
