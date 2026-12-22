import type { SoundEngine } from '../audio/soundEngine';
import { createTrailBuffer, type CelestialBody, type Vec2 } from '../simulation/body';
import type { VisualEffectEvent } from '../simulation/collisions';
import { computeGravitationalAccelerationInto, type PhysicsConfig } from '../simulation/physics';
import { maybeSpawnEnemyPowerup } from './anomalies';
import {
  getDamageMultiplier,
  getEnergyRegenRate,
  getMaxEnergy,
  getMaxHull,
  getMaxShield,
  getShieldRegenRate,
  getShipBrakeAccel,
  getShipThrust,
} from './catalog';
import { spawnDebrisFromEnemy } from './debris';
import { pushFloatingText, registerEnemyKillScore } from './progression';
import type { GameState, PlayerControlsState, PlayerShip, Station } from './types';

const SHIP_RADIUS = 5.0;
const MAX_REL_BH_SPEED = 3_500;
const BOOST_MULTIPLIER = 1.75;
const WARP_ENERGY_COST = 32;
const WARP_COOLDOWN = 2.2;
const WARP_MAX_DIST = 260;
const EMP_ENERGY_COST = 40;
const EMP_COOLDOWN = 5.5;
const EMP_RADIUS = 265;

const gravityScratch: Vec2 = { x: 0, y: 0 };

