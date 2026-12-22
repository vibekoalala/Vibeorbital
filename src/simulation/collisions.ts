import type { CelestialBody, Vec2 } from './body';
import { computeAccelerations, type PhysicsConfig } from './physics';

export type VisualEffectKind =
  | 'merge'
  | 'solar_impact'
  | 'supernova'
  | 'vaporize'
  | 'accretion'
  | 'spawn'
  | 'hit'
  | 'enemy_explode'
  | 'pickup'
  | 'dock'
  | 'shield_hit'
  | 'bullet_impact'
  | 'emp_nova'
  | 'warp_flash'
  | 'singularity'
  | 'slingshot'
  | 'asteroid_break';

export interface VisualEffectEvent {
  kind: VisualEffectKind;
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: number;
  secondaryColor?: number;
  duration: number;
}

export interface CollisionStepResult {
  destroyedIds: Set<string>;
  radiusChangedIds: Set<string>;
  idRemap: Map<string, string>;
  effects: VisualEffectEvent[];
  mergersCount: number;
  supernovasCount: number;
  solarImpactsCount: number;
  accretionsCount: number;
  escapesCount: number;
}

const ESCAPE_DISTANCE = 65_000;
const BASE_BLACK_HOLE_MASS = 4_500_000;
const BASE_BLACK_HOLE_RADIUS = 88;
const MAX_BLACK_HOLE_RADIUS = 115;

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

/**
 * Computes minimum squared distance between two bodies moving linearly from
 * prevPosition to position over a single substep.
 */
export function minSegmentDistanceSq(
  aPrev: Vec2,
  aCurr: Vec2,
  bPrev: Vec2,
  bCurr: Vec2,
): number {
  const p0x = aPrev.x - bPrev.x;
  const p0y = aPrev.y - bPrev.y;
  const p1x = aCurr.x - bCurr.x;
  const p1y = aCurr.y - bCurr.y;
  const dx = p1x - p0x;
  const dy = p1y - p0y;

  const lenSq = dx * dx + dy * dy;
  let t = 0;
  if (lenSq > 1e-12) {
    t = clamp(-(p0x * dx + p0y * dy) / lenSq, 0, 1);
  }

  const cx = p0x + t * dx;
  const cy = p0y + t * dy;
  return cx * cx + cy * cy;
}

interface CollisionPair {
  a: CelestialBody;
  b: CelestialBody;
  priority: number;
}

function getPairPriority(a: CelestialBody, b: CelestialBody): number {
  if (a.type === 'black_hole' || b.type === 'black_hole') return 0;
  if (a.type === 'sun' && b.type === 'sun') return 1;
  if (a.type === 'sun' || b.type === 'sun') return 2;
  return 3;
}

function isPlanetOrMoon(body: CelestialBody): boolean {
  return body.type === 'planet' || body.type === 'moon';
}

