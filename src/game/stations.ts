import type { CelestialBody, Vec2 } from '../simulation/body';
import type { VisualEffectEvent } from '../simulation/collisions';
import { computeGravitationalAccelerationInto, type PhysicsConfig } from '../simulation/physics';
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

function circularSpeed(r: number, mass: number, config: PhysicsConfig): number {
  const s2 = config.softening * config.softening;
  const denom = Math.pow(r * r + s2, 0.75);
  return (r * Math.sqrt(config.G * mass)) / denom;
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
  let bestStarterPlanet: CelestialBody | null = null;
  let bestStarterStation: Station | null = null;
  let bestStarterScore = Infinity;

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

      const distFromCenter = Math.hypot(planet.position.x, planet.position.y);
      const score = Math.abs(distFromCenter - 12_000);
      if (score < bestStarterScore) {
        bestStarterScore = score;
        bestStarterPlanet = planet;
        bestStarterStation = st;
      }
    }

    if (addedInSystem === 0 && entry.planets.length > 0) {
      const planet = entry.planets[0];
      const st = createStationAroundPlanet(planet, entry.sun, physics, stationIdx++);
      stations.push(st);
      if (!bestStarterStation) {
        bestStarterPlanet = planet;
        bestStarterStation = st;
      }
    }
  }

  return {
    stations,
    starterPlanet: bestStarterPlanet,
    starterStation: bestStarterStation,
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
