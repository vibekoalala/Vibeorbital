import type { CelestialBody, Vec2 } from '../simulation/body';
import type { VisualEffectEvent } from '../simulation/collisions';
import {
  circularSpeed,
  computeGravitationalAccelerationInto,
  type PhysicsConfig,
} from '../simulation/physics';
import { getDockTolerances } from './catalog';
import { createStationMarket, SPECIALTY_ORDER } from './economy';
import type { DockingStatus, PlayerShip, Station } from './types';

const STATION_RADIUS = 11;
const DOCK_DISPLAY_RANGE = 380;

const STATION_PREFIXES = ['Relais', 'Comptoir', 'Station', 'Avant-poste', 'Dock', 'Base'];

const gravityScratch: Vec2 = { x: 0, y: 0 };

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function createStationAroundPlanet(
  planet: CelestialBody,
  sun: CelestialBody | undefined,
  physics: PhysicsConfig,
  idIndex: number,
): Station {
  const minR = planet.radius + 12;
  let maxR = planet.radius + 16;
  if (sun) {
    const sunDist = Math.hypot(planet.position.x - sun.position.x, planet.position.y - sun.position.y);
    const hillR = sunDist * Math.cbrt(planet.mass / (3 * Math.max(sun.mass, 1)));
    maxR = Math.max(planet.radius + 13, 0.48 * hillR);
  }
  const orbitRadius = clamp(planet.radius + 15, minR, maxR);
  const orbitAngle = Math.random() * Math.PI * 2;
  const orbitSpin = Math.random() < 0.75 ? 1 : -1;

  const relX = Math.cos(orbitAngle) * orbitRadius;
  const relY = Math.sin(orbitAngle) * orbitRadius;
  const speed = circularSpeed(orbitRadius, planet.mass, physics);
  const relVx = -Math.sin(orbitAngle) * speed * orbitSpin;
  const relVy = Math.cos(orbitAngle) * speed * orbitSpin;

  const px = planet.position.x + relX;
  const py = planet.position.y + relY;
  const prefix = STATION_PREFIXES[idIndex % STATION_PREFIXES.length];
  const specialty = SPECIALTY_ORDER[idIndex % SPECIALTY_ORDER.length];

  return {
    id: `st-${idIndex}`,
    name: `${prefix} ${planet.name}`,
    hostPlanetId: planet.id,
    systemName: planet.systemName ?? '',
    specialty,
    discovered: false,
    market: createStationMarket(specialty),
    contracts: [],
    orbitRadius,
    orbitAngle,
    orbitSpin,
    position: { x: px, y: py },
    prevPosition: { x: px, y: py },
    velocity: { x: planet.velocity.x + relVx, y: planet.velocity.y + relVy },
    radius: STATION_RADIUS,
    rotation: Math.random() * Math.PI * 2,
  };
}