export function resolveCollisionsAndEscapes(
  bodies: CelestialBody[],
  config: PhysicsConfig,
  protectedSelectedId: string | null,
): CollisionStepResult {
  const destroyedIds = new Set<string>();
  const radiusChangedIds = new Set<string>();
  const idRemap = new Map<string, string>();
  const effects: VisualEffectEvent[] = [];

  let mergersCount = 0;
  let supernovasCount = 0;
  let solarImpactsCount = 0;
  let accretionsCount = 0;
  let escapesCount = 0;
  let physicsDirty = false;

  // Detect colliding pairs via swept relative segment distance.
  const pairs: CollisionPair[] = [];
  const n = bodies.length;

  for (let i = 0; i < n; i++) {
    const a = bodies[i];
    for (let j = i + 1; j < n; j++) {
      const b = bodies[j];
      const radSum = a.radius + b.radius;
      const distSq = minSegmentDistanceSq(
        a.prevPosition,
        a.position,
        b.prevPosition,
        b.position,
      );
      if (distSq <= radSum * radSum) {
        pairs.push({ a, b, priority: getPairPriority(a, b) });
      }
    }
  }

  if (pairs.length > 0) {
    pairs.sort((p1, p2) => p1.priority - p2.priority);
  }

  for (let i = 0; i < pairs.length; i++) {
    const { a, b } = pairs[i];
    if (destroyedIds.has(a.id) || destroyedIds.has(b.id)) continue;

    // 1. Black Hole consumption
    if (a.type === 'black_hole' || b.type === 'black_hole') {
      const bh = a.type === 'black_hole' ? a : b;
      const victim = a.type === 'black_hole' ? b : a;
      const totalMass = bh.mass + victim.mass;

      bh.velocity.x = (bh.mass * bh.velocity.x + victim.mass * victim.velocity.x) / totalMass;
      bh.velocity.y = (bh.mass * bh.velocity.y + victim.mass * victim.velocity.y) / totalMass;
      bh.mass = totalMass;
      const newRadius = Math.min(
        MAX_BLACK_HOLE_RADIUS,
        BASE_BLACK_HOLE_RADIUS * Math.cbrt(bh.mass / BASE_BLACK_HOLE_MASS),
      );
      if (Math.abs(newRadius - bh.radius) > 0.25) {
        bh.radius = newRadius;
        radiusChangedIds.add(bh.id);
      }

      destroyedIds.add(victim.id);
      accretionsCount++;
      physicsDirty = true;

      effects.push({
        kind: 'accretion',
        x: victim.position.x,
        y: victim.position.y,
        radius: Math.max(victim.radius, 8),
        maxRadius: Math.max(bh.radius * 1.45, victim.radius * 4.5),
        color: victim.glowColor ?? victim.color,
        secondaryColor: 0xffbe55,
        duration: 0.75,
      });
      continue;
    }

    // 2. Sun + Sun Supernova Explosion
    if (a.type === 'sun' && b.type === 'sun') {
      const totalMass = a.mass + b.mass;
      const ex = (a.position.x * a.mass + b.position.x * b.mass) / totalMass;
      const ey = (a.position.y * a.mass + b.position.y * b.mass) / totalMass;

      destroyedIds.add(a.id);
      destroyedIds.add(b.id);
      supernovasCount++;
      physicsDirty = true;

      const destroyRadius = (a.radius + b.radius) * 4.8;
      const blastRadius = 1500;

      for (let k = 0; k < bodies.length; k++) {
        const other = bodies[k];
        if (other.type === 'black_hole' || destroyedIds.has(other.id)) continue;

        const rx = other.position.x - ex;
        const ry = other.position.y - ey;
        const d = Math.hypot(rx, ry);

        if (d < destroyRadius && isPlanetOrMoon(other)) {
          destroyedIds.add(other.id);
          effects.push({
            kind: 'vaporize',
            x: other.position.x,
            y: other.position.y,
            radius: other.radius,
            maxRadius: other.radius * 9 + 18,
            color: 0xff9f43,
            secondaryColor: 0xffe5b4,
            duration: 0.85,
          });
        } else if (d < blastRadius) {
          const dirX = d > 1e-6 ? rx / d : 1;
          const dirY = d > 1e-6 ? ry / d : 0;
          const baseDeltaV = clamp(
            340 * Math.pow(destroyRadius / Math.max(d, destroyRadius), 0.95),
            45,
            420,
          );
          const scale = other.type === 'sun' ? 400 / Math.max(other.mass, 400) : 1;
          const deltaV = baseDeltaV * scale;

          other.velocity.x += dirX * deltaV;
          other.velocity.y += dirY * deltaV;
        }
      }

      effects.push({
        kind: 'supernova',
        x: ex,
        y: ey,
        radius: a.radius + b.radius,
        maxRadius: destroyRadius * 2.6,
        color: 0xfff3c4,
        secondaryColor: 0xff6b35,
        duration: 2.2,
      });
      continue;
    }

    // 3. Sun + Planet/Moon -> Planet/Moon destroyed, Sun absorbs mass/momentum
    if (a.type === 'sun' || b.type === 'sun') {
      const sun = a.type === 'sun' ? a : b;
      const victim = a.type === 'sun' ? b : a;
      const totalMass = sun.mass + victim.mass;

      sun.velocity.x = (sun.mass * sun.velocity.x + victim.mass * victim.velocity.x) / totalMass;
      sun.velocity.y = (sun.mass * sun.velocity.y + victim.mass * victim.velocity.y) / totalMass;
      sun.mass = totalMass;

      const dx = victim.position.x - sun.position.x;
      const dy = victim.position.y - sun.position.y;
      const dist = Math.hypot(dx, dy);
      const impactX = dist > 1e-6 ? sun.position.x + (dx / dist) * sun.radius : sun.position.x;
      const impactY = dist > 1e-6 ? sun.position.y + (dy / dist) * sun.radius : sun.position.y;

      destroyedIds.add(victim.id);
      solarImpactsCount++;
      physicsDirty = true;

      effects.push({
        kind: 'solar_impact',
        x: impactX,
        y: impactY,
        radius: Math.max(victim.radius * 1.2, 5),
        maxRadius: Math.max(sun.radius * 1.8, victim.radius * 6),
        color: 0xffd166,
        secondaryColor: 0xff5a1f,
        duration: 0.7,
      });
      continue;
    }

    // 4. Planet/Moon + Planet/Moon -> Inelastic Merger
    const keep = a.mass >= b.mass ? a : b;
    const absorb = a.mass >= b.mass ? b : a;
    const totalMass = keep.mass + absorb.mass;

    keep.position.x = (keep.position.x * keep.mass + absorb.position.x * absorb.mass) / totalMass;
    keep.position.y = (keep.position.y * keep.mass + absorb.position.y * absorb.mass) / totalMass;
    keep.velocity.x = (keep.velocity.x * keep.mass + absorb.velocity.x * absorb.mass) / totalMass;
    keep.velocity.y = (keep.velocity.y * keep.mass + absorb.velocity.y * absorb.mass) / totalMass;
    keep.mass = totalMass;

    const newRadius = Math.min(16, Math.cbrt(keep.radius ** 3 + absorb.radius ** 3));
    keep.radius = newRadius;
    if (keep.type === 'moon' && keep.mass >= 8) {
      keep.type = 'planet';
    }
    keep.mergeCount += 1 + absorb.mergeCount;

    radiusChangedIds.add(keep.id);
    idRemap.set(absorb.id, keep.id);
    destroyedIds.add(absorb.id);
    mergersCount++;
    physicsDirty = true;

    effects.push({
      kind: 'merge',
      x: keep.position.x,
      y: keep.position.y,
      radius: keep.radius,
      maxRadius: keep.radius * 6.5 + 16,
      color: keep.glowColor ?? keep.color,
      secondaryColor: absorb.color,
      duration: 0.8,
    });
  }

  // Deep-space escape retirement (prevents rogue ejecta from stalling respawn budget).
  let totalGalaxyMass = 0;
  let bh: CelestialBody | undefined;
  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    if (destroyedIds.has(b.id)) continue;
    totalGalaxyMass += b.mass;
    if (b.type === 'black_hole') bh = b;
  }

  const refX = bh ? bh.position.x : 0;
  const refY = bh ? bh.position.y : 0;
  const refVx = bh ? bh.velocity.x : 0;
  const refVy = bh ? bh.velocity.y : 0;

  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    if (b.type === 'black_hole' || b.id === protectedSelectedId || destroyedIds.has(b.id)) {
      continue;
    }

    const dx = b.position.x - refX;
    const dy = b.position.y - refY;
    const distSq = dx * dx + dy * dy;
    if (distSq <= ESCAPE_DISTANCE * ESCAPE_DISTANCE) continue;

    const dvx = b.velocity.x - refVx;
    const dvy = b.velocity.y - refVy;
    const radialDot = dx * dvx + dy * dvy;
    if (radialDot <= 0) continue;

    const dist = Math.sqrt(distSq);
    const specificEnergy = 0.5 * (dvx * dvx + dvy * dvy) - (config.G * totalGalaxyMass) / dist;
    if (specificEnergy > 0) {
      destroyedIds.add(b.id);
      escapesCount++;
      physicsDirty = true;
    }
  }

  if (destroyedIds.size > 0) {
    let writeIdx = 0;
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      if (!destroyedIds.has(b.id)) {
        bodies[writeIdx++] = b;
      }
    }
    bodies.length = writeIdx;
  }

  if (physicsDirty) {
    computeAccelerations(bodies, config);
  }

  return {
    destroyedIds,
    radiusChangedIds,
    idRemap,
    effects,
    mergersCount,
    supernovasCount,
    solarImpactsCount,
    accretionsCount,
    escapesCount,
  };
}
