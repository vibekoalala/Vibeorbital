import type { StepContext } from '../core/context';
import { clamp } from '../core/math';
import { createTrailBuffer, type CelestialBody, type Vec2 } from '../simulation/body';
import {
  circularSpeed,
  computeGravitationalAccelerationInto,
} from '../simulation/physics';
import { spawnDebrisFromEnemy } from './debris';
import {
  ELITE_AFFIXES,
  ENEMY_BALANCE,
  ENEMY_ORDER,
  ENEMY_SPECS,
  SNIPER_CHARGE_DURATION,
  type EnemyClassSpec,
} from './enemyConfig';
import {
  computeEnemySensorResolveRate,
  configureSpawnedEnemy,
  createEnemy,
  updateEnemySensorClarity,
} from './enemyFactory';
import {
  computeBodyAvoidanceAccel,
  computeBoidSeparation,
  computeLosDetourDirection,
  computeProjectileDodge,
  hasClearLineOfFire,
} from './enemyNavigation';
import { pushAlert } from './feedback';
import { enforceProjectileCap } from './projectileUtils';
import { applyDamageToPlayer } from './ship';
import type { Enemy, GameState, Projectile } from './types';

export {
  computeEnemySensorResolveRate,
  configureSpawnedEnemy,
  createEnemy,
  ELITE_AFFIXES,
  ENEMY_BALANCE,
  ENEMY_ORDER,
  ENEMY_SPECS,
  SNIPER_CHARGE_DURATION,
  updateEnemySensorClarity,
  type EnemyClassSpec,
};

const MAX_TOTAL_ENEMIES = ENEMY_BALANCE.limits.maxTotalEnemies;
const PURSUER_DESPAWN_DIST = ENEMY_BALANCE.limits.pursuerDespawnDist;

const gravityScratch: Vec2 = { x: 0, y: 0 };

function createEnemyProjectile(
  id: string,
  enemy: Enemy,
  spec: EnemyClassSpec,
  angle: number,
  spawnOffset: number,
  gravityScale: number,
  maxAge: number,
  trailLength: number,
): Projectile {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const sx = enemy.position.x + cos * (enemy.radius + spawnOffset);
  const sy = enemy.position.y + sin * (enemy.radius + spawnOffset);
  return {
    id,
    owner: 'enemy',
    position: { x: sx, y: sy },
    prevPosition: { x: sx, y: sy },
    velocity: {
      x: enemy.velocity.x + cos * spec.boltSpeed,
      y: enemy.velocity.y + sin * spec.boltSpeed,
    },
    radius: spec.boltRadius,
    damage: spec.boltDamage,
    gravityScale,
    age: 0,
    maxAge,
    color: spec.boltColor,
    pierceLeft: 1,
    splashRadius: 0,
    homingTurnRate: 0,
    vortexPullRadius: 0,
    bouncesLeft: 0,
    hitEnemyIds: new Set(),
    trail: createTrailBuffer(trailLength),
  };
}

