import { BODY_DEFS, STATION_DEFS } from './config';
import { checkBodyCollision, computeGravityAt, sampleSolarAt } from './gravity';
import { computePrediction } from './predict';
import { evaluateBodiesAt, evaluateStationsAt, generateBodyPhases, generateStationPhases } from './rails';
import type { ControlInput, SimConfig, Vec2, WorldState } from './types';

function normalizeAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

function rotateToward(current: number, target: number, maxStep: number): number {
  const diff = normalizeAngle(target - current);
  if (Math.abs(diff) <= maxStep) return target;
  return current + Math.sign(diff) * maxStep;
}

export function createWorld(config: SimConfig): WorldState {
  const bodyPhases = generateBodyPhases(BODY_DEFS, config.seed);
  const stationPhases = generateStationPhases(STATION_DEFS, config.seed);

  const bodies = evaluateBodiesAt(BODY_DEFS, bodyPhases, 0, config.railSpeedScale);
  const stations = evaluateStationsAt(STATION_DEFS, stationPhases, bodies, 0, config.railSpeedScale);

  const startStation = stations.find((s) => s.def.isStart) ?? stations[0];
  const defaultTarget = stations.find((s) => s.def.id === 'st-lunaire') ?? stations[1] ?? null;

  // Spawn slightly ahead on the same circular orbit as the starting station
  const parent = bodies.find((b) => b.def.id === startStation.def.parentId);
  const px = parent?.x ?? 0;
  const py = parent?.y ?? 0;
  const pvx = parent?.vx ?? 0;
  const pvy = parent?.vy ?? 0;
  const r = startStation.def.orbitRadius;
  const spawnPhase = startStation.angle + 0.55;
  const spawnX = px + Math.cos(spawnPhase) * r;
  const spawnY = py + Math.sin(spawnPhase) * r;
  const vCirc = parent ? Math.sqrt((config.gravityG * parent.def.mass) / r) : 0;
  const spawnVx = pvx - Math.sin(spawnPhase) * vCirc;
  const spawnVy = pvy + Math.cos(spawnPhase) * vCirc;
  const spawnAngle = Math.atan2(spawnVy - pvy, spawnVx - pvx);

  const solar = sampleSolarAt(spawnX, spawnY, bodies, config);
  const prediction = computePrediction(
    spawnX,
    spawnY,
    spawnVx,
    spawnVy,
    0,
    BODY_DEFS,
    STATION_DEFS,
    bodyPhases,
    stationPhases,
    config,
    defaultTarget?.def.id ?? null
  );

  return {
    simTime: 0,
    config: { ...config },
    bodyDefs: BODY_DEFS,
    stationDefs: STATION_DEFS,
    bodyPhases,
    stationPhases,
    bodies,
    stations,
    ship: {
      x: spawnX,
      y: spawnY,
      vx: spawnVx,
      vy: spawnVy,
      angle: spawnAngle,
      fuel: config.fuelCapacity,
      thrusting: 0,
      brakingModeUsed: 'rear-axis',
      status: 'flying',
      dockedStationId: null,
      crashedBodyId: null,
    },
    selectedTargetId: defaultTarget?.def.id ?? null,
    telemetry: {
      deltaVSpent: 0,
      transferTime: 0,
      currentG: 0,
      peakG: 0,
      speed: Math.hypot(spawnVx, spawnVy),
      relSpeedToTarget: defaultTarget
        ? Math.hypot(spawnVx - defaultTarget.vx, spawnVy - defaultTarget.vy)
        : null,
      distToTarget: defaultTarget
        ? Math.hypot(spawnX - defaultTarget.x, spawnY - defaultTarget.y)
        : null,
      solar,
      dockCount: 0,
      lastDockMessage: null,
    },
    prediction,
    trail: [{ x: spawnX, y: spawnY }],
  };
}

let trailAccum = 0;
const tmpGravity: Vec2 = { x: 0, y: 0 };

/**
 * Advance the world by one fixed timestep `dt`.
 */
