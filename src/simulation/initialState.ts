import type { VisualEffectEvent } from '../core/effects';
import { clamp, computeCircularOrbitState, hillRadius, randRange } from '../core/math';
import { createTrailBuffer, type CelestialBody } from './body';
import {
  BASE_BLACK_HOLE_MASS,
  BASE_BLACK_HOLE_RADIUS,
  MAX_BLACK_HOLE_RADIUS,
} from './constants';
import {
  circularSpeed,
  computeAccelerations,
  computeGravitationalAccelerationAt,
  type PhysicsConfig,
} from './physics';

export { BASE_BLACK_HOLE_MASS, BASE_BLACK_HOLE_RADIUS, MAX_BLACK_HOLE_RADIUS };

export const DEFAULT_PHYSICS_CONFIG: PhysicsConfig = {
  G: 1000,
  softening: 1.2,
};

export const DEFAULT_TARGET_OBJECT_COUNT = 250;

export interface CreateGalaxyOptions {
  targetObjectCount: number;
  physics: PhysicsConfig;
  blackHoleMassScale?: number;
  rng?: () => number;
}

export type GalaxyConfig = CreateGalaxyOptions;

export interface SpawnSystemResult {
  spawnedBodies: CelestialBody[];
  event: VisualEffectEvent;
}

const SPECTRAL_CLASSES = [
  { name: 'O/B', minMass: 24_000, maxMass: 28_000, minR: 26, maxR: 30, color: 0xbcd8ff, glow: 0x6ea8ff },
  { name: 'A/F', minMass: 20_000, maxMass: 24_500, minR: 23, maxR: 27, color: 0xf4f6ff, glow: 0xc2d4ff },
  { name: 'G', minMass: 17_500, maxMass: 21_500, minR: 22, maxR: 26, color: 0xffe484, glow: 0xffb703 },
  { name: 'K', minMass: 16_000, maxMass: 19_000, minR: 21, maxR: 24, color: 0xffb870, glow: 0xff7b00 },
  { name: 'M', minMass: 15_000, maxMass: 17_500, minR: 20, maxR: 23, color: 0xff8a65, glow: 0xe63946 },
];

const PLANET_PALETTES = [
  { color: 0x8d99ae, glow: 0xadb5bd, ringChance: 0.0 }, // Rocky
  { color: 0x4ea8de, glow: 0x72efdd, ringChance: 0.08 }, // Ocean
  { color: 0xd4a373, glow: 0xe9c46a, ringChance: 0.1 }, // Desert
  { color: 0x90e0ef, glow: 0xcaf0f8, ringChance: 0.15 }, // Ice
  { color: 0xe07a5f, glow: 0xf2cc8f, ringChance: 0.35 }, // Warm Gas Giant
  { color: 0x9b72cf, glow: 0xc8b6ff, ringChance: 0.35 }, // Violet Gas Giant
  { color: 0x52b788, glow: 0x95d5b2, ringChance: 0.12 }, // Biosphere
];

const STAR_PREFIXES = [
  'Al', 'Ve', 'Ly', 'Si', 'Or', 'Dr', 'Cy', 'Ca', 'An', 'Ar',
  'Ze', 'Ta', 'No', 'El', 'Hy', 'Ke', 'Mi', 'Pa', 'Ra', 'So',
  'Th', 'Va', 'Xa', 'Yu', 'Be', 'Ce', 'Fe', 'Go', 'Io', 'Ka',
];

const STAR_SUFFIXES = [
  'ria', 'ga', 'ra', 'us', 'ion', 'ax', 'is', 'on', 'ar', 'el',
  'th', 'os', 'en', 'or', 'um', 'is', 'ya', 'ne', 'sa', 'ti',
];

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];
const MOON_LETTERS = ['a', 'b', 'c', 'd'];

let nextIdCounter = 1;
let systemCounter = 1;

function nextId(prefix: string): string {
  return `${prefix}-${nextIdCounter++}`;
}

function randInt(min: number, max: number, rng: () => number): number {
  return Math.floor(randRange(min, max + 1, rng));
}

function generateStarName(): string {
  const idx = systemCounter++;
  const prefix = STAR_PREFIXES[idx % STAR_PREFIXES.length];
  const suffix = STAR_SUFFIXES[Math.floor(idx / STAR_PREFIXES.length + idx * 3) % STAR_SUFFIXES.length];
  return `${prefix}${suffix}-${10 + (idx % 89)}`;
}