export function stepEnemies(
  state: GameState,
  bodies: CelestialBody[],
  dt: number,
  physDt: number,
  ctx: StepContext,
): void {
  const { physics, effects, audio: sound, rng } = ctx;
  const player = state.player;
  const bodyById = new Map<string, CelestialBody>();
  for (let i = 0; i < bodies.length; i++) {
    bodyById.set(bodies[i].id, bodies[i]);
  }

  const enemies = state.enemies;
  const initialCount = enemies.length;
  let anyPursuerDisengaged = false;

  for (let i = 0; i < initialCount; i++) {
    const e = enemies[i];
    if (e.hp <= 0) continue;

    if (e.hitFlashTimer > 0) e.hitFlashTimer = Math.max(0, e.hitFlashTimer - dt);
    if (e.slowTimer > 0) e.slowTimer = Math.max(0, e.slowTimer - dt);
    const cdStep =
      e.eliteAffix === 'berserk' ? dt * ENEMY_BALANCE.elites.berserkCooldownRateMul : dt;
    if (e.fireCooldown > 0) e.fireCooldown = Math.max(0, e.fireCooldown - cdStep);
    if (e.eliteAffix === 'shielded' && e.hp < e.maxHp) {
      e.hp = Math.min(e.maxHp, e.hp + ENEMY_BALANCE.elites.shieldedHpRegenRate * dt);
    }

    const speedMul =
      (e.slowTimer > 0 ? ENEMY_BALANCE.scaling.cryoSlowSpeedMul : 1.0) *
      (e.eliteAffix === 'berserk' ? ENEMY_BALANCE.elites.berserkSpeedMul : 1.0);
    const effThrust = e.thrust * speedMul;
    const effMaxRelSpeed = e.maxRelSpeed * speedMul;

    const toPx = player.position.x - e.position.x;
    const toPy = player.position.y - e.position.y;
    const distToPlayer = Math.hypot(toPx, toPy);

    updateEnemySensorClarity(e, distToPlayer, dt);

    // Despawn very distant pursuers.
    if (e.role === 'pursuer' && !e.isContractTarget && distToPlayer > PURSUER_DESPAWN_DIST) {
      e.hp = 0;
      continue;
    }

    e.prevPosition.x = e.position.x;
    e.prevPosition.y = e.position.y;

    // EMP Stunned enemies drift under gravity only
    if (e.stunTimer > 0) {
      e.stunTimer = Math.max(0, e.stunTimer - dt);
      e.sniperChargeTimer = 0;
      computeGravitationalAccelerationInto(
        e.position.x,
        e.position.y,
        bodies,
        physics,
        gravityScratch,
      );
      e.velocity.x += gravityScratch.x * physDt;
      e.velocity.y += gravityScratch.y * physDt;
      e.position.x += e.velocity.x * physDt;
      e.position.y += e.velocity.y * physDt;
      continue;
    }

    // Anchor, guardian aggro & patrol fleeing logic.
    const openingSpeed =
      ((player.velocity.x - e.velocity.x) * toPx + (player.velocity.y - e.velocity.y) * toPy) /
      Math.max(distToPlayer, 1);
    const anchor = e.anchorBodyId ? bodyById.get(e.anchorBodyId) : undefined;
    const aggroCfg = ENEMY_BALANCE.aggro;
    if (e.role === 'guardian') {
      if (!anchor) {
        e.role = 'pursuer';
        e.alerted = distToPlayer < aggroCfg.orphanGuardianAlertRadius;
      } else {
        const distToAnchor = Math.hypot(
          e.position.x - anchor.position.x,
          e.position.y - anchor.position.y,
        );
        if (!player.dockedStationId && distToPlayer <= e.alertRadius) {
          if (!e.alerted && e.type === 'boss') {
            pushAlert(state, `⚠ BOSS ENGAGÉ : ${e.name ?? 'Léviathan Pirate'} !`, 'danger', 4.8);
          }
          e.alerted = true;
          e.fleeTimer = 0;
        } else if (
          e.alerted &&
          distToAnchor > aggroCfg.guardianMaxAnchorDist &&
          distToPlayer > aggroCfg.guardianDisengagePlayerDist
        ) {
          e.alerted = false;
          e.fleeTimer = 0;
        } else if (
          e.alerted &&
          distToPlayer > aggroCfg.guardianFleePlayerDist &&
          openingSpeed > aggroCfg.fleeOpeningSpeedThreshold
        ) {
          e.fleeTimer = (e.fleeTimer ?? 0) + dt;
          if (e.fleeTimer >= aggroCfg.guardianFleeDuration) {
            e.alerted = false;
            e.fleeTimer = 0;
          }
        } else if (e.alerted) {
          e.fleeTimer = Math.max(0, (e.fleeTimer ?? 0) - dt * aggroCfg.fleeTimerDecayRate);
        }
      }
    } else if (e.role === 'pursuer' && !e.isContractTarget) {
      if (e.alerted) {
        if (
          (distToPlayer > aggroCfg.pursuerFleePlayerDist &&
            openingSpeed > aggroCfg.fleeOpeningSpeedThreshold) ||
          distToPlayer > aggroCfg.pursuerForceDisengageDist
        ) {
          e.fleeTimer = (e.fleeTimer ?? 0) + dt;
          if (e.fleeTimer >= aggroCfg.pursuerFleeDuration) {
            e.alerted = false;
            e.fleeTimer = 0;
            anyPursuerDisengaged = true;
          }
        } else {
          e.fleeTimer = Math.max(0, (e.fleeTimer ?? 0) - dt * aggroCfg.fleeTimerDecayRate);
        }
      } else {
        if (!player.dockedStationId && distToPlayer < aggroCfg.pursuerReengageDist) {
          e.alerted = true;
          e.fleeTimer = 0;
        } else if (distToPlayer > ENEMY_BALANCE.limits.disengagedPursuerDespawnDist) {
          e.hp = 0;
          continue;
        }
      }
    }

    const isIdleGuardian = e.role === 'guardian' && anchor !== undefined && !e.alerted;
    const spec = ENEMY_SPECS[e.type];
    let targetX = e.position.x;
    let targetY = e.position.y;
    let targetVx = e.velocity.x;
    let targetVy = e.velocity.y;
    let desiredStandOff = 0;

    if (isIdleGuardian && anchor) {
      const safeR = Math.max(e.orbitRadius, anchor.radius + e.radius + 26);
      const circV = circularSpeed(safeR, anchor.mass, physics);
      const omega = (circV / Math.max(safeR, 1)) * e.orbitSpin;
      e.orbitAngle += omega * physDt;
      targetX = anchor.position.x + Math.cos(e.orbitAngle) * safeR;
      targetY = anchor.position.y + Math.sin(e.orbitAngle) * safeR;
      targetVx = anchor.velocity.x - Math.sin(e.orbitAngle) * circV * e.orbitSpin;
      targetVy = anchor.velocity.y + Math.cos(e.orbitAngle) * circV * e.orbitSpin;

      // Fast-path: distant unalerted guardians stay locked on their circular anchor orbit
      // without running expensive N-body gravity, avoidance, or boid separation checks.
      if (distToPlayer > 2_500) {
        e.position.x = targetX;
        e.position.y = targetY;
        e.velocity.x = targetVx;
        e.velocity.y = targetVy;
        const rvx = targetVx - anchor.velocity.x;
        const rvy = targetVy - anchor.velocity.y;
        if (rvx * rvx + rvy * rvy > 1e-4) {
          e.angle = Math.atan2(rvy, rvx);
        }
        e.isEvading = false;
        continue;
      }
    } else if (!player.dockedStationId && e.alerted) {
      targetX = player.position.x;
      targetY = player.position.y;
      targetVx = player.velocity.x;
      targetVy = player.velocity.y;
      desiredStandOff = spec.standOffDistance;
    }

    // Desired direction toward target.
    const dxT = targetX - e.position.x;
    const dyT = targetY - e.position.y;
    const distT = Math.hypot(dxT, dyT);

    let desiredDirX = 0;
    let desiredDirY = 0;
    if (distT > 1e-3) {
      desiredDirX = dxT / distT;
      desiredDirY = dyT / distT;
    }

    // Recompute expensive steering, LOS detour, CPA avoidance, dodge, and boid separation
    // at 30 Hz (every 4th substep), staggered across enemies; always compute on first tick.
    const shouldRecomputeAi = e.aiTick === undefined || e.aiTick <= 0;
    let totalSteerX: number;
    let totalSteerY: number;
    let detourActive = false;
    let detourDirX = desiredDirX;
    let detourDirY = desiredDirY;
    let strongestThreat = 0;
    let avoidAccX = 0;
    let avoidAccY = 0;

    if (shouldRecomputeAi) {
      // Stagger initial tick so enemies don't all recompute on the same substep.
      e.aiTick = e.aiTick === undefined ? (i & 3) + 1 : 3;

      // Layer A: Line-of-sight tangent detour around blocking celestial bodies.
      const detour = !isIdleGuardian
        ? computeLosDetourDirection(e, desiredDirX, desiredDirY, distT, bodies)
        : { active: false, dirX: desiredDirX, dirY: desiredDirY, blockingBody: null };
      detourActive = detour.active;
      detourDirX = detour.dirX;
      detourDirY = detour.dirY;

      // Compute desired velocity toward target (or detour tangent direction).
      let desiredVx = targetVx;
      let desiredVy = targetVy;
      if (distT > 1e-3) {
        if (detour.active && detour.blockingBody) {
          // Keep brisk maneuvering speed when swinging around a planet or star.
          const detourSpeed = Math.max(effMaxRelSpeed * 0.92, 120);
          desiredVx =
            detour.blockingBody.velocity.x * 0.55 + targetVx * 0.45 + detour.dirX * detourSpeed;
          desiredVy =
            detour.blockingBody.velocity.y * 0.55 + targetVy * 0.45 + detour.dirY * detourSpeed;
        } else if (desiredStandOff > 0 && distT < desiredStandOff * 1.25) {
          const tangSign = (i & 1) === 0 ? 1 : -1;
          if (e.type === 'swarmer' || e.type === 'interceptor') {
            e.strafePhase = (e.strafePhase ?? 0) + dt * (e.type === 'swarmer' ? 2.4 : 1.7);
            const weave = Math.sin(e.strafePhase);
            const radialErr =
              distT < desiredStandOff * 0.7
                ? clamp((distT - desiredStandOff) / 45, -1.25, 0)
                : clamp((distT - desiredStandOff) / 80, -1, 1) + weave * 0.25;
            const tangWeight = (distT < desiredStandOff * 0.7 ? 0.55 : 0.85 + weave * 0.15) * tangSign;
            const speed = effMaxRelSpeed * 0.82;
            desiredVx = targetVx + (-desiredDirY * tangWeight + desiredDirX * radialErr * 0.65) * speed;
            desiredVy = targetVy + (desiredDirX * tangWeight + desiredDirY * radialErr * 0.65) * speed;
          } else {
            const radialErr = clamp((distT - desiredStandOff) / 80, -1, 1);
            const speed = effMaxRelSpeed * 0.7;
            desiredVx = targetVx + (-desiredDirY * tangSign * 0.8 + desiredDirX * radialErr * 0.5) * speed;
            desiredVy = targetVy + (desiredDirX * tangSign * 0.8 + desiredDirY * radialErr * 0.5) * speed;
          }
        } else {
          const approachFactor = Math.min(1, distT / 140);
          desiredVx = targetVx + desiredDirX * effMaxRelSpeed * approachFactor;
          desiredVy = targetVy + desiredDirY * effMaxRelSpeed * approachFactor;
        }
      }

      // PD steering thrust (base combat maneuvering clamped by ship class thrust).
      const pdGain = isIdleGuardian
        ? ENEMY_BALANCE.navigation.idlePdGain
        : ENEMY_BALANCE.navigation.combatPdGain;
      let steerX = (desiredVx - e.velocity.x) * pdGain;
      let steerY = (desiredVy - e.velocity.y) * pdGain;
      const steerMag = Math.hypot(steerX, steerY);
      if (steerMag > effThrust) {
        const s = effThrust / steerMag;
        steerX *= s;
        steerY *= s;
      }

      // Layer B & C: Predictive CPA evasion + hard clearance + gravity-well autopilot.
      const avoidance = computeBodyAvoidanceAccel(
        e,
        bodies,
        physics,
        effThrust,
        physDt,
        isIdleGuardian,
        anchor ? anchor.id : null,
      );
      strongestThreat = avoidance.strongestThreat;
      avoidAccX = avoidance.accX;
      avoidAccY = avoidance.accY;

      // Update anti-oscillation evasion memory.
      if (avoidance.closestThreatBodyId) {
        e.evadeBodyId = avoidance.closestThreatBodyId;
        e.evadeSide = avoidance.closestThreatSide;
      } else if (!detour.active) {
        e.evadeBodyId = null;
      }
      e.isEvading = avoidance.strongestThreat > 0.25 || detour.active;

      // Moderate projectile dodging for small agile enemies (swarmer & interceptor).
      if (!isIdleGuardian && !e.isEvading && e.alerted) {
        const dodge = computeProjectileDodge(e, state.projectiles, effThrust, dt, rng);
        steerX += dodge.x;
        steerY += dodge.y;
      }

      // Combine base steering with avoidance burn (preserve tangential detour when bypassing).
      const chaseWeight = detour.active
        ? 1.0
        : avoidance.strongestThreat > 0.6
          ? clamp(1.3 - avoidance.strongestThreat, 0.25, 1)
          : 1.0;
      const sep = computeBoidSeparation(e, i, enemies, initialCount);
      totalSteerX = steerX * chaseWeight + avoidance.accX + sep.x;
      totalSteerY = steerY * chaseWeight + avoidance.accY + sep.y;
      e.aiSteerX = totalSteerX;
      e.aiSteerY = totalSteerY;
    } else {
      e.aiTick = (e.aiTick ?? 0) - 1;
      totalSteerX = e.aiSteerX ?? 0;
      totalSteerY = e.aiSteerY ?? 0;
    }

    // Integrate under N-body gravity + AI steering + emergency autopilot thrust.
    computeGravitationalAccelerationInto(
      e.position.x,
      e.position.y,
      bodies,
      physics,
      gravityScratch,
    );
    e.velocity.x += (gravityScratch.x + totalSteerX) * physDt;
    e.velocity.y += (gravityScratch.y + totalSteerY) * physDt;
    e.position.x += e.velocity.x * physDt;
    e.position.y += e.velocity.y * physDt;

    // Orient nose: show active evasion turn when dodging an obstacle, else aim at player or velocity.
    if (
      strongestThreat > 0.5 &&
      avoidAccX * avoidAccX + avoidAccY * avoidAccY > 25
    ) {
      e.angle = Math.atan2(avoidAccY, avoidAccX);
    } else if (detourActive) {
      e.angle = Math.atan2(detourDirY, detourDirX);
    } else if (!player.dockedStationId && e.alerted && distToPlayer < 900) {
      e.angle = Math.atan2(toPy, toPx);
    } else {
      const rvx = e.velocity.x - targetVx;
      const rvy = e.velocity.y - targetVy;
      if (rvx * rvx + rvy * rvy > 25) {
        e.angle = Math.atan2(rvy, rvx);
      }
    }

    // Boss minion deployment
    const spawnCfg = ENEMY_BALANCE.spawning;
    if (
      e.type === 'boss' &&
      !player.dockedStationId &&
      !player.gameOver &&
      e.alerted &&
      distToPlayer < spawnCfg.bossMinionSpawnRange
    ) {
      e.minionSpawnCooldown -= dt;
      if (e.minionSpawnCooldown <= 0) {
        e.minionSpawnCooldown = spawnCfg.bossMinionSpawnInterval;
        for (let m = 0; m < spawnCfg.bossMinionSpawnCount && state.enemies.length < MAX_TOTAL_ENEMIES; m++) {
          const a = rng() * Math.PI * 2;
          state.enemies.push(
            configureSpawnedEnemy(
              createEnemy(
                `en-${state.nextEntityId++}`,
                'swarmer',
                'pursuer',
                e.position.x + Math.cos(a) * (e.radius + spawnCfg.bossMinionSpawnOffset),
                e.position.y + Math.sin(a) * (e.radius + spawnCfg.bossMinionSpawnOffset),
                e.velocity.x + Math.cos(a) * spawnCfg.bossMinionLaunchSpeed,
                e.velocity.y + Math.sin(a) * spawnCfg.bossMinionLaunchSpeed,
              ),
              state.difficulty,
              state.threatLevel,
              false,
            ),
          );
        }
      }
    }

    // Enemy firing (gravity-following bolts, only with clear immediate line of fire).
    const combatCfg = ENEMY_BALANCE.combat;
    if (
      !player.dockedStationId &&
      !player.gameOver &&
      e.alerted &&
      spec.burstCount > 0 &&
      distToPlayer <= spec.fireRange
    ) {
      if (e.type === 'sniper') {
        if (e.sniperChargeTimer > 0) {
          e.sniperChargeTimer -= dt;
          const targetAngle = Math.atan2(toPy, toPx);
          let diff = targetAngle - e.sniperAimAngle;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          e.sniperAimAngle += diff * Math.min(1, dt * combatCfg.sniperTrackRate);
          e.angle = e.sniperAimAngle;
          if (e.sniperChargeTimer <= 0) {
            e.fireCooldown = spec.fireCooldown * (0.9 + rng() * 0.2);
            state.projectiles.push(
              createEnemyProjectile(
                `ep-${state.nextEntityId++}`,
                e,
                spec,
                e.sniperAimAngle,
                combatCfg.sniperSpawnOffset,
                combatCfg.sniperBoltGravityScale,
                combatCfg.sniperBoltMaxAge,
                combatCfg.sniperBoltTrailLength,
              ),
            );
            enforceProjectileCap(state.projectiles);
          }
        } else if (
          e.fireCooldown <= 0 &&
          hasClearLineOfFire(e.position.x, e.position.y, player.position.x, player.position.y, bodies)
        ) {
          e.sniperChargeTimer = SNIPER_CHARGE_DURATION;
          e.sniperAimAngle = Math.atan2(toPy, toPx);
          sound.playSniperWarn();
        }
      } else if (
        e.fireCooldown <= 0 &&
        hasClearLineOfFire(e.position.x, e.position.y, player.position.x, player.position.y, bodies)
      ) {
        e.fireCooldown = spec.fireCooldown * (0.85 + rng() * 0.3);
        const tFlight = distToPlayer / Math.max(spec.boltSpeed, 1);
        const leadTime = Math.min(tFlight, combatCfg.maxLeadTime);
        const leadX = player.position.x + (player.velocity.x - e.velocity.x) * leadTime;
        const leadY = player.position.y + (player.velocity.y - e.velocity.y) * leadTime;
        const baseAngle = Math.atan2(leadY - e.position.y, leadX - e.position.x);

        for (let b = 0; b < spec.burstCount; b++) {
          const offset =
            spec.burstCount === 1
              ? (rng() - 0.5) * spec.spread
              : (b / (spec.burstCount - 1) - 0.5) * spec.spread;
          state.projectiles.push(
            createEnemyProjectile(
              `ep-${state.nextEntityId++}`,
              e,
              spec,
              baseAngle + offset,
              combatCfg.standardSpawnOffset,
              combatCfg.standardBoltGravityScale,
              combatCfg.standardBoltMaxAge,
              combatCfg.standardBoltTrailLength,
            ),
          );
        }
        enforceProjectileCap(state.projectiles);
      }
    } else if (e.sniperChargeTimer > 0) {
      e.sniperChargeTimer = 0;
    }

    // Check enemy collision with celestial bodies.
    let crashed = false;
    for (let bIdx = 0; bIdx < bodies.length; bIdx++) {
      const b = bodies[bIdx];
      const dx = e.position.x - b.position.x;
      const dy = e.position.y - b.position.y;
      const minDist = e.radius + b.radius;
      if (dx * dx + dy * dy <= minDist * minDist) {
        crashed = true;
        if (distToPlayer < combatCfg.crashDebrisDropMaxPlayerDist) {
          spawnDebrisFromEnemy(e, state.debris, () => `db-${state.nextEntityId++}`);
        }
        effects.push({
          kind: 'enemy_explode',
          x: e.position.x,
          y: e.position.y,
          radius: e.radius,
          maxRadius: e.radius * 4.5 + 10,
          color: e.color,
          secondaryColor: 0xffe5b4,
          duration: 0.48,
        });
        break;
      }
    }
    if (crashed) {
      e.hp = 0;
      continue;
    }

    // Collision against player ship.
    if (!player.dockedStationId && !player.gameOver) {
      const dx = e.position.x - player.position.x;
      const dy = e.position.y - player.position.y;
      const minDist = e.radius + player.radius;
      const distSq = dx * dx + dy * dy;
      if (distSq < minDist * minDist) {
        const d = Math.sqrt(distSq) || 1;
        const nx = dx / d;
        const ny = dy / d;
        e.position.x = player.position.x + nx * (minDist + combatCfg.ramBouncePadding);
        e.position.y = player.position.y + ny * (minDist + combatCfg.ramBouncePadding);
        e.velocity.x += nx * combatCfg.ramKnockbackSpeed;
        e.velocity.y += ny * combatCfg.ramKnockbackSpeed;

        applyDamageToPlayer(
          state,
          spec.ramDamage,
          player.position.x + nx * player.radius,
          player.position.y + ny * player.radius,
          ctx,
        );
      }
    }
  }

  // Single compaction pass after loop (preserves minions and splitter children spawned at >= initialCount).
  let writeIdx = 0;
  for (let i = 0; i < enemies.length; i++) {
    if (enemies[i].hp > 0) {
      enemies[writeIdx++] = enemies[i];
    }
  }
  enemies.length = writeIdx;

  if (anyPursuerDisengaged) {
    let stillPursued = false;
    for (let i = 0; i < enemies.length; i++) {
      const other = enemies[i];
      if (other.role === 'pursuer' && other.alerted) {
        const d = Math.hypot(player.position.x - other.position.x, player.position.y - other.position.y);
        if (d < ENEMY_BALANCE.limits.disengagedAlertCheckRadius) {
          stillPursued = true;
          break;
        }
      }
    }
    if (!stillPursued) {
      pushAlert(state, 'Patrouille semée !', 'info', 3.5);
    }
  }
}
