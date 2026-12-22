import { createTrailBuffer, type CelestialBody, type Vec2 } from '../simulation/body';
import type { VisualEffectEvent } from '../simulation/collisions';
import { computeGravitationalAccelerationInto, type PhysicsConfig } from '../simulation/physics';
import { getShipBrakeAccel, getShipThrust } from './catalog';
import type { PlayerControlsState, PlayerShip, Station } from './types';

const SHIP_RADIUS = 5.0;
const MAX_REL_BH_SPEED = 3_500;
const BOOST_MULTIPLIER = 1.75;

const gravityScratch: Vec2 = { x: 0, y: 0 };

export function createPlayerShip(
  starterPlanet: CelestialBody | null,
  starterStation: Station | null,
  bodies: CelestialBody[],
  physics: PhysicsConfig,
): PlayerShip {
  let x = 11_000;
  let y = 0;
  let vx = 0;
  let vy = 0;

  if (starterStation && starterPlanet) {
    const dx = starterStation.position.x - starterPlanet.position.x;
    const dy = starterStation.position.y - starterPlanet.position.y;
    const len = Math.hypot(dx, dy) || 1;
    const dirX = dx / len;
    const dirY = dy / len;
    const distFromStation = 130;

    x = starterStation.position.x + dirX * distFromStation;
    y = starterStation.position.y + dirY * distFromStation;
    vx = starterStation.velocity.x * 0.65 + starterPlanet.velocity.x * 0.35;
    vy = starterStation.velocity.y * 0.65 + starterPlanet.velocity.y * 0.35;
  } else if (starterPlanet) {
    const r = starterPlanet.radius + 95;
    const speed = Math.sqrt((physics.G * starterPlanet.mass) / Math.max(r, 1));
    x = starterPlanet.position.x + r;
    y = starterPlanet.position.y;
    vx = starterPlanet.velocity.x;
    vy = starterPlanet.velocity.y + speed;
  } else {
    const bh = bodies.find((b) => b.type === 'black_hole');
    if (bh) {
      const r = 11_000;
      const v = Math.sqrt((physics.G * bh.mass) / r);
      x = bh.position.x + r;
      y = bh.position.y;
      vx = bh.velocity.x;
      vy = bh.velocity.y + v;
    }
  }

  return {
    position: { x, y },
    prevPosition: { x, y },
    velocity: { x: vx, y: vy },
    angle: starterStation
      ? Math.atan2(starterStation.position.y - y, starterStation.position.x - x)
      : 0,
    radius: SHIP_RADIUS,
    invincible: true,
    debris: 0,
    totalDebrisCollected: 0,
    totalKills: 0,
    ownedWeapons: ['pulse_cannon'],
    equippedWeapon: 'pulse_cannon',
    upgrades: {
      thrusters: 0,
      stabilizer: 0,
      overclock: 0,
      caliber: 0,
      magnet: 0,
    },
    fireCooldown: 0,
    shieldFlashTimer: 0,
    thrustDir: { x: 0, y: 0 },
    localThrust: { x: 0, y: 0 },
    isBoosting: false,
    isBraking: false,
    dockedStationId: null,
    trail: createTrailBuffer(110),
  };
}

function findReferenceVelocity(
  player: PlayerShip,
  bodies: CelestialBody[],
  stations: Station[],
): Vec2 {
  let bestDist = 450;
  let refVx = 0;
  let refVy = 0;
  let found = false;

  for (let i = 0; i < stations.length; i++) {
    const st = stations[i];
    const d = Math.hypot(player.position.x - st.position.x, player.position.y - st.position.y);
    if (d < bestDist) {
      bestDist = d;
      refVx = st.velocity.x;
      refVy = st.velocity.y;
      found = true;
    }
  }
  if (found) return { x: refVx, y: refVy };

  bestDist = 420;
  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    if (b.type !== 'planet') continue;
    const d = Math.hypot(player.position.x - b.position.x, player.position.y - b.position.y);
    if (d < bestDist) {
      bestDist = d;
      refVx = b.velocity.x;
      refVy = b.velocity.y;
      found = true;
    }
  }
  if (found) return { x: refVx, y: refVy };

  bestDist = 1_600;
  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    if (b.type !== 'sun') continue;
    const d = Math.hypot(player.position.x - b.position.x, player.position.y - b.position.y);
    if (d < bestDist) {
      bestDist = d;
      refVx = b.velocity.x;
      refVy = b.velocity.y;
      found = true;
    }
  }
  if (found) return { x: refVx, y: refVy };

  const bh = bodies.find((b) => b.type === 'black_hole');
  return bh ? { x: bh.velocity.x, y: bh.velocity.y } : { x: 0, y: 0 };
}

