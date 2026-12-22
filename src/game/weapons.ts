import type { SoundEngine } from '../audio/soundEngine';
import { createTrailBuffer, pushTrailPoint, type CelestialBody, type Vec2 } from '../simulation/body';
import { minSegmentDistanceSq, type VisualEffectEvent } from '../simulation/collisions';
import { computeGravitationalAccelerationInto, type PhysicsConfig } from '../simulation/physics';
import { awardEnemyKillRewards, damageAsteroid } from './anomalies';
import {
  getDamageMultiplier,
  getFireRateMultiplier,
  getMuzzleSpeedMultiplier,
  WEAPONS,
} from './catalog';
import { pushFloatingText } from './progression';
import { getPerkStacks } from './roguelite';
import { applyDamageToPlayer } from './ship';
import type { Enemy, GameState, Projectile } from './types';

const MAX_PROJECTILES = 240;
const HOMING_ACQUIRE_RANGE = 580;
const HOMING_RETAIN_RANGE = 720;
const HOMING_SPEED_BOOST = 1.15;
const HOMING_MAX_REL_SPEED_MUL = 1.75;
const HOMING_ACCEL_MUL = 1.15;
const HOMING_RESPONSE_TAU = 0.12;
const HOMING_MAX_GRAV_LEAD_TIME = 1.0;

const gravityScratch: Vec2 = { x: 0, y: 0 };
const targetGravityScratch: Vec2 = { x: 0, y: 0 };

function selectHomingTarget(p: Projectile, enemies: Enemy[]): Enemy | null {
  const acquireSq = HOMING_ACQUIRE_RANGE * HOMING_ACQUIRE_RANGE;
  const retainSq = HOMING_RETAIN_RANGE * HOMING_RETAIN_RANGE;

  let lockedEnemy: Enemy | null = null;
  let lockedDistSq = Infinity;
  let bestEnemy: Enemy | null = null;
  let bestDistSq = acquireSq;

  for (let eIdx = 0; eIdx < enemies.length; eIdx++) {
    const e = enemies[eIdx];
    if (e.hp <= 0 || p.hitEnemyIds.has(e.id)) continue;

    const dx = e.position.x - p.position.x;
    const dy = e.position.y - p.position.y;
    const dSq = dx * dx + dy * dy;

    if (p.homingTargetId && e.id === p.homingTargetId && dSq <= retainSq) {
      lockedEnemy = e;
      lockedDistSq = dSq;
    }

    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestEnemy = e;
    }
  }

  // Keep locked target unless another enemy is dramatically closer.
  let chosen: Enemy | null = bestEnemy;
  if (lockedEnemy && (!bestEnemy || bestDistSq >= lockedDistSq * 0.35)) {
    chosen = lockedEnemy;
  }

  p.homingTargetId = chosen ? chosen.id : null;
  return chosen;
}

/**
 * Guides a homing missile toward a direct / gravity-compensated intercept trajectory.
 * Works in the target's relative velocity frame (avoiding tail-chasing curves in orbit)
 * and accounts for the differential gravitational acceleration between missile and target.
 */
