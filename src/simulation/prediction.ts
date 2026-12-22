import type { BodyType, CelestialBody, Vec2 } from './body';
import type { PhysicsConfig } from './physics';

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

export interface TrajectoryPrediction {
  points: TrajectoryPoint[];
  timeTicks: Vec2[];
  collision: PredictedCollision | null;
}

const LOCAL_BODY_RANGE = 2_400;
const SHIP_LOCAL_BODY_RANGE = 2_800;
const BASE_PRED_DT = 1 / 60;
const MAX_PRED_STEPS = 600;
const MAX_STORED_POINTS = 220;

// Reusable shadow SoA arrays for trajectory prediction.
let cap = 0;
let px = new Float64Array(0);
let py = new Float64Array(0);
let vx = new Float64Array(0);
let vy = new Float64Array(0);
let ax = new Float64Array(0);
let ay = new Float64Array(0);
let pax = new Float64Array(0);
let pay = new Float64Array(0);
let mass = new Float64Array(0);
let rad = new Float64Array(0);

function ensureCapacity(n: number): void {
  if (n <= cap) return;
  cap = Math.max(n, Math.ceil(cap * 1.5), 96);
  px = new Float64Array(cap);
  py = new Float64Array(cap);
  vx = new Float64Array(cap);
  vy = new Float64Array(cap);
  ax = new Float64Array(cap);
  ay = new Float64Array(cap);
  pax = new Float64Array(cap);
  pay = new Float64Array(cap);
  mass = new Float64Array(cap);
  rad = new Float64Array(cap);
}

/**
 * Predicts the future N-body trajectory of the selected body over `horizonSeconds`
 * using a fast shadow Velocity-Verlet rollout including the black hole, all suns,
 * and all nearby planets/moons.
 */
export function predictTrajectory(
  bodies: CelestialBody[],
  selectedId: string,
  horizonSeconds: number,
  config: PhysicsConfig,
  physicsTimeScale = 1.0,
): TrajectoryPrediction | null {
  const selected = bodies.find((b) => b.id === selectedId);
  if (!selected) return null;

  const selX = selected.position.x;
  const selY = selected.position.y;
  const localRangeSq = LOCAL_BODY_RANGE * LOCAL_BODY_RANGE;

  const subset: CelestialBody[] = [selected];
  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    if (b.id === selectedId) continue;

    if (b.type === 'black_hole' || b.type === 'sun') {
      subset.push(b);
      continue;
    }

    const dx = b.position.x - selX;
    const dy = b.position.y - selY;
    if (dx * dx + dy * dy <= localRangeSq) {
      subset.push(b);
    }
  }

  const n = subset.length;
  ensureCapacity(n);

  const { G, softening } = config;
  const softeningSq = softening * softening;

  for (let i = 0; i < n; i++) {
    const b = subset[i];
    px[i] = b.position.x;
    py[i] = b.position.y;
    vx[i] = b.velocity.x;
    vy[i] = b.velocity.y;
    mass[i] = b.mass;
    rad[i] = b.radius;
    ax[i] = 0;
    ay[i] = 0;
  }

  // Initial accelerations for the shadow subset.
  for (let i = 0; i < n; i++) {
    const xi = px[i];
    const yi = py[i];
    const mi = mass[i];
    let axi = ax[i];
    let ayi = ay[i];

    for (let j = i + 1; j < n; j++) {
      const dx = px[j] - xi;
      const dy = py[j] - yi;
      const distSq = dx * dx + dy * dy + softeningSq;
      const invDist3 = 1 / (distSq * Math.sqrt(distSq));
      const fI = G * mass[j] * invDist3;
      const fJ = G * mi * invDist3;
      axi += dx * fI;
      ayi += dy * fI;
      ax[j] -= dx * fJ;
      ay[j] -= dy * fJ;
    }

    ax[i] = axi;
    ay[i] = ayi;
  }

  const rawSteps = Math.max(1, Math.ceil((horizonSeconds * physicsTimeScale) / BASE_PRED_DT));
  const steps = Math.min(MAX_PRED_STEPS, rawSteps);
  const realStepDt = horizonSeconds / steps;
  const dt = realStepDt * physicsTimeScale;
  const halfDt = 0.5 * dt;
  const halfDtSq = 0.5 * dt * dt;
  const sampleStride = Math.max(1, Math.ceil(steps / MAX_STORED_POINTS));

  const points: TrajectoryPoint[] = [{ x: px[0], y: py[0], t: 0 }];
  const timeTicks: Vec2[] = [];
  let nextTickTime = 1.0;
  let collision: PredictedCollision | null = null;

  for (let step = 1; step <= steps; step++) {
    const t = step * realStepDt;

    for (let i = 0; i < n; i++) {
      pax[i] = ax[i];
      pay[i] = ay[i];
      px[i] += vx[i] * dt + pax[i] * halfDtSq;
      py[i] += vy[i] * dt + pay[i] * halfDtSq;
      ax[i] = 0;
      ay[i] = 0;
    }

    for (let i = 0; i < n; i++) {
      const xi = px[i];
      const yi = py[i];
      const mi = mass[i];
      let axi = ax[i];
      let ayi = ay[i];

      for (let j = i + 1; j < n; j++) {
        const dx = px[j] - xi;
        const dy = py[j] - yi;
        const distSq = dx * dx + dy * dy + softeningSq;
        const invDist3 = 1 / (distSq * Math.sqrt(distSq));
        const fI = G * mass[j] * invDist3;
        const fJ = G * mi * invDist3;
        axi += dx * fI;
        ayi += dy * fI;
        ax[j] -= dx * fJ;
        ay[j] -= dy * fJ;
      }

      ax[i] = axi;
      ay[i] = ayi;
    }

    for (let i = 0; i < n; i++) {
      vx[i] += (pax[i] + ax[i]) * halfDt;
      vy[i] += (pay[i] + ay[i]) * halfDt;
    }

    // Check predicted impact with the selected body (index 0).
    const sx = px[0];
    const sy = py[0];
    const sr = rad[0];

    for (let j = 1; j < n; j++) {
      const dx = px[j] - sx;
      const dy = py[j] - sy;
      const minDist = sr + rad[j];
      if (dx * dx + dy * dy <= minDist * minDist) {
        const collider = subset[j];
        collision = {
          x: sx,
          y: sy,
          timeToImpact: t,
          colliderName: collider.name,
          colliderType: collider.type,
        };
        points.push({ x: sx, y: sy, t });
        break;
      }
    }

    if (collision) break;

    if (step % sampleStride === 0 || step === steps) {
      points.push({ x: sx, y: sy, t });
    }

    if (t >= nextTickTime && nextTickTime <= horizonSeconds + 1e-6) {
      timeTicks.push({ x: sx, y: sy });
      nextTickTime += 1.0;
    }
  }

  return { points, timeTicks, collision };
}

