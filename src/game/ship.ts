import type { Rng, StepContext } from '../core/context';
import { createTrailBuffer, type CelestialBody, type Vec2 } from '../simulation/body';
import { computeGravitationalAccelerationInto, type PhysicsConfig } from '../simulation/physics';
import { triggerEmpPulse } from './abilities';
import {
  getDamageMultiplier,
  getEmpStats,
  getEnergyRegenRate,
  getMaxEnergy,
  getMaxHull,
  getMaxShield,
  getShieldRegenRate,
  getShipBrakeAccel,
  getShipThrust,
  getWarpStats,
} from './catalog';
import { pushFloatingText } from './feedback';
import { createDefaultShipRunBonuses } from './metaProfile';
import { getPerkStacks } from './perks';
import { PERK_BALANCE } from './rogueliteConfig';
import type {
  GameState,
  PlayerControlsState,
  PlayerShip,
  ShipClassId,
  ShipRunBonuses,
  ShipSkinId,
  Station,
} from './types';

const SHIP_RADIUS = 5.0;
const MAX_REL_BH_SPEED = 3_500;
const BOOST_MULTIPLIER = 1.75;

/**
 * Fraction of the local solar escape speed imparted radially on impact so the
 * ship clears the surface long enough to maneuver away with active thrust,
 * while still falling back if the player does nothing.
 */
export const SOLAR_BOUNCE_ESCAPE_RATIO = 0.92;
export const SOLAR_BOUNCE_MIN_RADIAL_RATIO = 0.2;
export const SOLAR_IMPACT_MIN_DAMAGE = 12;
export const SOLAR_IMPACT_MAX_DAMAGE = 36;
export const SOLAR_IMPACT_DAMAGE_PER_SPEED = 0.035;

const gravityScratch: Vec2 = { x: 0, y: 0 };