export function createPlayerShip(
  starterPlanet: CelestialBody | null,
  starterStation: Station | null,
  bodies: CelestialBody[],
  physics: PhysicsConfig,
  preferInvincible = false,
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
    invincible: preferInvincible,
    gameOver: false,
    hull: 100,
    maxHull: 100,
    shield: 80,
    maxShield: 80,
    shieldRegenDelayTimer: 0,
    energy: 100,
    maxEnergy: 100,
    damageCooldown: 0,
    warpCooldown: 0,
    warpMaxCooldown: WARP_COOLDOWN,
    empCooldown: 0,
    empMaxCooldown: EMP_COOLDOWN,
    overdriveTimer: 0,
    wormholeCooldown: 0,
    solarScoopActive: false,
    cargo: {
      iridium: 0,
      he3: 0,
      quantum: 0,
      relic: 0,
    },
    drones: [],
    score: 0,
    comboCount: 0,
    comboTimer: 0,
    maxCombo: 0,
    slingshotCount: 0,
    contractsCompleted: 0,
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
      shields: 0,
      reactor: 0,
      drones: 0,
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

export function applyDamageToPlayer(
  state: GameState,
  rawDamage: number,
  hitX: number,
  hitY: number,
  effects: VisualEffectEvent[],
  sound: SoundEngine,
): void {
  const player = state.player;
  if (player.gameOver || player.dockedStationId) return;

  if (player.invincible) {
    if (player.shieldFlashTimer <= 0.05) {
      effects.push({
        kind: 'shield_hit',
        x: hitX,
        y: hitY,
        radius: player.radius * 1.2,
        maxRadius: player.radius * 4.2,
        color: 0x64dfdf,
        secondaryColor: 0xffffff,
        duration: 0.28,
      });
      sound.playShieldHit();
    }
    player.shieldFlashTimer = 0.22;
    return;
  }

  if (player.damageCooldown > 0) return;

  player.damageCooldown = 0.22;
  player.shieldRegenDelayTimer = 2.8;
  player.shieldFlashTimer = 0.25;

  let remaining = rawDamage;
  let hitHull = false;

  if (player.shield > 0) {
    const absorbed = Math.min(player.shield, remaining);
    player.shield -= absorbed;
    remaining -= absorbed;
  }

  if (remaining > 0) {
    player.hull = Math.max(0, player.hull - remaining);
    hitHull = true;
    state.pendingShake = Math.max(state.pendingShake, 7);
    effects.push({
      kind: 'hit',
      x: hitX,
      y: hitY,
      radius: player.radius * 1.2,
      maxRadius: player.radius * 4.8,
      color: 0xff595e,
      secondaryColor: 0xffd166,
      duration: 0.3,
    });
    sound.playHullHit();
  } else {
    effects.push({
      kind: 'shield_hit',
      x: hitX,
      y: hitY,
      radius: player.radius * 1.2,
      maxRadius: player.radius * 4.2,
      color: 0x64dfdf,
      secondaryColor: 0xffffff,
      duration: 0.28,
    });
    sound.playShieldHit();
  }

  if (player.hull <= 0 && hitHull) {
    player.hull = 0;
    player.gameOver = true;
    state.pendingShake = Math.max(state.pendingShake, 18);
    effects.push({
      kind: 'enemy_explode',
      x: player.position.x,
      y: player.position.y,
      radius: player.radius * 1.5,
      maxRadius: 110,
      color: 0xff595e,
      secondaryColor: 0xffd166,
      duration: 1.2,
    });
    sound.playGameOver();
  }
}

export function tryTriggerWarpDash(
  state: GameState,
  aimWorldX: number,
  aimWorldY: number,
  bodies: CelestialBody[],
  effects: VisualEffectEvent[],
  sound: SoundEngine,
): boolean {
  const player = state.player;
  if (player.gameOver || player.dockedStationId || player.warpCooldown > 0) return false;
  const free = player.invincible || player.overdriveTimer > 0;
  if (!free && player.energy < WARP_ENERGY_COST) {
    pushFloatingText(state, player.position.x, player.position.y - 16, 'Énergie insuffisante', '#ffbe55', 0.9);
    return false;
  }

  if (!free) {
    player.energy = Math.max(0, player.energy - WARP_ENERGY_COST);
  }
  player.warpCooldown = WARP_COOLDOWN;
  player.damageCooldown = Math.max(player.damageCooldown, 0.45);

  const dx = aimWorldX - player.position.x;
  const dy = aimWorldY - player.position.y;
  const rawDist = Math.hypot(dx, dy);
  const dirX = rawDist > 1e-3 ? dx / rawDist : Math.cos(player.angle);
  const dirY = rawDist > 1e-3 ? dy / rawDist : Math.sin(player.angle);
  const jumpDist = rawDist > 40 ? Math.min(rawDist, WARP_MAX_DIST) : WARP_MAX_DIST;

  const startX = player.position.x;
  const startY = player.position.y;
  let destX = startX + dirX * jumpDist;
  let destY = startY + dirY * jumpDist;

  // Push outside any celestial body if landing inside one
  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    const bx = destX - b.position.x;
    const by = destY - b.position.y;
    const minD = b.radius + player.radius + 16;
    const dSq = bx * bx + by * by;
    if (dSq < minD * minD) {
      const d = Math.sqrt(dSq) || 1;
      destX = b.position.x + (bx / d) * minD;
      destY = b.position.y + (by / d) * minD;
    }
  }

  player.prevPosition.x = startX;
  player.prevPosition.y = startY;
  player.position.x = destX;
  player.position.y = destY;
  player.velocity.x += dirX * 135;
  player.velocity.y += dirY * 135;

  effects.push(
    {
      kind: 'warp_flash',
      x: startX,
      y: startY,
      radius: 6,
      maxRadius: 56,
      color: 0x56cfe1,
      secondaryColor: 0xffffff,
      duration: 0.38,
    },
    {
      kind: 'warp_flash',
      x: destX,
      y: destY,
      radius: 8,
      maxRadius: 68,
      color: 0x72efdd,
      secondaryColor: 0xffffff,
      duration: 0.45,
    },
  );
  state.pendingShake = Math.max(state.pendingShake, 6);
  sound.playWarp();
  return true;
}