function createStarSystemAt(
  sysX: number,
  sysY: number,
  sysVx: number,
  sysVy: number,
  blackHoleMass: number,
  galacticDistance: number,
  config: PhysicsConfig,
  simTime: number,
  rng: () => number,
  maxAllowedBodies?: number,
): CelestialBody[] {
  const starName = generateStarName();
  const spectral = SPECTRAL_CLASSES[randInt(0, SPECTRAL_CLASSES.length - 1, rng)];
  const sunMass = randRange(spectral.minMass, spectral.maxMass, rng);
  const sunRadius = randRange(spectral.minR, spectral.maxR, rng);

  const sun: CelestialBody = {
    id: nextId('sun'),
    name: starName,
    type: 'sun',
    mass: sunMass,
    radius: sunRadius,
    color: spectral.color,
    glowColor: spectral.glow,
    position: { x: 0, y: 0 },
    prevPosition: { x: 0, y: 0 },
    velocity: { x: 0, y: 0 },
    acceleration: { x: 0, y: 0 },
    trail: createTrailBuffer(140),
    systemName: starName,
    mergeCount: 0,
    createdAt: simTime,
  };

  const systemBodies: CelestialBody[] = [sun];

  // Hill radius of this Sun around the central Black Hole.
  const sunHillRadius = hillRadius(galacticDistance, sunMass, blackHoleMass);
  const minPlanetOrbit = Math.max(sunRadius * 3.8, 115);
  const maxPlanetOrbit = clamp(0.38 * sunHillRadius, 220, 780);

  let desiredPlanets = randInt(3, 5, rng);
  if (maxAllowedBodies !== undefined) {
    desiredPlanets = Math.max(2, Math.min(desiredPlanets, maxAllowedBodies - 1));
  }

  // Generate geometrically spaced planetary orbital radii within the safe Hill zone.
  const planetRadii: number[] = [];
  if (desiredPlanets === 1) {
    planetRadii.push(0.5 * (minPlanetOrbit + maxPlanetOrbit));
  } else {
    const ratio = Math.pow(maxPlanetOrbit / minPlanetOrbit, 1 / (desiredPlanets - 1));
    for (let p = 0; p < desiredPlanets; p++) {
      const base = minPlanetOrbit * Math.pow(ratio, p);
      const jitter = p === 0 ? 1 : randRange(0.96, 1.04, rng);
      const r = clamp(base * jitter, minPlanetOrbit, maxPlanetOrbit);
      if (p === 0 || r - planetRadii[planetRadii.length - 1] >= 48) {
        planetRadii.push(r);
      }
    }
  }

  // Local solar-system rotation direction (mostly CCW, occasional CW system).
  const sysSpin = rng() < 0.85 ? 1 : -1;

  for (let p = 0; p < planetRadii.length; p++) {
    if (maxAllowedBodies !== undefined && systemBodies.length >= maxAllowedBodies) {
      break;
    }

    const orbitR = planetRadii[p];
    const angle = randRange(0, Math.PI * 2, rng);
    const palette = PLANET_PALETTES[randInt(0, PLANET_PALETTES.length - 1, rng)];

    // Slightly heavier planets tend to form farther out (visual & physical variety).
    const sizeFactor = p >= 1 && rng() < 0.45 ? randRange(0.55, 1.0, rng) : randRange(0.0, 0.65, rng);
    const planetMass = 10 + sizeFactor * 48;
    const planetRadius = 4.0 + sizeFactor * 3.6;
    const hasRing = planetRadius >= 5.6 && rng() < palette.ringChance * 1.4;

    const pCircV = circularSpeed(orbitR, sunMass, config);
    const pEcc = randRange(0.96, 1.04, rng);
    const pSpeed = pCircV * pEcc;
    const { x: px, y: py, vx: pvx, vy: pvy } = computeCircularOrbitState(
      0,
      0,
      0,
      0,
      orbitR,
      angle,
      pSpeed,
      sysSpin,
    );

    const planetName = `${starName} ${ROMAN[p] ?? `${p + 1}`}`;
    const planet: CelestialBody = {
      id: nextId('pl'),
      name: planetName,
      type: 'planet',
      mass: planetMass,
      radius: planetRadius,
      color: palette.color,
      glowColor: palette.glow,
      hasRing,
      position: { x: px, y: py },
      prevPosition: { x: px, y: py },
      velocity: { x: pvx, y: pvy },
      acceleration: { x: 0, y: 0 },
      trail: createTrailBuffer(120),
      systemName: starName,
      mergeCount: 0,
      createdAt: simTime,
    };

    const planetMoons: CelestialBody[] = [];
    const planetHillRadius = hillRadius(orbitR, planetMass, sunMass);
    const maxSafeMoonOrbit = Math.min(24, 0.43 * planetHillRadius);
    const minMoonOrbit = planetRadius + 5.5;

    if (maxSafeMoonOrbit >= planetRadius + 7.5) {
      let desiredMoons = randInt(1, 2, rng);
      if (maxSafeMoonOrbit - minMoonOrbit < 6.8) {
        desiredMoons = 1;
      }
      if (maxAllowedBodies !== undefined) {
        const remaining = maxAllowedBodies - systemBodies.length - 1;
        desiredMoons = Math.min(desiredMoons, Math.max(0, remaining));
      }

      let moonMomentumX = 0;
      let moonMomentumY = 0;

      for (let m = 0; m < desiredMoons; m++) {
        const moonOrbitR =
          desiredMoons === 1
            ? randRange(minMoonOrbit, Math.min(maxSafeMoonOrbit, minMoonOrbit + 8), rng)
            : m === 0
              ? minMoonOrbit + randRange(0, 1.0, rng)
              : Math.min(maxSafeMoonOrbit, minMoonOrbit + randRange(7.5, 12.0, rng));

        const moonAngle = randRange(0, Math.PI * 2, rng);
        const moonMass = randRange(0.03, 0.14, rng);
        const moonRadius = randRange(1.6, 2.5, rng);
        // Retrograde moons (~20%) are even more Hill-stable.
        const moonSpin = rng() < 0.8 ? sysSpin : -sysSpin;

        const mSpeed = circularSpeed(moonOrbitR, planetMass, config) * randRange(0.97, 1.03, rng);
        const moonState = computeCircularOrbitState(
          px,
          py,
          pvx,
          pvy,
          moonOrbitR,
          moonAngle,
          mSpeed,
          moonSpin,
        );

        moonMomentumX += moonMass * (moonState.vx - pvx);
        moonMomentumY += moonMass * (moonState.vy - pvy);

        const moon: CelestialBody = {
          id: nextId('mn'),
          name: `${planetName}${MOON_LETTERS[m] ?? `m${m + 1}`}`,
          type: 'moon',
          mass: moonMass,
          radius: moonRadius,
          color: 0xcbd5e1,
          position: { x: moonState.x, y: moonState.y },
          prevPosition: { x: moonState.x, y: moonState.y },
          velocity: { x: moonState.vx, y: moonState.vy },
          acceleration: { x: 0, y: 0 },
          trail: createTrailBuffer(65),
          systemName: starName,
          mergeCount: 0,
          createdAt: simTime,
        };
        planetMoons.push(moon);
      }

      // Apply moon recoil to parent planet so planet+moon system moves cleanly.
      planet.velocity.x -= moonMomentumX / planetMass;
      planet.velocity.y -= moonMomentumY / planetMass;
    }

    systemBodies.push(planet, ...planetMoons);
  }

  // Zero out local system linear momentum by recoiling the Sun.
  let nonSunPx = 0;
  let nonSunPy = 0;
  for (let i = 1; i < systemBodies.length; i++) {
    nonSunPx += systemBodies[i].mass * systemBodies[i].velocity.x;
    nonSunPy += systemBodies[i].mass * systemBodies[i].velocity.y;
  }
  sun.velocity.x = -nonSunPx / sunMass;
  sun.velocity.y = -nonSunPy / sunMass;

  // Translate and boost the whole system into its galactic orbit.
  for (let i = 0; i < systemBodies.length; i++) {
    const b = systemBodies[i];
    b.position.x += sysX;
    b.position.y += sysY;
    b.prevPosition.x = b.position.x;
    b.prevPosition.y = b.position.y;
    b.velocity.x += sysVx;
    b.velocity.y += sysVy;
  }

  return systemBodies;
}