function createFrontierStarterStation(
  bodies: CelestialBody[],
  physics: PhysicsConfig,
  idIndex: number,
): Station {
  const bh = bodies.find((b) => b.type === 'black_hole');
  const bhX = bh ? bh.position.x : 0;
  const bhY = bh ? bh.position.y : 0;
  const bhVx = bh ? bh.velocity.x : 0;
  const bhVy = bh ? bh.velocity.y : 0;
  const bhMass = bh ? bh.mass : 4_500_000;

  const suns: CelestialBody[] = [];
  for (let i = 0; i < bodies.length; i++) {
    if (bodies[i].type === 'sun') suns.push(bodies[i]);
  }

  let bestX = bhX + 27_200;
  let bestY = bhY;
  let bestR = 27_200;
  let anchorSun: CelestialBody | null = null;

  if (suns.length > 0) {
    const outerSuns = suns
      .map((sun) => ({
        sun,
        distFromBh: Math.hypot(sun.position.x - bhX, sun.position.y - bhY),
      }))
      .sort((a, b) => b.distFromBh - a.distFromBh);

    const candidateCount = Math.min(3, outerSuns.length);
    const chosen = outerSuns[Math.floor(Math.random() * candidateCount)];
    anchorSun = chosen.sun;
    const anchorSunR = chosen.distFromBh;
    const outwardAngle = Math.atan2(anchorSun.position.y - bhY, anchorSun.position.x - bhX);

    // Measure the outer planetary extent of the chosen frontier solar system.
    let systemExtent = 0;
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      if (b.id === anchorSun.id || b.systemName !== anchorSun.systemName) continue;
      const d = Math.hypot(b.position.x - anchorSun.position.x, b.position.y - anchorSun.position.y);
      if (d > systemExtent) systemExtent = d;
    }

    const minSafeSunDist = Math.max(950, systemExtent + 350);
    const targetSunDist = Math.max(1_250, systemExtent + 550);
    const maxSafeSunDist = targetSunDist + 350;
    const minBodyClearance = 380;

    let bestScore = -Infinity;
    const samples = 48;

    for (let i = 0; i < samples; i++) {
      // Favor the outer rim side of the anchor solar system so the ship stays at the galaxy edge.
      const offsetAngle = ((i / (samples - 1)) * 2 - 1) * (Math.PI * 0.65) + (Math.random() - 0.5) * 0.08;
      const angle = outwardAngle + offsetAngle;
      const dist = minSafeSunDist + Math.random() * (maxSafeSunDist - minSafeSunDist);
      const cx = anchorSun.position.x + Math.cos(angle) * dist;
      const cy = anchorSun.position.y + Math.sin(angle) * dist;
      const r = Math.hypot(cx - bhX, cy - bhY);

      let minBodyDist = Infinity;
      for (let b = 0; b < bodies.length; b++) {
        if (bodies[b].type === 'black_hole') continue;
        const d = Math.hypot(cx - bodies[b].position.x, cy - bodies[b].position.y);
        if (d < minBodyDist) minBodyDist = d;
      }

      if (minBodyDist < minBodyClearance) continue;

      const distPenalty = Math.abs(dist - targetSunDist);
      const rimBonus = r >= anchorSunR ? 250 : -Math.min(400, (anchorSunR - r) * 0.35);
      const clearanceBonus = Math.min(minBodyDist, 900) * 0.2;
      const score = rimBonus + clearanceBonus - distPenalty;

      if (score > bestScore) {
        bestScore = score;
        bestX = cx;
        bestY = cy;
        bestR = r;
      }
    }

    if (bestScore === -Infinity) {
      bestX = anchorSun.position.x + Math.cos(outwardAngle) * targetSunDist;
      bestY = anchorSun.position.y + Math.sin(outwardAngle) * targetSunDist;
      bestR = Math.hypot(bestX - bhX, bestY - bhY) || 27_200;
    }
  }

  let vx: number;
  let vy: number;
  let orbitRadius = bestR;
  let orbitAngle = Math.atan2(bestY - bhY, bestX - bhX);
  let orbitSpin: 1 | -1 = 1;

  if (anchorSun) {
    // Orbit the anchor outer sun in a retrograde orbit with station-keeping:
    // 1. Retrograde orbits are Hill-stable much farther out (~0.70 R_Hill vs ~0.48 R_Hill prograde).
    // 2. On the outer rim side of the sun, retrograde subtracts from galactic speed instead of
    //    adding to it, keeping total speed well below galactic escape velocity.
    const dx = bestX - anchorSun.position.x;
    const dy = bestY - anchorSun.position.y;
    const sunDist = Math.hypot(dx, dy) || 1;
    const sunCircV = circularSpeed(sunDist, anchorSun.mass, physics);
    const ux = dx / sunDist;
    const uy = dy / sunDist;
    orbitRadius = sunDist;
    orbitAngle = Math.atan2(dy, dx);
    orbitSpin = -1;
    vx = anchorSun.velocity.x + uy * sunCircV;
    vy = anchorSun.velocity.y - ux * sunCircV;
  } else {
    const radX = (bestX - bhX) / bestR;
    const radY = (bestY - bhY) / bestR;
    const vTan = circularSpeed(bestR, bhMass, physics);
    vx = bhVx - radY * vTan;
    vy = bhVy + radX * vTan;
  }

  const specialty = 'tech' as const;

  return {
    id: `st-${idIndex}`,
    name: 'Avant-poste Bordure',
    hostPlanetId: anchorSun ? anchorSun.id : '',
    systemName: '',
    specialty,
    discovered: true,
    market: createStationMarket(specialty),
    contracts: [],
    orbitRadius,
    orbitAngle,
    orbitSpin,
    position: { x: bestX, y: bestY },
    prevPosition: { x: bestX, y: bestY },
    velocity: { x: vx, y: vy },
    radius: STATION_RADIUS,
    rotation: Math.random() * Math.PI * 2,
  };
}