export function steerHomingProjectile(
  p: Projectile,
  target: Enemy,
  missileGravX: number,
  missileGravY: number,
  bodies: CelestialBody[],
  physics: PhysicsConfig,
  dt: number,
): void {
  const rx = target.position.x - p.position.x;
  const ry = target.position.y - p.position.y;
  const dist = Math.hypot(rx, ry);
  if (dist < 1e-4) return;

  const ux = rx / dist;
  const uy = ry / dist;

  const baseSpeed = p.homingSpeed && p.homingSpeed > 0 ? p.homingSpeed : 390;
  const cruiseRelSpeed = baseSpeed * HOMING_SPEED_BOOST;

  // Relative velocity of missile w.r.t. target; preserve high head-on closing speed.
  const rvx = p.velocity.x - target.velocity.x;
  const rvy = p.velocity.y - target.velocity.y;
  const closingSpeed = rvx * ux + rvy * uy;
  const desiredRelSpeed = Math.max(
    cruiseRelSpeed,
    Math.min(closingSpeed, cruiseRelSpeed * HOMING_MAX_REL_SPEED_MUL),
  );

  // Time-to-go along the direct intercept line, plus gravity-differential lead term.
  const tGo = Math.min(2.2, Math.max(0.04, dist / desiredRelSpeed));
  const tGrav = Math.min(tGo, HOMING_MAX_GRAV_LEAD_TIME);

  computeGravitationalAccelerationInto(
    target.position.x,
    target.position.y,
    bodies,
    physics,
    targetGravityScratch,
  );

  let gravLeadX = 0.5 * (targetGravityScratch.x - missileGravX) * tGrav;
  let gravLeadY = 0.5 * (targetGravityScratch.y - missileGravY) * tGrav;
  const gravLeadMag = Math.hypot(gravLeadX, gravLeadY);
  const maxGravLead = cruiseRelSpeed * 0.75;
  if (gravLeadMag > maxGravLead) {
    const scale = maxGravLead / gravLeadMag;
    gravLeadX *= scale;
    gravLeadY *= scale;
  }

  // Exact velocity that drives zero-effort miss to zero under gravity:
  // v_m* = v_t + (r / tGo) + 0.5 * (g_t - g_m) * tGrav
  const desiredVx = target.velocity.x + ux * desiredRelSpeed + gravLeadX;
  const desiredVy = target.velocity.y + uy * desiredRelSpeed + gravLeadY;

  const dvx = desiredVx - p.velocity.x;
  const dvy = desiredVy - p.velocity.y;
  const dvMag = Math.hypot(dvx, dvy);
  if (dvMag <= 1e-4) return;

  const maxAccel = p.homingTurnRate * Math.max(baseSpeed, 390) * HOMING_ACCEL_MUL;
  const stepDv = Math.min(dvMag, maxAccel * dt, (dvMag / HOMING_RESPONSE_TAU) * dt);
  const inv = stepDv / dvMag;
  p.velocity.x += dvx * inv;
  p.velocity.y += dvy * inv;
}

export function tryFirePlayerWeapon(
  state: GameState,
  isFiring: boolean,
  sound: SoundEngine,
): void {
  const player = state.player;
  if (
    !isFiring ||
    player.gameOver ||
    state.shopOpen ||
    player.dockedStationId ||
    player.fireCooldown > 0
  ) {
    return;
  }

  const spec = WEAPONS[player.equippedWeapon];
  const dmgMul = getDamageMultiplier(player);
  const speedMul = getMuzzleSpeedMultiplier(player);
  const overdriveMul = player.overdriveTimer > 0 ? 1.45 : 1.0;
  const solarStacks = getPerkStacks(player, 'solar_mastery');
  const solarRateMul = player.solarScoopActive && solarStacks > 0 ? 1 + solarStacks * 0.25 : 1.0;
  const rateMul = getFireRateMultiplier(player) * overdriveMul * solarRateMul;

  const multiStacks = getPerkStacks(player, 'multishot');
  const shotCount = spec.count + multiStacks;
  const shotSpread = multiStacks > 0 ? Math.max(spec.spread, 0.14) : spec.spread;
  const shotDmgMul = multiStacks > 0 ? Math.pow(0.88, multiStacks) : 1.0;
  const critChance = 0.2 * getPerkStacks(player, 'crit_lens');
  const ricochetStacks = getPerkStacks(player, 'ricochet');

  const forwardX = Math.cos(player.angle);
  const forwardY = Math.sin(player.angle);
  const perpX = -forwardY;
  const perpY = forwardX;
  const noseDist = player.radius + 5;

  for (let i = 0; i < shotCount; i++) {
    let angleOffset = 0;
    let latOffset = 0;

    if (shotCount === 2 && spec.lateralOffset > 0) {
      const side = i === 0 ? -1 : 1;
      latOffset = side * spec.lateralOffset;
      angleOffset = (Math.random() - 0.5) * shotSpread;
    } else if (shotCount > 1) {
      const t = i / (shotCount - 1) - 0.5;
      angleOffset = t * shotSpread + (Math.random() - 0.5) * 0.04;
    } else if (shotSpread > 0) {
      angleOffset = (Math.random() - 0.5) * shotSpread;
    }

    const shotAngle = player.angle + angleOffset;
    const speed = spec.muzzleSpeed * speedMul;
    const sx = player.position.x + forwardX * noseDist + perpX * latOffset;
    const sy = player.position.y + forwardY * noseDist + perpY * latOffset;
    const isCrit = critChance > 0 && Math.random() < critChance;

    const proj: Projectile = {
      id: `p-${state.nextEntityId++}`,
      owner: 'player',
      weaponId: spec.id,
      position: { x: sx, y: sy },
      prevPosition: { x: sx, y: sy },
      velocity: {
        x: player.velocity.x + Math.cos(shotAngle) * speed,
        y: player.velocity.y + Math.sin(shotAngle) * speed,
      },
      radius: spec.radius,
      damage: spec.damage * dmgMul * shotDmgMul * (isCrit ? 2.0 : 1.0),
      gravityScale: spec.gravityScale,
      age: 0,
      maxAge: spec.maxAge,
      color: isCrit ? 0xffd166 : spec.color,
      pierceLeft: spec.pierce,
      splashRadius: spec.splashRadius,
      homingTurnRate: spec.homingTurnRate ?? 0,
      homingSpeed: spec.homingTurnRate ? speed : 0,
      homingTargetId: null,
      vortexPullRadius: spec.vortexPullRadius ?? 0,
      bouncesLeft: ricochetStacks,
      isCrit,
      hitEnemyIds: new Set(),
      trail: createTrailBuffer(spec.id === 'singularity_cannon' ? 32 : 28),
    };
    pushTrailPoint(proj.trail, sx, sy);
    state.projectiles.push(proj);
  }

  if (state.projectiles.length > MAX_PROJECTILES) {
    state.projectiles.splice(0, state.projectiles.length - MAX_PROJECTILES);
  }

  player.fireCooldown = 1 / (spec.fireRate * rateMul);
  sound.playShoot(spec.id);
}

