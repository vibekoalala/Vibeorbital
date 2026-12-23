import type { VisualEffectEvent } from '../core/effects';
import { clamp } from '../core/math';
import type { CelestialBody, Vec2 } from './body';
import {
  BASE_BLACK_HOLE_MASS,
  BASE_BLACK_HOLE_RADIUS,
  MAX_BLACK_HOLE_RADIUS,
} from './constants';
import { computeAccelerations, type PhysicsConfig } from './physics';

export const ESCAPE_DISTANCE = 65_000;

export interface CollisionStepResult {
  destroyedIds: ReadonlySet<string>;
  radiusChangedIds: ReadonlySet<string>;
  idRemap: ReadonlyMap<string, string>;
  effects: readonly VisualEffectEvent[];
  mergersCount: number;
  supernovasCount: number;
  solarImpactsCount: number;
  accretionsCount: number;
  escapesCount: number;
}

interface CollisionPair {
  a: CelestialBody;
  b: CelestialBody;
  priority: number;
}

interface MutableCollisionState {
  destroyedIds: Set<string>;
  radiusChangedIds: Set<string> | null;
  idRemap: Map<string, string> | null;
  effects: VisualEffectEvent[] | null;
  mergersCount: number;
  supernovasCount: number;
  solarImpactsCount: number;
  accretionsCount: number;
  escapesCount: number;
  physicsDirty: boolean;
}

const EMPTY_STRING_SET: ReadonlySet<string> = new Set<string>();
const EMPTY_STRING_MAP: ReadonlyMap<string, string> = new Map<string, string>();
const EMPTY_EFFECTS: readonly VisualEffectEvent[] = Object.freeze([]);
const EMPTY_PAIRS: readonly CollisionPair[] = Object.freeze([]);

const IDLE_COLLISION_RESULT: CollisionStepResult = Object.freeze({
  destroyedIds: EMPTY_STRING_SET,
  radiusChangedIds: EMPTY_STRING_SET,
  idRemap: EMPTY_STRING_MAP,
  effects: EMPTY_EFFECTS,
  mergersCount: 0,
  supernovasCount: 0,
  solarImpactsCount: 0,
  accretionsCount: 0,
  escapesCount: 0,
});

function createMutableCollisionState(): MutableCollisionState {
  return {
    destroyedIds: new Set<string>(),
    radiusChangedIds: null,
    idRemap: null,
    effects: null,
    mergersCount: 0,
    supernovasCount: 0,
    solarImpactsCount: 0,
    accretionsCount: 0,
    escapesCount: 0,
    physicsDirty: false,
  };
}

function addRadiusChanged(state: MutableCollisionState, id: string): void {
  if (!state.radiusChangedIds) state.radiusChangedIds = new Set<string>();
  state.radiusChangedIds.add(id);
}

function setIdRemap(state: MutableCollisionState, fromId: string, toId: string): void {
  if (!state.idRemap) state.idRemap = new Map<string, string>();
  state.idRemap.set(fromId, toId);
}