export function spawnStationsForGalaxy(
  bodies: CelestialBody[],
  physics: PhysicsConfig,
): { stations: Station[]; starterPlanet: CelestialBody | null; starterStation: Station | null } {
  const bySystem = new Map<string, { sun?: CelestialBody; planets: CelestialBody[] }>();

  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    if (!b.systemName) continue;
    let entry = bySystem.get(b.systemName);
    if (!entry) {
      entry = { planets: [] };
      bySystem.set(b.systemName, entry);
    }
    if (b.type === 'sun') entry.sun = b;
    else if (b.type === 'planet') entry.planets.push(b);
  }

  const stations: Station[] = [];
  let stationIdx = 1;

  for (const entry of bySystem.values()) {
    if (entry.planets.length === 0) continue;

    let addedInSystem = 0;
    const pickedIndices: number[] = [];

    for (let i = 0; i < entry.planets.length; i++) {
      if (Math.random() < 0.38) {
        pickedIndices.push(i);
      }
    }

    if (pickedIndices.length === 0) {
      pickedIndices.push(Math.floor(Math.random() * entry.planets.length));
    }

    for (let k = 0; k < pickedIndices.length; k++) {
      const planet = entry.planets[pickedIndices[k]];
      const st = createStationAroundPlanet(planet, entry.sun, physics, stationIdx++);
      stations.push(st);
      addedInSystem++;
    }

    if (addedInSystem === 0 && entry.planets.length > 0) {
      const planet = entry.planets[0];
      const st = createStationAroundPlanet(planet, entry.sun, physics, stationIdx++);
      stations.push(st);
    }
  }

  const starterStation = createFrontierStarterStation(bodies, physics, stationIdx++);
  stations.push(starterStation);

  return {
    stations,
    starterPlanet: null,
    starterStation,
  };
}

export function spawnStationsForSystem(
  systemBodies: CelestialBody[],
  existingStations: Station[],
  physics: PhysicsConfig,
  nextIdCounter: () => number,
): Station[] {
  const sun = systemBodies.find((b) => b.type === 'sun');
  const planets = systemBodies.filter((b) => b.type === 'planet');
  if (planets.length === 0) return [];

  const desired = planets.length >= 4 && Math.random() < 0.55 ? 2 : 1;
  const created: Station[] = [];
  const used = new Set<number>();

  while (created.length < desired && used.size < planets.length) {
    const idx = Math.floor(Math.random() * planets.length);
    if (used.has(idx)) continue;
    used.add(idx);
    const st = createStationAroundPlanet(planets[idx], sun, physics, nextIdCounter());
    created.push(st);
    existingStations.push(st);
  }

  return created;
}