export function stepWorld(world: WorldState, input: ControlInput, dt: number): void {
  const { config, ship } = world;
  world.simTime += dt;

  evaluateBodiesAt(world.bodyDefs, world.bodyPhases, world.simTime, config.railSpeedScale, world.bodies);
  evaluateStationsAt(
    world.stationDefs,
    world.stationPhases,
    world.bodies,
    world.simTime,
    config.railSpeedScale,
    world.stations
  );

  if (ship.status === 'crashed') {
    ship.thrusting = 0;
    return;
  }

  const targetStation = world.selectedTargetId
    ? world.stations.find((s) => s.def.id === world.selectedTargetId) ?? null
    : null;

  // Handle docked state: follow station, stay topped up, undock on any thrust input
  if (ship.status === 'docked' && ship.dockedStationId) {
    const docked = world.stations.find((s) => s.def.id === ship.dockedStationId);
    if (docked) {
      ship.x = docked.x;
      ship.y = docked.y;
      ship.vx = docked.vx;
      ship.vy = docked.vy;
      ship.fuel = config.fuelCapacity;

      // Still allow manual rotation while docked
      if (input.turnLeft) ship.angle -= config.turnRate * dt;
      if (input.turnRight) ship.angle += config.turnRate * dt;

      if (input.thrustForward || input.brake) {
        ship.status = 'flying';
        ship.dockedStationId = null;
        // Nudge slightly out of the center so the ship doesn't immediately re-dock
        ship.x += Math.cos(ship.angle) * (docked.def.dockRadius + 10);
        ship.y += Math.sin(ship.angle) * (docked.def.dockRadius + 10);
        world.telemetry.lastDockMessage = null;
        world.telemetry.transferTime = 0;
        world.telemetry.deltaVSpent = 0;
        world.telemetry.peakG = 0;
        world.trail = [{ x: ship.x, y: ship.y }];
      } else {
        updateTelemetry(world, targetStation, 0);
        world.prediction = computePrediction(
          ship.x,
          ship.y,
          ship.vx,
          ship.vy,
          world.simTime,
          world.bodyDefs,
          world.stationDefs,
          world.bodyPhases,
          world.stationPhases,
          config,
          world.selectedTargetId
        );
        return;
      }
    }
  }

  // Manual or assisted rotation (always available even at 0 fuel)
  if (input.turnLeft) {
    ship.angle -= config.turnRate * dt;
  } else if (input.turnRight) {
    ship.angle += config.turnRate * dt;
  } else if (input.assistOrientation !== 'none') {
    let desired: number | null = null;
    if (input.assistOrientation === 'prograde') {
      const refVx = targetStation && Math.hypot(ship.x - targetStation.x, ship.y - targetStation.y) < 360
        ? ship.vx - targetStation.vx
        : ship.vx;
      const refVy = targetStation && Math.hypot(ship.x - targetStation.x, ship.y - targetStation.y) < 360
        ? ship.vy - targetStation.vy
        : ship.vy;
      if (Math.hypot(refVx, refVy) > 1) desired = Math.atan2(refVy, refVx);
    } else if (input.assistOrientation === 'retrograde') {
      const refVx = targetStation && Math.hypot(ship.x - targetStation.x, ship.y - targetStation.y) < 360
        ? ship.vx - targetStation.vx
        : ship.vx;
      const refVy = targetStation && Math.hypot(ship.x - targetStation.x, ship.y - targetStation.y) < 360
        ? ship.vy - targetStation.vy
        : ship.vy;
      if (Math.hypot(refVx, refVy) > 1) desired = Math.atan2(-refVy, -refVx);
    } else if (input.assistOrientation === 'target' && targetStation) {
      desired = Math.atan2(targetStation.y - ship.y, targetStation.x - ship.x);
    }
    if (desired !== null) {
      ship.angle = rotateToward(ship.angle, desired, config.turnRate * dt);
    }
  }

  // Solar recharge
  const solar = sampleSolarAt(ship.x, ship.y, world.bodies, config);
  ship.fuel = Math.min(config.fuelCapacity, ship.fuel + solar.rate * dt);

  // Gravity at current position
  computeGravityAt(ship.x, ship.y, world.bodies, config.gravityG, tmpGravity);
  const gMag = Math.hypot(tmpGravity.x, tmpGravity.y);

  // Compute thrust vector
  let thrustAx = 0;
  let thrustAy = 0;
  let throttle = 0;
  ship.brakingModeUsed = input.brakeMode;

  if (ship.fuel > 0.05) {
    if (input.thrustForward && !input.brake) {
      const burn = config.fuelBurnRate * dt;
      const scale = ship.fuel >= burn ? 1 : ship.fuel / burn;
      const accel = config.mainThrust * scale;
      thrustAx = Math.cos(ship.angle) * accel;
      thrustAy = Math.sin(ship.angle) * accel;
      ship.fuel = Math.max(0, ship.fuel - burn * scale);
      throttle = scale;
      world.telemetry.deltaVSpent += accel * dt;
    } else if (input.brake) {
      const maxBrakeAccel = config.mainThrust * config.retroRatio;
      const burn = config.fuelBurnRate * config.retroRatio * dt;
      const scale = ship.fuel >= burn ? 1 : ship.fuel / burn;
      const accel = maxBrakeAccel * scale;

      if (input.brakeMode === 'rear-axis') {
        // Mode A: simple reverse thrust along ship axis
        thrustAx = -Math.cos(ship.angle) * accel;
        thrustAy = -Math.sin(ship.angle) * accel;
      } else {
        // Mode B: assisted retrograde brake (relative to close target, else global velocity)
        const nearTarget =
          targetStation && Math.hypot(ship.x - targetStation.x, ship.y - targetStation.y) < 420
            ? targetStation
            : null;
        const rvx = nearTarget ? ship.vx - nearTarget.vx : ship.vx;
        const rvy = nearTarget ? ship.vy - nearTarget.vy : ship.vy;
        const rvLen = Math.hypot(rvx, rvy);
        if (rvLen > 0.8) {
          const clampedAccel = Math.min(accel, rvLen / dt);
          thrustAx = -(rvx / rvLen) * clampedAccel;
          thrustAy = -(rvy / rvLen) * clampedAccel;
        }
      }

      if (Math.hypot(thrustAx, thrustAy) > 0.01) {
        ship.fuel = Math.max(0, ship.fuel - burn * scale);
        throttle = -scale;
        world.telemetry.deltaVSpent += Math.hypot(thrustAx, thrustAy) * dt;
      }
    }
  }

  ship.thrusting = throttle;

  // Semi-implicit Velocity Verlet integration for ship (matches predictor)
  const vxHalf = ship.vx + (tmpGravity.x + thrustAx) * (dt * 0.5);
  const vyHalf = ship.vy + (tmpGravity.y + thrustAy) * (dt * 0.5);
  ship.x += vxHalf * dt;
  ship.y += vyHalf * dt;

  computeGravityAt(ship.x, ship.y, world.bodies, config.gravityG, tmpGravity);
  ship.vx = vxHalf + (tmpGravity.x + thrustAx) * (dt * 0.5);
  ship.vy = vyHalf + (tmpGravity.y + thrustAy) * (dt * 0.5);

  // Record breadcrumb trail
  trailAccum += dt;
  if (trailAccum >= 0.14) {
    trailAccum = 0;
    const last = world.trail[world.trail.length - 1];
    if (!last || Math.hypot(ship.x - last.x, ship.y - last.y) > 8) {
      world.trail.push({ x: ship.x, y: ship.y });
      if (world.trail.length > 260) {
        world.trail.shift();
      }
    }
  }

  // Body collision check
  const hitBody = checkBodyCollision(ship.x, ship.y, world.bodies, 6);
  if (hitBody) {
    ship.status = 'crashed';
    ship.crashedBodyId = hitBody;
    ship.thrusting = 0;
  } else {
    // Docking check (only when not actively accelerating away)
    if (!input.thrustForward && !input.brake && world.telemetry.transferTime > 1.2) {
      for (let i = 0; i < world.stations.length; i++) {
        const s = world.stations[i];
        const dist = Math.hypot(ship.x - s.x, ship.y - s.y);
        if (dist <= s.def.dockRadius) {
          const relSpeed = Math.hypot(ship.vx - s.vx, ship.vy - s.vy);
          if (relSpeed <= config.dockMaxRelSpeed) {
            ship.status = 'docked';
            ship.dockedStationId = s.def.id;
            ship.fuel = config.fuelCapacity;
            world.telemetry.dockCount += 1;
            world.telemetry.lastDockMessage = `Amarré à ${s.def.name} (v_rel ${relSpeed.toFixed(1)})`;
            break;
          }
        }
      }
    }
  }

  world.telemetry.transferTime += dt;
  updateTelemetry(world, targetStation, gMag);

  world.prediction = computePrediction(
    ship.x,
    ship.y,
    ship.vx,
    ship.vy,
    world.simTime,
    world.bodyDefs,
    world.stationDefs,
    world.bodyPhases,
    world.stationPhases,
    config,
    world.selectedTargetId
  );
}

