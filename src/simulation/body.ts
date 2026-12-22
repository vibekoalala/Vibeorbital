export type BodyType = 'black_hole' | 'sun' | 'planet' | 'moon';

export interface Vec2 {
  x: number;
  y: number;
}

export interface TrailBuffer {
  xs: Float64Array;
  ys: Float64Array;
  head: number;
  count: number;
  capacity: number;
}

export interface CelestialBody {
  id: string;
  name: string;
  type: BodyType;
  mass: number;
  radius: number;
  color: number;
  glowColor?: number;
  hasRing?: boolean;
  position: Vec2;
  prevPosition: Vec2;
  velocity: Vec2;
  acceleration: Vec2;
  trail: TrailBuffer;
  systemName?: string;
  mergeCount: number;
  createdAt: number;
}

export function createTrailBuffer(capacity: number): TrailBuffer {
  const safeCapacity = Math.max(2, Math.floor(capacity));
  return {
    xs: new Float64Array(safeCapacity),
    ys: new Float64Array(safeCapacity),
    head: 0,
    count: 0,
    capacity: safeCapacity,
  };
}

export function pushTrailPoint(trail: TrailBuffer, x: number, y: number): void {
  trail.xs[trail.head] = x;
  trail.ys[trail.head] = y;
  trail.head = (trail.head + 1) % trail.capacity;
  if (trail.count < trail.capacity) {
    trail.count++;
  }
}

export function clearTrail(trail: TrailBuffer): void {
  trail.head = 0;
  trail.count = 0;
}

/**
 * Determines which Sun (if any) gravitationally binds a planet using Hill-sphere
 * containment and negative specific two-body orbital energy.
 * Returns null if the planet is emergently an orphan ("planète orpheline").
 */
export function findBoundSun(
  planet: CelestialBody,
  suns: CelestialBody[],
  blackHole: CelestialBody | undefined,
  G: number,
  softening: number,
): CelestialBody | null {
  const softeningSq = softening * softening;
  let bestSun: CelestialBody | null = null;
  let bestEnergy = 0;

  for (let i = 0; i < suns.length; i++) {
    const sun = suns[i];
    if (sun.id === planet.id) continue;

    const dx = planet.position.x - sun.position.x;
    const dy = planet.position.y - sun.position.y;
    const distSq = dx * dx + dy * dy;
    const dist = Math.sqrt(distSq);

    let hillRadius = Infinity;
    if (blackHole && blackHole.mass > 0) {
      const sunBhDx = sun.position.x - blackHole.position.x;
      const sunBhDy = sun.position.y - blackHole.position.y;
      const sunBhDist = Math.hypot(sunBhDx, sunBhDy);
      hillRadius = sunBhDist * Math.cbrt(sun.mass / (3 * blackHole.mass));
    }

    if (dist > hillRadius) continue;

    const dvx = planet.velocity.x - sun.velocity.x;
    const dvy = planet.velocity.y - sun.velocity.y;
    const relSpeedSq = dvx * dvx + dvy * dvy;
    const softDist = Math.sqrt(distSq + softeningSq);
    const specificEnergy = 0.5 * relSpeedSq - (G * sun.mass) / softDist;

    if (specificEnergy < 0 && specificEnergy < bestEnergy) {
      bestEnergy = specificEnergy;
      bestSun = sun;
    }
  }

  return bestSun;
}

/**
 * Finds the most strongly bound parent body for UI inspection (a planet or sun
 * for moons, a sun for planets, or the black hole for suns).
 */
export function findBoundParent(
  body: CelestialBody,
  bodies: CelestialBody[],
  G: number,
  softening: number,
): CelestialBody | null {
  if (body.type === 'black_hole') return null;

  const softeningSq = softening * softening;
  const blackHole = bodies.find((b) => b.type === 'black_hole');

  if (body.type === 'planet') {
    const suns = bodies.filter((b) => b.type === 'sun');
    return findBoundSun(body, suns, blackHole, G, softening);
  }

  if (body.type === 'sun') {
    if (!blackHole) return null;
    const dx = body.position.x - blackHole.position.x;
    const dy = body.position.y - blackHole.position.y;
    const dist = Math.sqrt(dx * dx + dy * dy + softeningSq);
    const dvx = body.velocity.x - blackHole.velocity.x;
    const dvy = body.velocity.y - blackHole.velocity.y;
    const energy = 0.5 * (dvx * dvx + dvy * dvy) - (G * blackHole.mass) / dist;
    return energy < 0 ? blackHole : null;
  }

  // Moon: check planets first, then suns.
  let bestPlanet: CelestialBody | null = null;
  let bestPlanetEnergy = 0;
  const suns: CelestialBody[] = [];

  for (let i = 0; i < bodies.length; i++) {
    const other = bodies[i];
    if (other.id === body.id) continue;
    if (other.type === 'sun') {
      suns.push(other);
      continue;
    }
    if (other.type !== 'planet') continue;

    const dx = body.position.x - other.position.x;
    const dy = body.position.y - other.position.y;
    const distSq = dx * dx + dy * dy;
    if (distSq > 220 * 220) continue;

    const dvx = body.velocity.x - other.velocity.x;
    const dvy = body.velocity.y - other.velocity.y;
    const softDist = Math.sqrt(distSq + softeningSq);
    const specificEnergy = 0.5 * (dvx * dvx + dvy * dvy) - (G * other.mass) / softDist;
    if (specificEnergy < 0 && specificEnergy < bestPlanetEnergy) {
      bestPlanetEnergy = specificEnergy;
      bestPlanet = other;
    }
  }

  if (bestPlanet) return bestPlanet;
  return findBoundSun(body, suns, blackHole, G, softening);
}