function triggerSplashDamage(
  state: GameState,
  x: number,
  y: number,
  splashRadius: number,
  damage: number,
  primaryEnemyId: string | null,
  color: number,
  effects: VisualEffectEvent[],
  sound: SoundEngine,
  isSingularity = false,
): void {
  effects.push({
    kind: isSingularity ? 'singularity' : 'enemy_explode',
    x,
    y,
    radius: isSingularity ? 12 : 8,
    maxRadius: splashRadius,
    color,
    secondaryColor: isSingularity ? 0x56cfe1 : 0xffe5b4,
    duration: isSingularity ? 0.62 : 0.42,
  });

  if (isSingularity) {
    state.pendingShake = Math.max(state.pendingShake, 8);
    const dist = Math.hypot(x - state.player.position.x, y - state.player.position.y);
    sound.playExplosion(1.6, dist);
  }

  const rSq = splashRadius * splashRadius;
  const enemyCount = state.enemies.length;
  for (let i = 0; i < enemyCount; i++) {
    const e = state.enemies[i];
    if (e.hp <= 0 || e.id === primaryEnemyId) continue;
    const dx = e.position.x - x;
    const dy = e.position.y - y;
    const distSq = dx * dx + dy * dy;
    if (distSq <= rSq) {
      const dist = Math.sqrt(distSq);
      const falloff = 1 - 0.55 * (dist / splashRadius);
      e.hp -= damage * falloff;
      e.hitFlashTimer = 0.14;
      e.alerted = true;
      if (e.hp <= 0) {
        e.hp = 0;
        awardEnemyKillRewards(state, e, effects, sound);
      }
    }
  }

  for (let i = 0; i < state.asteroids.length; i++) {
    const a = state.asteroids[i];
    if (a.hp <= 0) continue;
    const dx = a.position.x - x;
    const dy = a.position.y - y;
    if (dx * dx + dy * dy <= rSq) {
      damageAsteroid(state, a, damage * 0.85, effects, sound);
    }
  }
}

