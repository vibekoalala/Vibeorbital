import type { BodyState, SimConfig, SolarSample, Vec2 } from './types';

/**
 * Compute total 1/r^2 gravitational acceleration at (x, y) from all major bodies.
 */
export function computeGravityAt(
  x: number,
  y: number,
  bodies: BodyState[],
  gravityG: number,
  out?: Vec2
): Vec2 {
  let ax = 0;
  let ay = 0;

  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    const dx = b.x - x;
    const dy = b.y - y;
    const distSq = dx * dx + dy * dy;
    const minDist = b.def.radius * 0.85;
    const safeDistSq = Math.max(distSq, minDist * minDist);
    const invDist = 1 / Math.sqrt(safeDistSq);
    const accel = (gravityG * b.def.mass) / safeDistSq;
    ax += dx * invDist * accel;
    ay += dy * invDist * accel;
  }

  if (out) {
    out.x = ax;
    out.y = ay;
    return out;
  }
  return { x: ax, y: ay };
}

/**
 * Return the id of the body colliding with point (x, y), or null.
 */
export function checkBodyCollision(
  x: number,
  y: number,
  bodies: BodyState[],
  shipRadius = 6
): string | null {
  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    const dx = x - b.x;
    const dy = y - b.y;
    const r = b.def.radius + shipRadius;
    if (dx * dx + dy * dy <= r * r) {
      return b.def.id;
    }
  }
  return null;
}

/**
 * Check if point (x, y) lies inside the shadow cone of any planet/moon
 * cast by the star at (0, 0).
 */
export function isPointInShadow(x: number, y: number, bodies: BodyState[]): boolean {
  const star = bodies.find((b) => b.def.kind === 'star');
  const starR = star ? star.def.radius * 0.55 : 0; // slightly tighter umbra for clear readable cones
  const shipDist = Math.hypot(x, y);
  if (shipDist < 1) return false;

  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    if (b.def.kind === 'star') continue;

    const bDist = Math.hypot(b.x, b.y);
    if (shipDist <= bDist) continue;

    // Unit vector from star through body center
    const ux = b.x / bDist;
    const uy = b.y / bDist;
    // Ship position relative to body along and perpendicular to shadow axis
    const rx = x - b.x;
    const ry = y - b.y;
    const along = rx * ux + ry * uy;
    if (along <= 0) continue;

    const perp = Math.abs(rx * -uy + ry * ux);
    // Slight penumbra/cylindrical-to-cone shadow approximation matching visual cones
    const coneHalfWidth = b.def.radius + along * Math.max(0.015, (b.def.radius - starR * 0.12) / Math.max(bDist, 1));
    if (perp <= Math.max(b.def.radius * 0.85, coneHalfWidth)) {
      return true;
    }
  }

  return false;
}

/**
 * Compute solar recharge rate at (x, y).
 * Increases closer to the star (inverse square clamped) and drops to survivalRecharge in shadow.
 */
export function sampleSolarAt(x: number, y: number, bodies: BodyState[], config: SimConfig): SolarSample {
  const inShadow = isPointInShadow(x, y, bodies);
  const dist = Math.max(Math.hypot(x, y), 180);
  const rawIntensity = (config.solarRefDistance * config.solarRefDistance) / (dist * dist);
  const intensity = Math.min(4.2, Math.max(0.18, rawIntensity));

  if (inShadow) {
    return {
      rate: config.survivalRecharge,
      inShadow: true,
      intensity: 0,
    };
  }

  const rate = Math.max(config.survivalRecharge, config.solarRechargeBase * intensity);
  return {
    rate,
    inShadow: false,
    intensity,
  };
}
