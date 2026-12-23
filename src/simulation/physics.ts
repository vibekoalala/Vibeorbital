import type { CelestialBody, Vec2 } from './body';

export interface PhysicsConfig {
  /** Constante gravitationnelle (en unités de simulation) */
  G: number;
  /** Paramètre d'adoucissement pour éviter les singularités quand r -> 0 */
  softening: number;
}

// Reusable SoA scratch buffers to avoid allocations per physics substep.
let bufferCapacity = 0;
let posX = new Float64Array(0);
let posY = new Float64Array(0);
let accX = new Float64Array(0);
let accY = new Float64Array(0);
let prevAccX = new Float64Array(0);
let prevAccY = new Float64Array(0);
let massArr = new Float64Array(0);

function ensureCapacity(count: number): void {
  if (count <= bufferCapacity) return;
  bufferCapacity = Math.max(count, Math.ceil(bufferCapacity * 1.5), 128);
  posX = new Float64Array(bufferCapacity);
  posY = new Float64Array(bufferCapacity);
  accX = new Float64Array(bufferCapacity);
  accY = new Float64Array(bufferCapacity);
  prevAccX = new Float64Array(bufferCapacity);
  prevAccY = new Float64Array(bufferCapacity);
  massArr = new Float64Array(bufferCapacity);
}

/**
 * Accumulates pairwise Newtonian gravitational accelerations across `n` bodies
 * using pre-allocated SoA buffers. Expects `accX` and `accY` to be initialized
 * (typically zeroed) for indices `[0, n)` prior to invocation.
 */
export function accumulatePairwiseAccelerations(
  n: number,
  posX: Float64Array,
  posY: Float64Array,
  massArr: Float64Array,
  accX: Float64Array,
  accY: Float64Array,
  G: number,
  softeningSq: number,
): void {
  for (let i = 0; i < n; i++) {
    const xi = posX[i];
    const yi = posY[i];
    const mi = massArr[i];
    let axi = accX[i];
    let ayi = accY[i];

    for (let j = i + 1; j < n; j++) {
      const dx = posX[j] - xi;
      const dy = posY[j] - yi;
      const distSq = dx * dx + dy * dy + softeningSq;
      const invDist3 = 1 / (distSq * Math.sqrt(distSq));

      const factorI = G * massArr[j] * invDist3;
      const factorJ = G * mi * invDist3;

      axi += dx * factorI;
      ayi += dy * factorI;

      accX[j] -= dx * factorJ;
      accY[j] -= dy * factorJ;
    }

    accX[i] = axi;
    accY[i] = ayi;
  }
}

/**
 * Calcule les accélérations gravitationnelles pour chaque astre (N-corps).
 */
export function computeAccelerations(
  bodies: CelestialBody[],
  config: PhysicsConfig,
): void {
  const n = bodies.length;
  if (n === 0) return;

  ensureCapacity(n);
  const { G, softening } = config;
  const softeningSq = softening * softening;

  for (let i = 0; i < n; i++) {
    const b = bodies[i];
    posX[i] = b.position.x;
    posY[i] = b.position.y;
    massArr[i] = b.mass;
    accX[i] = 0;
    accY[i] = 0;
  }

  accumulatePairwiseAccelerations(n, posX, posY, massArr, accX, accY, G, softeningSq);

  for (let i = 0; i < n; i++) {
    const b = bodies[i];
    b.acceleration.x = accX[i];
    b.acceleration.y = accY[i];
  }
}

/**
 * Avance le système d'un pas de temps dt avec l'intégrateur Velocity-Verlet :
 *   1. x(t + dt) = x(t) + v(t) * dt + 0.5 * a(t) * dt²
 *   2. a(t + dt) = f(x(t + dt))
 *   3. v(t + dt) = v(t) + 0.5 * (a(t) + a(t + dt)) * dt
 */
export function stepVelocityVerlet(
  bodies: CelestialBody[],
  dt: number,
  config: PhysicsConfig,
): void {
  const n = bodies.length;
  if (n === 0) return;

  ensureCapacity(n);
  const { G, softening } = config;
  const softeningSq = softening * softening;
  const halfDtSq = 0.5 * dt * dt;
  const halfDt = 0.5 * dt;

  // Save previous positions & accelerations, advance positions.
  for (let i = 0; i < n; i++) {
    const body = bodies[i];
    const px = body.position.x;
    const py = body.position.y;
    const ax = body.acceleration.x;
    const ay = body.acceleration.y;

    body.prevPosition.x = px;
    body.prevPosition.y = py;

    prevAccX[i] = ax;
    prevAccY[i] = ay;

    const nx = px + body.velocity.x * dt + ax * halfDtSq;
    const ny = py + body.velocity.y * dt + ay * halfDtSq;

    body.position.x = nx;
    body.position.y = ny;
    posX[i] = nx;
    posY[i] = ny;
    massArr[i] = body.mass;
    accX[i] = 0;
    accY[i] = 0;
  }

  // Recompute a(t + dt) directly in SoA buffers.
  accumulatePairwiseAccelerations(n, posX, posY, massArr, accX, accY, G, softeningSq);

  // Update accelerations and velocities.
  for (let i = 0; i < n; i++) {
    const body = bodies[i];
    const ax = accX[i];
    const ay = accY[i];
    body.acceleration.x = ax;
    body.acceleration.y = ay;
    body.velocity.x += (prevAccX[i] + ax) * halfDt;
    body.velocity.y += (prevAccY[i] + ay) * halfDt;
  }
}

/**
 * Writes the exact live net gravitational acceleration at world point (x, y)
 * into `out` without allocating.
 */
export function computeGravitationalAccelerationInto(
  x: number,
  y: number,
  bodies: CelestialBody[],
  config: PhysicsConfig,
  out: Vec2,
): void {
  const { G, softening } = config;
  const softeningSq = softening * softening;
  let ax = 0;
  let ay = 0;

  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    const dx = b.position.x - x;
    const dy = b.position.y - y;
    const distSq = dx * dx + dy * dy + softeningSq;
    const invDist3 = 1 / (distSq * Math.sqrt(distSq));
    const factor = G * b.mass * invDist3;
    ax += dx * factor;
    ay += dy * factor;
  }

  out.x = ax;
  out.y = ay;
}

/**
 * Queries the exact live net gravitational acceleration at world point (x, y).
 */
export function computeGravitationalAccelerationAt(
  x: number,
  y: number,
  bodies: CelestialBody[],
  config: PhysicsConfig,
): Vec2 {
  const out: Vec2 = { x: 0, y: 0 };
  computeGravitationalAccelerationInto(x, y, bodies, config, out);
  return out;
}

/**
 * Exact softening-consistent circular orbital speed around a point mass M at distance r.
 */
export function circularSpeed(r: number, mass: number, config: PhysicsConfig): number {
  const s2 = config.softening * config.softening;
  const denom = Math.pow(r * r + s2, 0.75);
  return (r * Math.sqrt(config.G * mass)) / denom;
}