export function createPlayerShip(
  starterPlanet: CelestialBody | null,
  starterStation: Station | null,
  bodies: CelestialBody[],
  physics: PhysicsConfig,
  preferInvincible = false,
  bonuses?: ShipRunBonuses,
  shipClass: ShipClassId = 'vanguard',
  shipSkin: ShipSkinId = 'classic',
): PlayerShip {
  const runBonuses = bonuses ?? createDefaultShipRunBonuses(shipClass);
  let x = 11_000;
  let y = 0;
  let vx = 0;
  let vy = 0;

  if (starterStation && !starterPlanet) {
    const bh = bodies.find((b) => b.type === 'black_hole');
    const bhX = bh ? bh.position.x : 0;
    const bhY = bh ? bh.position.y : 0;

    const r = Math.hypot(starterStation.position.x - bhX, starterStation.position.y - bhY) || 27_200;
    const stAngle = Math.atan2(starterStation.position.y - bhY, starterStation.position.x - bhX);
    const shipAngle = stAngle - 90 / r;

    x = bhX + Math.cos(shipAngle) * r;
    y = bhY + Math.sin(shipAngle) * r;

    // Match the frontier starter station's orbital velocity so the player spawns at rest
    // relative to the station and stays bound to the same outer-sun orbit.
    vx = starterStation.velocity.x;
    vy = starterStation.velocity.y;
  } else if (starterStation && starterPlanet) {
    const dx = starterStation.position.x - starterPlanet.position.x;
    const dy = starterStation.position.y - starterPlanet.position.y;
    const len = Math.hypot(dx, dy) || 1;
    const dirX = dx / len;
    const dirY = dy / len;
    const distFromStation = 48;

    x = starterStation.position.x + dirX * distFromStation;
    y = starterStation.position.y + dirY * distFromStation;
    vx = starterStation.velocity.x;
    vy = starterStation.velocity.y;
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

  const perks: PlayerShip['perks'] = {};
  const upgrades: PlayerShip['upgrades'] = {
    thrusters: 0,
    stabilizer: 0,
    overclock: 0,
    caliber: 0,
    magnet: 0,
    shields: 0,
    reactor: 0,
    drones: 0,
    warp_drive: runBonuses.startingWarpLevel,
    emp_nova: runBonuses.startingEmpLevel,
    trajectory_computer: 0,
  };
  const statBasis = { bonuses: runBonuses, upgrades, perks };
  const maxHull = getMaxHull(statBasis);
  const maxShield = getMaxShield(statBasis);
  const maxEnergy = getMaxEnergy(statBasis);
  const warpMaxCooldown = getWarpStats(statBasis).cooldown;
  const empMaxCooldown = getEmpStats(statBasis).cooldown;

  const ship: PlayerShip = {
    position: { x, y },
    prevPosition: { x, y },
    velocity: { x: vx, y: vy },
    angle: starterStation
      ? Math.atan2(starterStation.position.y - y, starterStation.position.x - x)
      : 0,
    radius: SHIP_RADIUS,
    invincible: preferInvincible,
    usedInvincible: preferInvincible,
    runEndReason: 'none',
    shipClass,
    shipSkin,
    bonuses: runBonuses,
    gameOver: false,
    survivalTimeSec: 0,
    eliteKills: 0,
    bossKills: 0,
    xp: 0,
    xpToNextLevel: 80,
    level: 1,
    pendingPerkChoices: [],
    pendingPerkDrafts: 0,
    perks,
    reactiveEmpCooldown: 0,
    hull: maxHull,
    maxHull,
    shield: maxShield,
    maxShield,
    shieldRegenDelayTimer: 0,
    energy: maxEnergy,
    maxEnergy,
    damageCooldown: 0,
    warpCooldown: 0,
    warpMaxCooldown,
    empCooldown: 0,
    empMaxCooldown,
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
    debris: runBonuses.startingDebris,
    totalDebrisCollected: 0,
    totalKills: 0,
    ownedWeapons: [runBonuses.startingWeapon],
    equippedWeapon: runBonuses.startingWeapon,
    upgrades,
    fireCooldown: 0,
    shieldFlashTimer: 0,
    thrustDir: { x: 0, y: 0 },
    localThrust: { x: 0, y: 0 },
    isBoosting: false,
    isBraking: false,
    dockedStationId: null,
    dockedState: null,
    trail: createTrailBuffer(110),
  };

  return ship;
}

export interface PlayerDamageSplit {
  effectiveDamage: number;
  shieldLoss: number;
  hullLoss: number;
  shieldBroke: boolean;
}

export function computePlayerDamageSplit(
  amount: number,
  currentShield: number,
  armorStacks: number,
  shieldGating = false,
): PlayerDamageSplit {
  const safeAmount = Math.max(0, amount);
  const safeShield = Math.max(0, currentShield);
  const effectiveDamage =
    armorStacks > 0
      ? safeAmount * Math.pow(1 - PERK_BALANCE.armorPlatingDamageReductionPerStack, armorStacks)
      : safeAmount;
  const shieldLoss = Math.min(safeShield, effectiveDamage);
  const shieldBroke = safeShield > 0 && safeShield - shieldLoss <= 0;
  const hullLoss =
    shieldGating && safeShield > 0 ? 0 : Math.max(0, effectiveDamage - shieldLoss);
  return { effectiveDamage, shieldLoss, hullLoss, shieldBroke };
}

export function applyDamageToPlayer(
  state: GameState,
  rawDamage: number,
  hitX: number,
  hitY: number,
  ctx: Pick<StepContext, 'effects' | 'audio'> & { rng?: Rng },
  options?: { shieldGating?: boolean },
): void {
  const player = state.player;
  if (player.gameOver || player.dockedStationId) return;

  if (player.invincible) {
    if (player.shieldFlashTimer <= 0.05) {
      ctx.effects.push({
        kind: 'shield_hit',
        x: hitX,
        y: hitY,
        radius: player.radius * 1.2,
        maxRadius: player.radius * 4.2,
        color: 0x64dfdf,
        secondaryColor: 0xffffff,
        duration: 0.28,
      });
      ctx.audio.playShieldHit();
    }
    player.shieldFlashTimer = 0.22;
    return;
  }

  if (player.damageCooldown > 0) return;

  player.damageCooldown = 0.22;
  player.shieldRegenDelayTimer = 2.8;
  player.shieldFlashTimer = 0.25;

  const armorStacks = getPerkStacks(player, 'armor_plating');
  const { shieldLoss, hullLoss, shieldBroke } = computePlayerDamageSplit(
    rawDamage,
    player.shield,
    armorStacks,
    options?.shieldGating ?? false,
  );
  player.shield -= shieldLoss;

  if (
    shieldBroke &&
    getPerkStacks(player, 'reactive_emp') > 0 &&
    player.reactiveEmpCooldown <= 0
  ) {
    player.reactiveEmpCooldown = PERK_BALANCE.reactiveEmpCooldown;
    triggerEmpPulse(
      state,
      {
        originX: player.position.x,
        originY: player.position.y,
        radius: PERK_BALANCE.reactiveEmpRadius,
        damage: PERK_BALANCE.reactiveEmpBaseDamage * getDamageMultiplier(player),
        stunDuration: PERK_BALANCE.reactiveEmpStunDuration,
        pushSpeed: 220,
        destroyProjectiles: true,
        compact: false,
      },
      ctx,
    );
    ctx.audio.playEmp();
    pushFloatingText(state, player.position.x, player.position.y - 18, '◉ IEM RÉACTIF !', '#00f5d4', 1.3);
  }

  if (hullLoss > 0) {
    player.hull = Math.max(0, player.hull - hullLoss);
    state.pendingShake = Math.max(state.pendingShake, 7);
    ctx.effects.push({
      kind: 'hit',
      x: hitX,
      y: hitY,
      radius: player.radius * 1.2,
      maxRadius: player.radius * 4.8,
      color: 0xff595e,
      secondaryColor: 0xffd166,
      duration: 0.3,
    });
    ctx.audio.playHullHit();
  } else {
    ctx.effects.push({
      kind: 'shield_hit',
      x: hitX,
      y: hitY,
      radius: player.radius * 1.2,
      maxRadius: player.radius * 4.2,
      color: 0x64dfdf,
      secondaryColor: 0xffffff,
      duration: 0.28,
    });
    ctx.audio.playShieldHit();
  }

  if (player.hull <= 0 && hullLoss > 0) {
    player.hull = 0;
    player.runEndReason = 'destroyed';
    player.gameOver = true;
    state.pendingShake = Math.max(state.pendingShake, 18);
    ctx.effects.push({
      kind: 'enemy_explode',
      x: player.position.x,
      y: player.position.y,
      radius: player.radius * 1.5,
      maxRadius: 110,
      color: 0xff595e,
      secondaryColor: 0xffd166,
      duration: 1.2,
    });
    ctx.audio.playGameOver();
  }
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
  physDt: number,
  ctx: StepContext,
): void {
  const physics = ctx.physics;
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
  if (player.reactiveEmpCooldown > 0) {
    player.reactiveEmpCooldown = Math.max(0, player.reactiveEmpCooldown - dt);
  }
  if (!player.invincible && !player.usedInvincible && !player.gameOver && !player.dockedStationId) {
    player.survivalTimeSec += dt;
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

  // While docked, preserve the ship's exact kinematic state relative to its station.
  if (player.dockedStationId) {
    const docked = stations.find((s) => s.id === player.dockedStationId);
    if (docked) {
      const ds = player.dockedState;
      if (ds) {
        const dsx = docked.position.x - ds.stationX;
        const dsy = docked.position.y - ds.stationY;
        const dvx = docked.velocity.x - ds.stationVx;
        const dvy = docked.velocity.y - ds.stationVy;
        player.prevPosition.x = player.position.x;
        player.prevPosition.y = player.position.y;
        player.position.x = ds.position.x + dsx;
        player.position.y = ds.position.y + dsy;
        player.velocity.x = ds.velocity.x + dvx;
        player.velocity.y = ds.velocity.y + dvy;
        player.angle = ds.angle;
      } else {
        player.prevPosition.x = player.position.x;
        player.prevPosition.y = player.position.y;
        player.position.x = docked.position.x;
        player.position.y = docked.position.y;
        player.velocity.x = docked.velocity.x;
        player.velocity.y = docked.velocity.y;
      }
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
    player.dockedState = null;
    state.shopOpen = false;
  }

  // Regenerate shield when out of combat delay
  if (player.shieldRegenDelayTimer <= 0 && player.shield < player.maxShield) {
    player.shield = Math.min(player.maxShield, player.shield + getShieldRegenRate(player) * dt);
  }

  // Check solar scoop proximity near suns
  const stormMul = state.solarStormTimer > 0 ? 2 : 1;
  player.solarScoopActive = false;
  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    if (b.type !== 'sun') continue;
    const scoopR = b.radius * 7 * stormMul;
    const dx = player.position.x - b.position.x;
    const dy = player.position.y - b.position.y;
    if (dx * dx + dy * dy <= scoopR * scoopR) {
      player.solarScoopActive = true;
      break;
    }
  }

  const solarMasteryStacks = getPerkStacks(player, 'solar_mastery');
  if (player.solarScoopActive && solarMasteryStacks > 0) {
    player.shield = Math.min(
      player.maxShield,
      player.shield + PERK_BALANCE.solarMasteryShieldRegenPerStack * solarMasteryStacks * dt,
    );
  }

  player.prevPosition.x = player.position.x;
  player.prevPosition.y = player.position.y;

  // Orient ship toward direct aim angle (e.g. touch aim stick) or cursor world position.
  if (typeof controls.aimAngle === 'number' && Number.isFinite(controls.aimAngle)) {
    player.angle = controls.aimAngle;
  } else {
    const aimDx = controls.aimWorldX - player.position.x;
    const aimDy = controls.aimWorldY - player.position.y;
    if (aimDx * aimDx + aimDy * aimDy > 1e-6) {
      player.angle = Math.atan2(aimDy, aimDx);
    }
  }

  const fwdX = Math.cos(player.angle);
  const fwdY = Math.sin(player.angle);
  const rightX = -fwdY;
  const rightY = fwdX;

  const rawMoveWorldX = controls.moveWorldX;
  const rawMoveWorldY = controls.moveWorldY;
  const mwX =
    typeof rawMoveWorldX === 'number' && Number.isFinite(rawMoveWorldX) ? rawMoveWorldX : 0;
  const mwY =
    typeof rawMoveWorldY === 'number' && Number.isFinite(rawMoveWorldY) ? rawMoveWorldY : 0;
  const mwMag = Math.hypot(mwX, mwY);

  let nf = 0;
  let nr = 0;
  let tx = 0;
  let ty = 0;
  let hasThrust = false;

  if (mwMag > 0) {
    const scale = mwMag > 1 ? 1 / mwMag : 1;
    tx = mwX * scale;
    ty = mwY * scale;
    nf = tx * fwdX + ty * fwdY;
    nr = tx * rightX + ty * rightY;
    hasThrust = true;
  } else {
    const localFwd = (controls.up ? 1 : 0) - (controls.down ? 1 : 0);
    const localRight = (controls.right ? 1 : 0) - (controls.left ? 1 : 0);

    nf = localFwd;
    nr = localRight;
    hasThrust = nf !== 0 || nr !== 0;
    if (hasThrust) {
      const len = Math.hypot(nf, nr);
      nf /= len;
      nr /= len;
    }

    tx = fwdX * nf + rightX * nr;
    ty = fwdY * nf + rightY * nr;
  }

  const canBoost = player.invincible || player.overdriveTimer > 0 || player.energy > 4;
  const actuallyBoosting = hasThrust && controls.boost && canBoost;

  if (actuallyBoosting && !player.invincible && player.overdriveTimer <= 0) {
    player.energy = Math.max(0, player.energy - 25 * dt);
  } else {
    const regenMul = player.overdriveTimer > 0 ? 2.5 : 1.0;
    const scoopBonus = player.solarScoopActive ? 42 * stormMul : 0;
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
  const halfDtSq = 0.5 * physDt * physDt;
  const halfDt = 0.5 * physDt;
  player.position.x += player.velocity.x * physDt + ax0 * halfDtSq;
  player.position.y += player.velocity.y * physDt + ay0 * halfDtSq;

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
    const maxDeltaV = getShipBrakeAccel(player) * physDt;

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
      const isSun = b.type === 'sun';
      const restitution = 0.65;
      if (isSun) {
        const escapeSpeed = Math.sqrt((2 * physics.G * b.mass) / Math.max(minDist, 1));
        const maxTotalSpeed = escapeSpeed * SOLAR_BOUNCE_ESCAPE_RATIO;
        const vtX = relVx - vn * nx;
        const vtY = relVy - vn * ny;
        const vtSq = vtX * vtX + vtY * vtY;
        // Budget radial boost from remaining sub-escape speed so tangential grazes
        // don't combine existing orbital speed with a full radial kick and eject the ship.
        const radialBudget = Math.sqrt(Math.max(0, maxTotalSpeed * maxTotalSpeed - vtSq));
        const minOutSpeed = Math.max(escapeSpeed * SOLAR_BOUNCE_MIN_RADIAL_RATIO, radialBudget);
        const targetVn =
          vn < 0 ? Math.max(minOutSpeed, -vn * restitution) : Math.max(vn, minOutSpeed);
        if (targetVn > vn) {
          player.velocity.x += (targetVn - vn) * nx;
          player.velocity.y += (targetVn - vn) * ny;
        }
      } else if (vn < 0) {
        player.velocity.x -= (1 + restitution) * vn * nx;
        player.velocity.y -= (1 + restitution) * vn * ny;
      }

      const impactDmg =
        b.type === 'black_hole'
          ? 45
          : isSun
            ? Math.min(
                SOLAR_IMPACT_MAX_DAMAGE,
                Math.max(SOLAR_IMPACT_MIN_DAMAGE, Math.abs(vn) * SOLAR_IMPACT_DAMAGE_PER_SPEED),
              )
            : Math.min(22, Math.max(8, Math.abs(vn) * 0.08));
      applyDamageToPlayer(
        state,
        impactDmg,
        player.position.x - nx * player.radius,
        player.position.y - ny * player.radius,
        ctx,
        isSun ? { shieldGating: true } : undefined,
      );
    }
  }
}