export function stepProjectiles(
  state: GameState,
  bodies: CelestialBody[],
  dt: number,
  physics: PhysicsConfig,
  effects: VisualEffectEvent[],
  sound: SoundEngine,
): void {
  const player = state.player;
  const projectiles = state.projectiles;
  const enemies = state.enemies;
  let writeIdx = 0;

  // Track active singularity projectiles so we can pull enemy bolts inside them
  const consumedEnemyProjIds = new Set<string>();

  for (let i = 0; i < projectiles.length; i++) {
    const p = projectiles[i];
    if (consumedEnemyProjIds.has(p.id)) continue;

    p.age += dt;
    if (p.age >= p.maxAge) {
      if (p.vortexPullRadius > 0 && p.owner === 'player') {
        triggerSplashDamage(
          state,
          p.position.x,
          p.position.y,
          p.splashRadius,
          p.damage * 1.15,
          null,
          p.color,
          effects,
          sound,
          true,
        );
      }
      continue;
    }

    p.prevPosition.x = p.position.x;
    p.prevPosition.y = p.position.y;

    // Evaluate local gravity once per projectile (shared by homing guidance & ballistic integration).
    computeGravitationalAccelerationInto(
      p.position.x,
      p.position.y,
      bodies,
      physics,
      gravityScratch,
    );
    const missileGravX = gravityScratch.x * p.gravityScale;
    const missileGravY = gravityScratch.y * p.gravityScale;

    // Direct / gravity-compensated intercept guidance for seeker missiles.
    if (p.homingTurnRate > 0 && p.owner === 'player') {
      const target = selectHomingTarget(p, enemies);
      if (target) {
        steerHomingProjectile(p, target, missileGravX, missileGravY, bodies, physics, dt);
      }
    }

    // Singularity vortex attraction field
    if (p.vortexPullRadius > 0 && p.owner === 'player') {
      const pullRSq = p.vortexPullRadius * p.vortexPullRadius;
      for (let eIdx = 0; eIdx < enemies.length; eIdx++) {
        const e = enemies[eIdx];
        if (e.hp <= 0) continue;
        const dx = p.position.x - e.position.x;
        const dy = p.position.y - e.position.y;
        const dSq = dx * dx + dy * dy;
        if (dSq < pullRSq && dSq > 16) {
          const d = Math.sqrt(dSq);
          const f = 380 * (1 - d / p.vortexPullRadius * 0.45);
          e.velocity.x += (dx / d) * f * dt;
          e.velocity.y += (dy / d) * f * dt;
        }
      }
      for (let dIdx = 0; dIdx < state.debris.length; dIdx++) {
        const db = state.debris[dIdx];
        const dx = p.position.x - db.position.x;
        const dy = p.position.y - db.position.y;
        const dSq = dx * dx + dy * dy;
        if (dSq < pullRSq && dSq > 16) {
          const d = Math.sqrt(dSq);
          db.velocity.x += (dx / d) * 420 * dt;
          db.velocity.y += (dy / d) * 420 * dt;
        }
      }
      for (let oIdx = 0; oIdx < projectiles.length; oIdx++) {
        const ep = projectiles[oIdx];
        if (ep.owner !== 'enemy' || consumedEnemyProjIds.has(ep.id)) continue;
        const dx = p.position.x - ep.position.x;
        const dy = p.position.y - ep.position.y;
        const dSq = dx * dx + dy * dy;
        if (dSq <= 22 * 22) {
          consumedEnemyProjIds.add(ep.id);
        } else if (dSq < pullRSq && dSq > 16) {
          const d = Math.sqrt(dSq);
          ep.velocity.x += (dx / d) * 480 * dt;
          ep.velocity.y += (dy / d) * 480 * dt;
        }
      }
    }

    // Gravity-following ballistic integration.
    p.velocity.x += missileGravX * dt;
    p.velocity.y += missileGravY * dt;
    p.position.x += p.velocity.x * dt;
    p.position.y += p.velocity.y * dt;

    pushTrailPoint(p.trail, p.position.x, p.position.y);

    // 1. Check swept collision against celestial bodies.
    let hitBody = false;
    for (let bIdx = 0; bIdx < bodies.length; bIdx++) {
      const b = bodies[bIdx];
      const radSum = p.radius + b.radius;
      const distSq = minSegmentDistanceSq(
        p.prevPosition,
        p.position,
        b.prevPosition,
        b.position,
      );
      if (distSq <= radSum * radSum) {
        if (p.owner === 'player' && p.bouncesLeft > 0 && b.type !== 'sun' && b.type !== 'black_hole') {
          const dx = p.position.x - b.position.x;
          const dy = p.position.y - b.position.y;
          const dist = Math.hypot(dx, dy) || 1;
          const nx = dx / dist;
          const ny = dy / dist;
          const vn = p.velocity.x * nx + p.velocity.y * ny;
          if (vn < 0) {
            p.velocity.x -= 2 * vn * nx;
            p.velocity.y -= 2 * vn * ny;
          }
          const outDist = b.radius + p.radius + 2;
          p.position.x = b.position.x + nx * outDist;
          p.position.y = b.position.y + ny * outDist;
          p.bouncesLeft--;
          p.damage *= 1.25;
          effects.push({
            kind: 'bullet_impact',
            x: p.position.x,
            y: p.position.y,
            radius: p.radius,
            maxRadius: p.radius * 3.5 + 4,
            color: 0x56cfe1,
            secondaryColor: 0xffffff,
            duration: 0.16,
          });
          hitBody = false;
          break;
        }
        hitBody = true;
        if (p.splashRadius > 0 && p.owner === 'player') {
          triggerSplashDamage(
            state,
            p.position.x,
            p.position.y,
            p.splashRadius,
            p.damage,
            null,
            p.color,
            effects,
            sound,
            p.vortexPullRadius > 0,
          );
        } else {
          effects.push({
            kind: 'bullet_impact',
            x: p.position.x,
            y: p.position.y,
            radius: p.radius,
            maxRadius: p.radius * 4.5 + 5,
            color: p.color,
            secondaryColor: 0xffffff,
            duration: 0.22,
          });
        }
        break;
      }
    }
    if (hitBody) continue;

    // 2. Player projectile vs enemies & asteroids.
    if (p.owner === 'player') {
      let consumed = false;
      const cryoStacks = getPerkStacks(player, 'cryo_rounds');
      const enemyCount = enemies.length;
      for (let eIdx = 0; eIdx < enemyCount; eIdx++) {
        const e = enemies[eIdx];
        if (e.hp <= 0 || p.hitEnemyIds.has(e.id)) continue;

        const radSum = p.radius + e.radius + 2.0;
        const distSq = minSegmentDistanceSq(
          p.prevPosition,
          p.position,
          e.prevPosition,
          e.position,
        );
        if (distSq <= radSum * radSum) {
          p.hitEnemyIds.add(e.id);
          e.hp -= p.damage;
          e.hitFlashTimer = 0.14;
          e.alerted = true;
          if (cryoStacks > 0) {
            e.slowTimer = Math.max(e.slowTimer, 2.0 + cryoStacks * 0.6);
          }
          if (p.isCrit) {
            pushFloatingText(state, p.position.x, p.position.y - 8, 'CRIT !', '#ffd166', 0.75);
          }

          if (p.splashRadius > 0 && p.vortexPullRadius <= 0) {
            triggerSplashDamage(
              state,
              p.position.x,
              p.position.y,
              p.splashRadius,
              p.damage,
              e.id,
              p.color,
              effects,
              sound,
            );
          } else {
            effects.push({
              kind: 'hit',
              x: p.position.x,
              y: p.position.y,
              radius: p.radius,
              maxRadius: e.radius * 1.9 + 6,
              color: p.color,
              secondaryColor: 0xffffff,
              duration: 0.2,
            });
            sound.playHit();
          }

          if (e.hp <= 0) {
            e.hp = 0;
            awardEnemyKillRewards(state, e, effects, sound);
          }

          p.pierceLeft--;
          if (p.pierceLeft <= 0) {
            consumed = true;
            break;
          }
        }
      }
      if (consumed) continue;

      // Minable asteroid hits
      for (let aIdx = 0; aIdx < state.asteroids.length; aIdx++) {
        const a = state.asteroids[aIdx];
        if (a.hp <= 0 || p.hitEnemyIds.has(a.id)) continue;
        const radSum = p.radius + a.radius + 1.5;
        const distSq = minSegmentDistanceSq(
          p.prevPosition,
          p.position,
          a.prevPosition,
          a.position,
        );
        if (distSq <= radSum * radSum) {
          p.hitEnemyIds.add(a.id);
          damageAsteroid(state, a, p.damage, effects, sound);
          if (p.splashRadius > 0 && p.vortexPullRadius <= 0) {
            triggerSplashDamage(
              state,
              p.position.x,
              p.position.y,
              p.splashRadius,
              p.damage,
              null,
              p.color,
              effects,
              sound,
            );
          }
          p.pierceLeft--;
          if (p.pierceLeft <= 0) {
            consumed = true;
            break;
          }
        }
      }
      if (consumed) continue;
    } else if (!player.dockedStationId && !player.gameOver) {
      // 3. Enemy projectile vs player.
      const radSum = p.radius + player.radius + 2.0;
      const distSq = minSegmentDistanceSq(
        p.prevPosition,
        p.position,
        player.prevPosition,
        player.position,
      );
      if (distSq <= radSum * radSum) {
        applyDamageToPlayer(state, p.damage, p.position.x, p.position.y, effects, sound);
        continue;
      }
    }

    projectiles[writeIdx++] = p;
  }

  projectiles.length = writeIdx;

  // Compact projectiles eaten by singularities after main pass
  if (consumedEnemyProjIds.size > 0) {
    let w2 = 0;
    for (let i = 0; i < projectiles.length; i++) {
      if (!consumedEnemyProjIds.has(projectiles[i].id)) {
        projectiles[w2++] = projectiles[i];
      }
    }
    projectiles.length = w2;
  }

  // Compact destroyed enemies after projectile hits.
  let eWrite = 0;
  for (let i = 0; i < enemies.length; i++) {
    if (enemies[i].hp > 0) {
      enemies[eWrite++] = enemies[i];
    }
  }
  enemies.length = eWrite;
}