export function stepPlayerShip(
  player: PlayerShip,
  controls: PlayerControlsState,
  bodies: CelestialBody[],
  stations: Station[],
  dt: number,
  physics: PhysicsConfig,
  effects: VisualEffectEvent[],
): void {
  if (player.fireCooldown > 0) {
    player.fireCooldown = Math.max(0, player.fireCooldown - dt);
  }
  if (player.shieldFlashTimer > 0) {
    player.shieldFlashTimer = Math.max(0, player.shieldFlashTimer - dt);
  }

  // While docked, lock the ship gently onto its station.
  if (player.dockedStationId) {
    const docked = stations.find((s) => s.id === player.dockedStationId);
    if (docked) {
      player.prevPosition.x = player.position.x;
      player.prevPosition.y = player.position.y;
      player.position.x = docked.position.x;
      player.position.y = docked.position.y;
      player.velocity.x = docked.velocity.x;
      player.velocity.y = docked.velocity.y;
      player.thrustDir.x = 0;
      player.thrustDir.y = 0;
      player.localThrust.x = 0;
      player.localThrust.y = 0;
      player.isBoosting = false;
      player.isBraking = false;
      return;
    }
    player.dockedStationId = null;
  }

  player.prevPosition.x = player.position.x;
  player.prevPosition.y = player.position.y;

  // Orient ship toward cursor first so thrusters act relative to current heading.
  const aimDx = controls.aimWorldX - player.position.x;
  const aimDy = controls.aimWorldY - player.position.y;
  if (aimDx * aimDx + aimDy * aimDy > 1e-6) {
    player.angle = Math.atan2(aimDy, aimDx);
  }

  // Ship-local axes (Y-down world coordinates): forward = nose, right = starboard.
  const fwdX = Math.cos(player.angle);
  const fwdY = Math.sin(player.angle);
  const rightX = -fwdY;
  const rightY = fwdX;

  const localFwd = (controls.up ? 1 : 0) - (controls.down ? 1 : 0);
  const localRight = (controls.right ? 1 : 0) - (controls.left ? 1 : 0);

  let nf = localFwd;
  let nr = localRight;
  const hasThrust = nf !== 0 || nr !== 0;
  if (hasThrust) {
    const len = Math.hypot(nf, nr);
    nf /= len;
    nr /= len;
  }

  const tx = fwdX * nf + rightX * nr;
  const ty = fwdY * nf + rightY * nr;

  player.localThrust.x = nf;
  player.localThrust.y = nr;
  player.thrustDir.x = tx;
  player.thrustDir.y = ty;
  player.isBoosting = hasThrust && controls.boost;
  player.isBraking = controls.brake;

  const thrustMag = hasThrust ? getShipThrust(player) * (controls.boost ? BOOST_MULTIPLIER : 1.0) : 0;

  // Gravity at current position
  computeGravitationalAccelerationInto(
    player.position.x,
    player.position.y,
    bodies,
    physics,
    gravityScratch,
  );
  const ax0 = gravityScratch.x + tx * thrustMag;
  const ay0 = gravityScratch.y + ty * thrustMag;

  // Velocity-Verlet advance
  const halfDtSq = 0.5 * dt * dt;
  const halfDt = 0.5 * dt;
  player.position.x += player.velocity.x * dt + ax0 * halfDtSq;
  player.position.y += player.velocity.y * dt + ay0 * halfDtSq;

  computeGravitationalAccelerationInto(
    player.position.x,
    player.position.y,
    bodies,
    physics,
    gravityScratch,
  );
  const ax1 = gravityScratch.x + tx * thrustMag;
  const ay1 = gravityScratch.y + ty * thrustMag;

  player.velocity.x += (ax0 + ax1) * halfDt;
  player.velocity.y += (ay0 + ay1) * halfDt;

  // Relative braking toward nearest station / planet / sun / black hole.
  if (controls.brake) {
    const refVel = findReferenceVelocity(player, bodies, stations);
    const dvx = player.velocity.x - refVel.x;
    const dvy = player.velocity.y - refVel.y;
    const relSpeed = Math.hypot(dvx, dvy);
    const maxDeltaV = getShipBrakeAccel(player) * dt;

    if (relSpeed <= maxDeltaV) {
      player.velocity.x = refVel.x;
      player.velocity.y = refVel.y;
    } else if (relSpeed > 1e-6) {
      const factor = maxDeltaV / relSpeed;
      player.velocity.x -= dvx * factor;
      player.velocity.y -= dvy * factor;
    }
  }

  // Numerical safety speed clamp relative to the black hole.
  const bh = bodies.find((b) => b.type === 'black_hole');
  const refVx = bh ? bh.velocity.x : 0;
  const refVy = bh ? bh.velocity.y : 0;
  const rvx = player.velocity.x - refVx;
  const rvy = player.velocity.y - refVy;
  const rSpeed = Math.hypot(rvx, rvy);
  if (rSpeed > MAX_REL_BH_SPEED) {
    const scale = MAX_REL_BH_SPEED / rSpeed;
    player.velocity.x = refVx + rvx * scale;
    player.velocity.y = refVy + rvy * scale;
  }

  // Invincible celestial body bounce.
  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    const dx = player.position.x - b.position.x;
    const dy = player.position.y - b.position.y;
    const minDist = b.radius + player.radius;
    const distSq = dx * dx + dy * dy;

    if (distSq < minDist * minDist) {
      const dist = Math.sqrt(distSq);
      const nx = dist > 1e-6 ? dx / dist : 1;
      const ny = dist > 1e-6 ? dy / dist : 0;

      player.position.x = b.position.x + nx * (minDist + 1.5);
      player.position.y = b.position.y + ny * (minDist + 1.5);

      const relVx = player.velocity.x - b.velocity.x;
      const relVy = player.velocity.y - b.velocity.y;
      const vn = relVx * nx + relVy * ny;
      if (vn < 0) {
        const restitution = 0.65;
        player.velocity.x -= (1 + restitution) * vn * nx;
        player.velocity.y -= (1 + restitution) * vn * ny;
      }

      if (player.shieldFlashTimer <= 0.05) {
        effects.push({
          kind: 'shield_hit',
          x: player.position.x - nx * player.radius,
          y: player.position.y - ny * player.radius,
          radius: player.radius * 1.4,
          maxRadius: player.radius * 5,
          color: 0x64dfdf,
          secondaryColor: 0xffffff,
          duration: 0.35,
        });
      }
      player.shieldFlashTimer = 0.25;
    }
  }
}