/**
 * Generates an entire emergent galaxy anchored around a central supermassive Black Hole.
 */
export function createGalaxy(config: CreateGalaxyOptions): CelestialBody[] {
  nextIdCounter = 1;
  systemCounter = 1;
  const rng = config.rng ?? Math.random;

  const targetCount = Math.max(12, Math.round(config.targetObjectCount));
  const blackHoleMass = BASE_BLACK_HOLE_MASS * (config.blackHoleMassScale ?? 1);
  const blackHoleRadius = Math.min(
    MAX_BLACK_HOLE_RADIUS,
    BASE_BLACK_HOLE_RADIUS * Math.cbrt(blackHoleMass / BASE_BLACK_HOLE_MASS),
  );

  const blackHole: CelestialBody = {
    id: 'black-hole',
    name: 'Sagittarius V',
    type: 'black_hole',
    mass: blackHoleMass,
    radius: blackHoleRadius,
    color: 0x05050a,
    glowColor: 0xff8c42,
    position: { x: 0, y: 0 },
    prevPosition: { x: 0, y: 0 },
    velocity: { x: 0, y: 0 },
    acceleration: { x: 0, y: 0 },
    trail: createTrailBuffer(120),
    mergeCount: 0,
    createdAt: 0,
  };

  const bodies: CelestialBody[] = [blackHole];
  const sunPositions: Array<{ x: number; y: number; dist: number; mass: number }> = [];

  const minDiskR = 4_600;
  const maxDiskR = 27_500;
  const minClearance = 2_200;

  // Estimate number of systems needed (~8.2 bodies per average star system).
  const maxSystems = Math.max(2, Math.floor((targetCount - 1) / 5));

  for (let s = 0; s < maxSystems; s++) {
    const remainingBudget = targetCount - bodies.length;
    if (remainingBudget < 4) break;

    // Pick position via golden-angle spiral + fallback best-of-candidates clearance check.
    let chosenX = 0;
    let chosenY = 0;
    let chosenDist = minDiskR;
    let bestMinDist = -1;

    const attempts = 32;
    const baseTheta = s * 2.399963229728653; // Golden angle in radians
    const baseProgress = Math.sqrt((s + 0.6) / Math.max(targetCount / 8.2, 4));
    const preferredR = clamp(
      minDiskR + (maxDiskR - minDiskR) * Math.min(baseProgress, 1),
      minDiskR,
      maxDiskR,
    );

    for (let a = 0; a < attempts; a++) {
      let r: number;
      let theta: number;
      if (a === 0) {
        r = clamp(preferredR + randRange(-700, 700, rng), minDiskR, maxDiskR);
        theta = baseTheta + randRange(-0.18, 0.18, rng);
      } else if (a < 12) {
        r = clamp(preferredR + randRange(-2_500, 2_500, rng), minDiskR, maxDiskR);
        theta = baseTheta + randRange(-0.65, 0.65, rng);
      } else {
        // Uniform disk distribution fallback
        r = Math.sqrt(randRange(minDiskR * minDiskR, maxDiskR * maxDiskR, rng));
        theta = randRange(0, Math.PI * 2, rng);
      }

      const cx = Math.cos(theta) * r;
      const cy = Math.sin(theta) * r;

      let minDist = Infinity;
      for (let i = 0; i < sunPositions.length; i++) {
        const sp = sunPositions[i];
        const d = Math.hypot(cx - sp.x, cy - sp.y);
        if (d < minDist) minDist = d;
      }

      if (minDist > bestMinDist) {
        bestMinDist = minDist;
        chosenX = cx;
        chosenY = cy;
        chosenDist = r;
      }
      if (minDist >= minClearance && a < 8) {
        break;
      }
    }

    // Approximate enclosed galactic mass for clean initial circular orbital velocity.
    let enclosedMass = blackHoleMass;
    for (let i = 0; i < sunPositions.length; i++) {
      if (sunPositions[i].dist < chosenDist) {
        enclosedMass += sunPositions[i].mass;
      }
    }

    const vCirc = circularSpeed(chosenDist, enclosedMass, config.physics);
    // ~12% of systems get higher eccentricity so star systems can naturally cross paths over time.
    const eccFactor = rng() < 0.12 ? randRange(0.76, 0.86, rng) : randRange(0.88, 1.08, rng);
    const vTan = vCirc * eccFactor;

    const unitX = chosenX / chosenDist;
    const unitY = chosenY / chosenDist;
    const sysVx = -unitY * vTan;
    const sysVy = unitX * vTan;

    const maxAllowedForSystem = remainingBudget <= 12 ? remainingBudget : undefined;
    const systemBodies = createStarSystemAt(
      chosenX,
      chosenY,
      sysVx,
      sysVy,
      blackHoleMass,
      chosenDist,
      config.physics,
      0,
      rng,
      maxAllowedForSystem,
    );

    bodies.push(...systemBodies);
    const sun = systemBodies[0];
    sunPositions.push({ x: chosenX, y: chosenY, dist: chosenDist, mass: sun.mass });
  }

  // Cancel total galactic center-of-mass velocity drift so the galaxy stays anchored.
  let totalMass = 0;
  let cmVx = 0;
  let cmVy = 0;
  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    totalMass += b.mass;
    cmVx += b.mass * b.velocity.x;
    cmVy += b.mass * b.velocity.y;
  }
  if (totalMass > 0) {
    cmVx /= totalMass;
    cmVy /= totalMass;
    for (let i = 0; i < bodies.length; i++) {
      bodies[i].velocity.x -= cmVx;
      bodies[i].velocity.y -= cmVy;
    }
  }

  computeAccelerations(bodies, config.physics);
  return bodies;
}