function pushEffect(state: MutableCollisionState, effect: VisualEffectEvent): void {
  if (!state.effects) state.effects = [];
  state.effects.push(effect);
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

function getPairPriority(a: CelestialBody, b: CelestialBody): number {
  if (a.type === 'black_hole' || b.type === 'black_hole') return 0;
  if (a.type === 'sun' && b.type === 'sun') return 1;
  if (a.type === 'sun' || b.type === 'sun') return 2;
  return 3;
}

function isPlanetOrMoon(body: CelestialBody): boolean {
  return body.type === 'planet' || body.type === 'moon';
}

function detectCollisionPairs(bodies: readonly CelestialBody[]): readonly CollisionPair[] {
  const n = bodies.length;
  let pairs: CollisionPair[] | null = null;

  for (let i = 0; i < n; i++) {
    const a = bodies[i];
    const aPrevX = a.prevPosition.x;
    const aPrevY = a.prevPosition.y;
    const aCurrX = a.position.x;
    const aCurrY = a.position.y;
    const aMinX = aPrevX < aCurrX ? aPrevX : aCurrX;
    const aMaxX = aPrevX > aCurrX ? aPrevX : aCurrX;
    const aMinY = aPrevY < aCurrY ? aPrevY : aCurrY;
    const aMaxY = aPrevY > aCurrY ? aPrevY : aCurrY;

    for (let j = i + 1; j < n; j++) {
      const b = bodies[j];
      const radSum = a.radius + b.radius;

      // Swept AABB broadphase reject before exact segment distance.
      const bPrevX = b.prevPosition.x;
      const bCurrX = b.position.x;
      const bMinX = (bPrevX < bCurrX ? bPrevX : bCurrX) - radSum;
      const bMaxX = (bPrevX > bCurrX ? bPrevX : bCurrX) + radSum;
      if (bMaxX < aMinX || bMinX > aMaxX) continue;

      const bPrevY = b.prevPosition.y;
      const bCurrY = b.position.y;
      const bMinY = (bPrevY < bCurrY ? bPrevY : bCurrY) - radSum;
      const bMaxY = (bPrevY > bCurrY ? bPrevY : bCurrY) + radSum;
      if (bMaxY < aMinY || bMinY > aMaxY) continue;

      const distSq = minSegmentDistanceSq(
        a.prevPosition,
        a.position,
        b.prevPosition,
        b.position,
      );
      if (distSq <= radSum * radSum) {
        if (!pairs) pairs = [];
        pairs.push({ a, b, priority: getPairPriority(a, b) });
      }
    }
  }

  if (!pairs) return EMPTY_PAIRS;
  if (pairs.length > 1) {
    pairs.sort((p1, p2) => p1.priority - p2.priority);
  }
  return pairs;
}

function resolveBlackHoleAccretion(
  a: CelestialBody,
  b: CelestialBody,
  state: MutableCollisionState,
): void {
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
    addRadiusChanged(state, bh.id);
  }

  state.destroyedIds.add(victim.id);
  state.accretionsCount++;
  state.physicsDirty = true;

  pushEffect(state, {
    kind: 'accretion',
    x: victim.position.x,
    y: victim.position.y,
    radius: Math.max(victim.radius, 8),
    maxRadius: Math.max(bh.radius * 1.45, victim.radius * 4.5),
    color: victim.glowColor ?? victim.color,
    secondaryColor: 0xffbe55,
    duration: 0.75,
  });
}

