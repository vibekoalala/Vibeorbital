import type { BodyState, CelestialBodyDef, StationDef, StationState } from './types';

/** Deterministic PRNG (Mulberry32) */
export function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateBodyPhases(defs: CelestialBodyDef[], seed: number): Record<string, number> {
  const rng = createRng(seed);
  const phases: Record<string, number> = {};
  for (const def of defs) {
    if (def.orbitRadius === 0) {
      phases[def.id] = 0;
    } else {
      phases[def.id] = def.phaseOffset + rng() * Math.PI * 2;
    }
  }
  return phases;
}

export function generateStationPhases(defs: StationDef[], seed: number): Record<string, number> {
  const rng = createRng(seed ^ 0x9e3779b9);
  const phases: Record<string, number> = {};
  for (const def of defs) {
    if (def.kind === 'lagrange' || def.isStart) {
      phases[def.id] = def.phaseOffset;
    } else {
      phases[def.id] = def.phaseOffset + rng() * Math.PI * 2;
    }
  }
  return phases;
}

/**
 * Evaluate exact positions and velocities of all celestial bodies at time `t`.
 * Bodies are expected in parent-before-child order (star -> planets -> moons).
 */
export function evaluateBodiesAt(
  defs: CelestialBodyDef[],
  phases: Record<string, number>,
  time: number,
  railSpeedScale: number,
  out?: BodyState[]
): BodyState[] {
  const result = out ?? defs.map((def) => ({ def, x: 0, y: 0, vx: 0, vy: 0, angle: 0 }));
  const byId = new Map<string, BodyState>();

  for (let i = 0; i < defs.length; i++) {
    const def = defs[i];
    const st = result[i];
    st.def = def;

    if (!def.parentId || def.orbitRadius === 0) {
      st.x = 0;
      st.y = 0;
      st.vx = 0;
      st.vy = 0;
      st.angle = 0;
    } else {
      const parent = byId.get(def.parentId);
      const omega = def.angularSpeed * railSpeedScale;
      const angle = (phases[def.id] ?? def.phaseOffset) + omega * time;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const px = parent ? parent.x : 0;
      const py = parent ? parent.y : 0;
      const pvx = parent ? parent.vx : 0;
      const pvy = parent ? parent.vy : 0;

      st.angle = angle;
      st.x = px + cos * def.orbitRadius;
      st.y = py + sin * def.orbitRadius;
      st.vx = pvx - sin * def.orbitRadius * omega;
      st.vy = pvy + cos * def.orbitRadius * omega;
    }
    byId.set(def.id, st);
  }

  return result;
}

/**
 * Evaluate exact positions and velocities of all stations at time `t`.
 */
export function evaluateStationsAt(
  defs: StationDef[],
  phases: Record<string, number>,
  bodies: BodyState[],
  time: number,
  railSpeedScale: number,
  out?: StationState[]
): StationState[] {
  const result = out ?? defs.map((def) => ({ def, x: 0, y: 0, vx: 0, vy: 0, angle: 0 }));
  const byId = new Map<string, BodyState>();
  for (const b of bodies) {
    byId.set(b.def.id, b);
  }

  for (let i = 0; i < defs.length; i++) {
    const def = defs[i];
    const st = result[i];
    st.def = def;
    const parent = byId.get(def.parentId);
    if (!parent) continue;

    if (def.kind === 'lagrange') {
      // L4 / L5 relative to the star (origin) and parent planet
      const omega = parent.def.angularSpeed * railSpeedScale;
      const angle = parent.angle + def.phaseOffset;
      const r = parent.def.orbitRadius;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      st.angle = angle;
      st.x = cos * r;
      st.y = sin * r;
      st.vx = -sin * r * omega;
      st.vy = cos * r * omega;
    } else {
      const omega = def.angularSpeed * railSpeedScale;
      const angle = (phases[def.id] ?? def.phaseOffset) + omega * time;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      st.angle = angle;
      st.x = parent.x + cos * def.orbitRadius;
      st.y = parent.y + sin * def.orbitRadius;
      st.vx = parent.vx - sin * def.orbitRadius * omega;
      st.vy = parent.vy + cos * def.orbitRadius * omega;
    }
  }

  return result;
}