export function stepStations(
  stations: Station[],
  bodies: CelestialBody[],
  dt: number,
  physics: PhysicsConfig,
  destroyedBodyIds: Set<string>,
  effects: VisualEffectEvent[],
): void {
  const bodyById = new Map<string, CelestialBody>();
  for (let i = 0; i < bodies.length; i++) {
    bodyById.set(bodies[i].id, bodies[i]);
  }

  let writeIdx = 0;
  for (let i = 0; i < stations.length; i++) {
    const st = stations[i];
    st.prevPosition.x = st.position.x;
    st.prevPosition.y = st.position.y;
    st.rotation += dt * 0.25;

    computeGravitationalAccelerationInto(st.position.x, st.position.y, bodies, physics, gravityScratch);
    let ax = gravityScratch.x;
    let ay = gravityScratch.y;

    // Gentle PD station-keeping around host planet while it survives and stays near orbit.
    const host = destroyedBodyIds.has(st.hostPlanetId) ? undefined : bodyById.get(st.hostPlanetId);
    if (host) {
      const dx = st.position.x - host.position.x;
      const dy = st.position.y - host.position.y;
      const dist = Math.hypot(dx, dy);
      const maxTetherDist = Math.max(60, st.orbitRadius * 2.5);

      if (dist <= maxTetherDist) {
        const safeOrbitR = Math.max(st.orbitRadius, host.radius + st.radius + 3);
        const circV = circularSpeed(safeOrbitR, host.mass, physics);
        const omega = (circV / Math.max(safeOrbitR, 1)) * st.orbitSpin;
        st.orbitAngle += omega * dt;

        const targetX = host.position.x + Math.cos(st.orbitAngle) * safeOrbitR;
        const targetY = host.position.y + Math.sin(st.orbitAngle) * safeOrbitR;
        const targetVx = host.velocity.x - Math.sin(st.orbitAngle) * circV * st.orbitSpin;
        const targetVy = host.velocity.y + Math.cos(st.orbitAngle) * circV * st.orbitSpin;

        const kp = 16;
        const kd = 8;
        ax += (targetX - st.position.x) * kp + (targetVx - st.velocity.x) * kd;
        ay += (targetY - st.position.y) * kp + (targetVy - st.velocity.y) * kd;
      }
    }

    st.velocity.x += ax * dt;
    st.velocity.y += ay * dt;
    st.position.x += st.velocity.x * dt;
    st.position.y += st.velocity.y * dt;

    // Check lethal collision with a sun or black hole.
    let destroyed = false;
    for (let bIdx = 0; bIdx < bodies.length; bIdx++) {
      const b = bodies[bIdx];
      if (b.type !== 'black_hole' && b.type !== 'sun') continue;
      const dx = st.position.x - b.position.x;
      const dy = st.position.y - b.position.y;
      const minDist = st.radius * 0.7 + b.radius;
      if (dx * dx + dy * dy <= minDist * minDist) {
        destroyed = true;
        effects.push({
          kind: 'enemy_explode',
          x: st.position.x,
          y: st.position.y,
          radius: st.radius,
          maxRadius: st.radius * 5,
          color: 0x64dfdf,
          secondaryColor: 0xffbe55,
          duration: 0.65,
        });
        break;
      }
    }

    if (!destroyed) {
      stations[writeIdx++] = st;
    }
  }
  stations.length = writeIdx;
}

export function evaluateDocking(player: PlayerShip, stations: Station[]): DockingStatus | null {
  let nearest: Station | null = null;
  let nearestDist = DOCK_DISPLAY_RANGE;

  for (let i = 0; i < stations.length; i++) {
    const st = stations[i];
    const d = Math.hypot(player.position.x - st.position.x, player.position.y - st.position.y);
    if (d <= nearestDist) {
      nearestDist = d;
      nearest = st;
    }
  }

  if (!nearest) return null;

  const relSpeed = Math.hypot(
    player.velocity.x - nearest.velocity.x,
    player.velocity.y - nearest.velocity.y,
  );
  const { maxDistance, maxRelSpeed } = getDockTolerances(player);
  const distanceOk = nearestDist <= maxDistance;
  const speedOk = relSpeed <= maxRelSpeed;

  return {
    station: nearest,
    distance: nearestDist,
    relSpeed,
    maxDistance,
    maxRelSpeed,
    distanceOk,
    speedOk,
    canDock: distanceOk && speedOk,
  };
}