/**
 * Spawns a new complete star system in an open galactic orbital slot using the
 * live gravitational field at that location.
 */
export function spawnNewStarSystem(
  bodies: CelestialBody[],
  config: PhysicsConfig,
  simTime: number,
  rng: () => number = Math.random,
): SpawnSystemResult {
  const blackHole = bodies.find((b) => b.type === 'black_hole');
  const bhX = blackHole ? blackHole.position.x : 0;
  const bhY = blackHole ? blackHole.position.y : 0;
  const bhVx = blackHole ? blackHole.velocity.x : 0;
  const bhVy = blackHole ? blackHole.velocity.y : 0;
  const bhMass = blackHole ? blackHole.mass : BASE_BLACK_HOLE_MASS;

  const existingSuns: CelestialBody[] = [];
  for (let i = 0; i < bodies.length; i++) {
    if (bodies[i].type === 'sun') existingSuns.push(bodies[i]);
  }

  const minSpawnR = 5_200;
  const maxSpawnR = 26_500;
  let bestX = bhX + minSpawnR * 1.5;
  let bestY = bhY;
  let bestDist = minSpawnR * 1.5;
  let bestClearance = -1;

  for (let i = 0; i < 36; i++) {
    const r = Math.sqrt(randRange(minSpawnR * minSpawnR, maxSpawnR * maxSpawnR, rng));
    const theta = randRange(0, Math.PI * 2, rng);
    const cx = bhX + Math.cos(theta) * r;
    const cy = bhY + Math.sin(theta) * r;

    let minSunDist = Infinity;
    for (let s = 0; s < existingSuns.length; s++) {
      const sun = existingSuns[s];
      const d = Math.hypot(cx - sun.position.x, cy - sun.position.y);
      if (d < minSunDist) minSunDist = d;
    }

    if (minSunDist > bestClearance) {
      bestClearance = minSunDist;
      bestX = cx;
      bestY = cy;
      bestDist = r;
    }
  }

  // Measure live inward gravitational acceleration at the chosen point.
  const field = computeGravitationalAccelerationAt(bestX, bestY, bodies, config);
  const radX = (bestX - bhX) / bestDist;
  const radY = (bestY - bhY) / bestDist;
  const inwardAcc = Math.max(0, -(field.x * radX + field.y * radY));

  const fallbackCircular = circularSpeed(bestDist, bhMass, config);
  const measuredCircular = inwardAcc > 0 ? Math.sqrt(bestDist * inwardAcc) : fallbackCircular;
  const eccFactor = randRange(0.88, 1.06, rng);
  const vTan = measuredCircular * eccFactor;

  const sysVx = bhVx - radY * vTan;
  const sysVy = bhVy + radX * vTan;

  const spawnedBodies = createStarSystemAt(
    bestX,
    bestY,
    sysVx,
    sysVy,
    bhMass,
    bestDist,
    config,
    simTime,
    rng,
  );

  bodies.push(...spawnedBodies);
  computeAccelerations(bodies, config);

  const sun = spawnedBodies[0];
  return {
    spawnedBodies,
    event: {
      kind: 'spawn',
      x: bestX,
      y: bestY,
      radius: sun.radius * 2,
      maxRadius: 900,
      color: sun.glowColor ?? sun.color,
      secondaryColor: 0x64dfdf,
      duration: 1.8,
    },
  };
}