function updateTelemetry(
  world: WorldState,
  targetStation: WorldState['stations'][number] | null,
  gMag: number
): void {
  const { ship, telemetry, config } = world;
  telemetry.solar = sampleSolarAt(ship.x, ship.y, world.bodies, config);
  telemetry.currentG = gMag / 100; // normalized readable "g" scale
  if (telemetry.currentG > telemetry.peakG) {
    telemetry.peakG = telemetry.currentG;
  }
  telemetry.speed = Math.hypot(ship.vx, ship.vy);
  if (targetStation) {
    telemetry.distToTarget = Math.hypot(ship.x - targetStation.x, ship.y - targetStation.y);
    telemetry.relSpeedToTarget = Math.hypot(ship.vx - targetStation.vx, ship.vy - targetStation.vy);
  } else {
    telemetry.distToTarget = null;
    telemetry.relSpeedToTarget = null;
  }
}

export function refreshPrediction(world: WorldState): void {
  world.prediction = computePrediction(
    world.ship.x,
    world.ship.y,
    world.ship.vx,
    world.ship.vy,
    world.simTime,
    world.bodyDefs,
    world.stationDefs,
    world.bodyPhases,
    world.stationPhases,
    world.config,
    world.selectedTargetId
  );
}

export function applyConfigLive(world: WorldState, nextConfig: SimConfig): void {
  const prevRatio = world.config.fuelCapacity > 0 ? world.ship.fuel / world.config.fuelCapacity : 1;
  world.config = { ...nextConfig };
  world.ship.fuel = Math.min(nextConfig.fuelCapacity, prevRatio * nextConfig.fuelCapacity);
  refreshPrediction(world);
}