export function tryTriggerEmpNova(
  state: GameState,
  effects: VisualEffectEvent[],
  sound: SoundEngine,
): boolean {
  const player = state.player;
  if (player.gameOver || player.dockedStationId || player.empCooldown > 0) return false;
  const free = player.invincible || player.overdriveTimer > 0;
  if (!free && player.energy < EMP_ENERGY_COST) {
    pushFloatingText(state, player.position.x, player.position.y - 16, 'Énergie insuffisante', '#ffbe55', 0.9);
    return false;
  }

  if (!free) {
    player.energy = Math.max(0, player.energy - EMP_ENERGY_COST);
  }
  player.empCooldown = EMP_COOLDOWN;

  const px = player.position.x;
  const py = player.position.y;
  const rSq = EMP_RADIUS * EMP_RADIUS;

  // Destroy enemy projectiles inside EMP radius
  let pWrite = 0;
  for (let i = 0; i < state.projectiles.length; i++) {
    const p = state.projectiles[i];
    if (p.owner === 'enemy') {
      const dx = p.position.x - px;
      const dy = p.position.y - py;
      if (dx * dx + dy * dy <= rSq) {
        continue;
      }
    }
    state.projectiles[pWrite++] = p;
  }
  state.projectiles.length = pWrite;

  // Push, stun and damage enemies
  const empDmg = 3.5 * getDamageMultiplier(player);
  let eWrite = 0;
  for (let i = 0; i < state.enemies.length; i++) {
    const e = state.enemies[i];
    if (e.hp <= 0) continue;
    const dx = e.position.x - px;
    const dy = e.position.y - py;
    const distSq = dx * dx + dy * dy;
    if (distSq <= rSq) {
      const d = Math.sqrt(distSq) || 1;
      e.velocity.x += (dx / d) * 220;
      e.velocity.y += (dy / d) * 220;
      e.stunTimer = Math.max(e.stunTimer, 2.8);
      e.sniperChargeTimer = 0;
      e.hitFlashTimer = 0.25;
      e.hp -= empDmg;
      if (e.hp <= 0) {
        e.hp = 0;
        player.totalKills++;
        const pts =
          e.type === 'boss'
            ? 800
            : e.type === 'dreadnought'
              ? 220
              : e.type === 'gunship'
                ? 110
                : e.type === 'sniper'
                  ? 95
                  : e.type === 'interceptor'
                    ? 60
                    : 30;
        registerEnemyKillScore(state, pts, e.position.x, e.position.y);
        spawnDebrisFromEnemy(e, state.debris, () => `db-${state.nextEntityId++}`);
        maybeSpawnEnemyPowerup(state, e);
        effects.push({
          kind: 'enemy_explode',
          x: e.position.x,
          y: e.position.y,
          radius: e.radius,
          maxRadius: e.radius * 5.2 + 12,
          color: e.color,
          secondaryColor: 0xffd166,
          duration: e.type === 'boss' ? 1.1 : 0.5,
        });
        continue;
      }
    }
    state.enemies[eWrite++] = e;
  }
  state.enemies.length = eWrite;

  effects.push({
    kind: 'emp_nova',
    x: px,
    y: py,
    radius: 12,
    maxRadius: EMP_RADIUS,
    color: 0x00f5d4,
    secondaryColor: 0x56cfe1,
    duration: 0.62,
  });
  state.pendingShake = Math.max(state.pendingShake, 9);
  sound.playEmp();
  return true;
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
  state: GameState,
  controls: PlayerControlsState,
  bodies: CelestialBody[],
  stations: Station[],
  dt: number,
  physics: PhysicsConfig,
  effects: VisualEffectEvent[],
  sound: SoundEngine,
): void {
  const player = state.player;
  player.maxHull = getMaxHull(player);
  player.maxShield = getMaxShield(player);
  player.maxEnergy = getMaxEnergy(player);

  if (player.fireCooldown > 0) {
    player.fireCooldown = Math.max(0, player.fireCooldown - dt);
  }
  if (player.shieldFlashTimer > 0) {
    player.shieldFlashTimer = Math.max(0, player.shieldFlashTimer - dt);
  }
  if (player.damageCooldown > 0) {
    player.damageCooldown = Math.max(0, player.damageCooldown - dt);
  }
  if (player.shieldRegenDelayTimer > 0) {
    player.shieldRegenDelayTimer = Math.max(0, player.shieldRegenDelayTimer - dt);
  }
  if (player.warpCooldown > 0) {
    player.warpCooldown = Math.max(0, player.warpCooldown - dt);
  }
  if (player.empCooldown > 0) {
    player.empCooldown = Math.max(0, player.empCooldown - dt);
  }
  if (player.overdriveTimer > 0) {
    player.overdriveTimer = Math.max(0, player.overdriveTimer - dt);
  }
  if (player.wormholeCooldown > 0) {
    player.wormholeCooldown = Math.max(0, player.wormholeCooldown - dt);
  }

  if (player.gameOver) {
    player.thrustDir.x = 0;
    player.thrustDir.y = 0;
    player.localThrust.x = 0;
    player.localThrust.y = 0;
    player.isBoosting = false;
    player.isBraking = false;
    player.solarScoopActive = false;
    return;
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
      player.solarScoopActive = false;
      return;
    }
    player.dockedStationId = null;
  }

  // Regenerate shield when out of combat delay
  if (player.shieldRegenDelayTimer <= 0 && player.shield < player.maxShield) {
    player.shield = Math.min(player.maxShield, player.shield + getShieldRegenRate(player) * dt);
  }

  // Check solar scoop proximity near suns
  player.solarScoopActive = false;
  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    if (b.type !== 'sun') continue;
    const scoopR = b.radius * 7;
    const dx = player.position.x - b.position.x;
    const dy = player.position.y - b.position.y;
    if (dx * dx + dy * dy <= scoopR * scoopR) {
      player.solarScoopActive = true;
      break;
    }
  }

  player.prevPosition.x = player.position.x;
  player.prevPosition.y = player.position.y;

  // Orient ship toward cursor first so thrusters act relative to current heading.
  const aimDx = controls.aimWorldX - player.position.x;
  const aimDy = controls.aimWorldY - player.position.y;
  if (aimDx * aimDx + aimDy * aimDy > 1e-6) {
    player.angle = Math.atan2(aimDy, aimDx);
  }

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

  const canBoost = player.invincible || player.overdriveTimer > 0 || player.energy > 4;
  const actuallyBoosting = hasThrust && controls.boost && canBoost;

  if (actuallyBoosting && !player.invincible && player.overdriveTimer <= 0) {
    player.energy = Math.max(0, player.energy - 25 * dt);
  } else {
    const regenMul = player.overdriveTimer > 0 ? 2.5 : 1.0;
    const scoopBonus = player.solarScoopActive ? 42 : 0;
    player.energy = Math.min(
      player.maxEnergy,
      player.energy + (getEnergyRegenRate(player) * regenMul + scoopBonus) * dt,
    );
  }

  player.localThrust.x = nf;
  player.localThrust.y = nr;
  player.thrustDir.x = tx;
  player.thrustDir.y = ty;
  player.isBoosting = actuallyBoosting;
  player.isBraking = controls.brake;

  const thrustMag = hasThrust
    ? getShipThrust(player) * (actuallyBoosting ? BOOST_MULTIPLIER : 1.0)
    : 0;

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

  // Celestial body bounce + survival impact damage.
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

      const impactDmg =
        b.type === 'black_hole'
          ? 45
          : b.type === 'sun'
            ? 28
            : Math.min(22, Math.max(8, Math.abs(vn) * 0.08));
      applyDamageToPlayer(
        state,
        impactDmg,
        player.position.x - nx * player.radius,
        player.position.y - ny * player.radius,
        effects,
        sound,
      );
    }
  }
}