function resolveSupernova(
  a: CelestialBody,
  b: CelestialBody,
  bodies: readonly CelestialBody[],
  state: MutableCollisionState,
): void {
  const totalMass = a.mass + b.mass;
  const ex = (a.position.x * a.mass + b.position.x * b.mass) / totalMass;
  const ey = (a.position.y * a.mass + b.position.y * b.mass) / totalMass;

  state.destroyedIds.add(a.id);
  state.destroyedIds.add(b.id);
  state.supernovasCount++;
  state.physicsDirty = true;

  const destroyRadius = (a.radius + b.radius) * 4.8;
  const blastRadius = 1500;

  for (let k = 0; k < bodies.length; k++) {
    const other = bodies[k];
    if (other.type === 'black_hole' || state.destroyedIds.has(other.id)) continue;

    const rx = other.position.x - ex;
    const ry = other.position.y - ey;
    const d = Math.hypot(rx, ry);

    if (d < destroyRadius && isPlanetOrMoon(other)) {
      state.destroyedIds.add(other.id);
      pushEffect(state, {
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

  pushEffect(state, {
    kind: 'supernova',
    x: ex,
    y: ey,
    radius: a.radius + b.radius,
    maxRadius: destroyRadius * 2.6,
    color: 0xfff3c4,
    secondaryColor: 0xff6b35,
    duration: 2.2,
  });
}

function resolveSolarImpact(
  a: CelestialBody,
  b: CelestialBody,
  state: MutableCollisionState,
): void {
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

  state.destroyedIds.add(victim.id);
  state.solarImpactsCount++;
  state.physicsDirty = true;

  pushEffect(state, {
    kind: 'solar_impact',
    x: impactX,
    y: impactY,
    radius: Math.max(victim.radius * 1.2, 5),
    maxRadius: Math.max(sun.radius * 1.8, victim.radius * 6),
    color: 0xffd166,
    secondaryColor: 0xff5a1f,
    duration: 0.7,
  });
}

function resolvePlanetaryMerger(
  a: CelestialBody,
  b: CelestialBody,
  state: MutableCollisionState,
): void {
  const keep = a.mass >= b.mass ? a : b;
  const absorb = a.mass >= b.mass ? b : a;
  const totalMass = keep.mass + absorb.mass;

  keep.position.x = (keep.position.x * keep.mass + absorb.position.x * absorb.mass) / totalMass;
  keep.position.y = (keep.position.y * keep.mass + absorb.position.y * absorb.mass) / totalMass;
  keep.velocity.x = (keep.velocity.x * keep.mass + absorb.velocity.x * absorb.mass) / totalMass;
  keep.velocity.y = (keep.velocity.y * keep.mass + absorb.velocity.y * absorb.mass) / totalMass;
  keep.mass = totalMass;

  keep.radius = Math.min(16, Math.cbrt(keep.radius ** 3 + absorb.radius ** 3));
  if (keep.type === 'moon' && keep.mass >= 8) {
    keep.type = 'planet';
  }
  keep.mergeCount += 1 + absorb.mergeCount;

  addRadiusChanged(state, keep.id);
  setIdRemap(state, absorb.id, keep.id);
  state.destroyedIds.add(absorb.id);
  state.mergersCount++;
  state.physicsDirty = true;

  pushEffect(state, {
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

function retireEscapedBodies(
  bodies: readonly CelestialBody[],
  config: PhysicsConfig,
  state: MutableCollisionState | null,
): MutableCollisionState | null {
  let totalGalaxyMass = 0;
  let bh: CelestialBody | undefined;
  const destroyed = state?.destroyedIds;

  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    if (destroyed?.has(b.id)) continue;
    totalGalaxyMass += b.mass;
    if (b.type === 'black_hole') bh = b;
  }

  const refX = bh ? bh.position.x : 0;
  const refY = bh ? bh.position.y : 0;
  const refVx = bh ? bh.velocity.x : 0;
  const refVy = bh ? bh.velocity.y : 0;
  const escapeDistSq = ESCAPE_DISTANCE * ESCAPE_DISTANCE;

  let activeState = state;
  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    if (b.type === 'black_hole' || activeState?.destroyedIds.has(b.id)) {
      continue;
    }

    const dx = b.position.x - refX;
    const dy = b.position.y - refY;
    const distSq = dx * dx + dy * dy;
    if (distSq <= escapeDistSq) continue;

    const dvx = b.velocity.x - refVx;
    const dvy = b.velocity.y - refVy;
    const radialDot = dx * dvx + dy * dvy;
    if (radialDot <= 0) continue;

    const dist = Math.sqrt(distSq);
    const specificEnergy = 0.5 * (dvx * dvx + dvy * dvy) - (config.G * totalGalaxyMass) / dist;
    if (specificEnergy > 0) {
      if (!activeState) activeState = createMutableCollisionState();
      activeState.destroyedIds.add(b.id);
      activeState.escapesCount++;
      activeState.physicsDirty = true;
    }
  }

  return activeState;
}

export function resolveCollisionsAndEscapes(
  bodies: CelestialBody[],
  config: PhysicsConfig,
): CollisionStepResult {
  const pairs = detectCollisionPairs(bodies);
  let state: MutableCollisionState | null =
    pairs.length > 0 ? createMutableCollisionState() : null;

  for (let i = 0; i < pairs.length; i++) {
    const { a, b } = pairs[i];
    if (state!.destroyedIds.has(a.id) || state!.destroyedIds.has(b.id)) continue;

    if (a.type === 'black_hole' || b.type === 'black_hole') {
      resolveBlackHoleAccretion(a, b, state!);
    } else if (a.type === 'sun' && b.type === 'sun') {
      resolveSupernova(a, b, bodies, state!);
    } else if (a.type === 'sun' || b.type === 'sun') {
      resolveSolarImpact(a, b, state!);
    } else {
      resolvePlanetaryMerger(a, b, state!);
    }
  }

  state = retireEscapedBodies(bodies, config, state);

  if (!state) {
    return IDLE_COLLISION_RESULT;
  }

  if (state.destroyedIds.size > 0) {
    let writeIdx = 0;
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      if (!state.destroyedIds.has(b.id)) {
        bodies[writeIdx++] = b;
      }
    }
    bodies.length = writeIdx;
  }

  if (state.physicsDirty) {
    computeAccelerations(bodies, config);
  }

  return {
    destroyedIds: state.destroyedIds,
    radiusChangedIds: state.radiusChangedIds ?? EMPTY_STRING_SET,
    idRemap: state.idRemap ?? EMPTY_STRING_MAP,
    effects: state.effects ?? EMPTY_EFFECTS,
    mergersCount: state.mergersCount,
    supernovasCount: state.supernovasCount,
    solarImpactsCount: state.solarImpactsCount,
    accretionsCount: state.accretionsCount,
    escapesCount: state.escapesCount,
  };
}