/**
 * Predicts the future N-body trajectory of the player ship (zero gravitational mass)
 * over `horizonSeconds` using a fast shadow Velocity-Verlet rollout including the
 * black hole, all suns, and all nearby planets/moons.
 */
export function predictShipTrajectory(
  ship: { position: Vec2; velocity: Vec2; radius: number },
  bodies: CelestialBody[],
  horizonSeconds: number,
  config: PhysicsConfig,
  physicsTimeScale = 1.0,
): TrajectoryPrediction {
  const shipX = ship.position.x;
  const shipY = ship.position.y;
  const localRangeSq = SHIP_LOCAL_BODY_RANGE * SHIP_LOCAL_BODY_RANGE;

  const subset: CelestialBody[] = [];
  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    if (b.type === 'black_hole' || b.type === 'sun') {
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
  }

  // Initial accelerations for the shadow subset.
  for (let i = 0; i < n; i++) {
    const xi = px[i];
    const yi = py[i];
    const mi = mass[i];
    let axi = ax[i];
    let ayi = ay[i];

    for (let j = i + 1; j < n; j++) {
      const dx = px[j] - xi;
      const dy = py[j] - yi;
      const distSq = dx * dx + dy * dy + softeningSq;
      const invDist3 = 1 / (distSq * Math.sqrt(distSq));
      const fI = G * mass[j] * invDist3;
      const fJ = G * mi * invDist3;
      axi += dx * fI;
      ayi += dy * fI;
      ax[j] -= dx * fJ;
      ay[j] -= dy * fJ;
    }

    ax[i] = axi;
    ay[i] = ayi;
  }

  const rawSteps = Math.max(1, Math.ceil((horizonSeconds * physicsTimeScale) / BASE_PRED_DT));
  const steps = Math.min(MAX_PRED_STEPS, rawSteps);
  const realStepDt = horizonSeconds / steps;
  const dt = realStepDt * physicsTimeScale;
  const halfDt = 0.5 * dt;
  const halfDtSq = 0.5 * dt * dt;
  const sampleStride = Math.max(1, Math.ceil(steps / MAX_STORED_POINTS));

  const points: TrajectoryPoint[] = [{ x: px[0], y: py[0], t: 0 }];
  const timeTicks: Vec2[] = [];
  let nextTickTime = 1.0;
  let collision: PredictedCollision | null = null;

  for (let step = 1; step <= steps; step++) {
    const t = step * realStepDt;

    for (let i = 0; i < n; i++) {
      pax[i] = ax[i];
      pay[i] = ay[i];
      px[i] += vx[i] * dt + pax[i] * halfDtSq;
      py[i] += vy[i] * dt + pay[i] * halfDtSq;
      ax[i] = 0;
      ay[i] = 0;
    }

    for (let i = 0; i < n; i++) {
      const xi = px[i];
      const yi = py[i];
      const mi = mass[i];
      let axi = ax[i];
      let ayi = ay[i];

      for (let j = i + 1; j < n; j++) {
        const dx = px[j] - xi;
        const dy = py[j] - yi;
        const distSq = dx * dx + dy * dy + softeningSq;
        const invDist3 = 1 / (distSq * Math.sqrt(distSq));
        const fI = G * mass[j] * invDist3;
        const fJ = G * mi * invDist3;
        axi += dx * fI;
        ayi += dy * fI;
        ax[j] -= dx * fJ;
        ay[j] -= dy * fJ;
      }

      ax[i] = axi;
      ay[i] = ayi;
    }

    for (let i = 0; i < n; i++) {
      vx[i] += (pax[i] + ax[i]) * halfDt;
      vy[i] += (pay[i] + ay[i]) * halfDt;
    }

    const sx = px[0];
    const sy = py[0];
    const sr = rad[0];

    for (let j = 1; j < n; j++) {
      const dx = px[j] - sx;
      const dy = py[j] - sy;
      const minDist = sr + rad[j];
      if (dx * dx + dy * dy <= minDist * minDist) {
        const collider = subset[j - 1];
        collision = {
          x: sx,
          y: sy,
          timeToImpact: t,
          colliderName: collider.name,
          colliderType: collider.type,
        };
        points.push({ x: sx, y: sy, t });
        break;
      }
    }

    if (collision) break;

    if (step % sampleStride === 0 || step === steps) {
      points.push({ x: sx, y: sy, t });
    }

    if (t >= nextTickTime && nextTickTime <= horizonSeconds + 1e-6) {
      timeTicks.push({ x: sx, y: sy });
      nextTickTime += 1.0;
    }
  }

  return { points, timeTicks, collision };
}
