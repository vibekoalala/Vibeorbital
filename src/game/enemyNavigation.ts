import type { Rng } from '../core/context';
import { clamp } from '../core/math';
import type { CelestialBody, Vec2 } from '../simulation/body';
import type { PhysicsConfig } from '../simulation/physics';
import { ENEMY_BALANCE } from './enemyConfig';
import type { Enemy, Projectile } from './types';

export interface LosDetourResult {
  active: boolean;
  dirX: number;
  dirY: number;
  blockingBody: CelestialBody | null;
}

export interface BodyAvoidanceResult {
  accX: number;
  accY: number;
  strongestThreat: number;
  closestThreatBodyId: string | null;
  closestThreatSide: number;
}

export function getSafeClearance(body: CelestialBody, enemy: Enemy): number {
  const nav = ENEMY_BALANCE.navigation;
  const margin =
    body.type === 'black_hole'
      ? nav.clearanceMarginBlackHole
      : body.type === 'sun'
        ? nav.clearanceMarginSun
        : body.type === 'planet'
          ? nav.clearanceMarginPlanet
          : nav.clearanceMarginMoon;
  return body.radius + enemy.radius + margin;
}

export function getBodyLookahead(body: CelestialBody): number {
  const nav = ENEMY_BALANCE.navigation;
  if (body.type === 'black_hole') return nav.lookaheadBlackHole;
  if (body.type === 'sun') return nav.lookaheadSun;
  if (body.type === 'planet') return nav.lookaheadPlanet;
  return nav.lookaheadMoon;
}

/**
 * Deterministic left/right tie-breaker (+1 or -1) when heading straight at an obstacle.
 */
function pickDeterministicSide(enemyId: string, bodyId: string): number {
  let hash = 0;
  for (let i = 0; i < enemyId.length; i++) hash = (hash * 31 + enemyId.charCodeAt(i)) | 0;
  for (let i = 0; i < bodyId.length; i++) hash = (hash * 31 + bodyId.charCodeAt(i)) | 0;
  return (hash & 1) === 0 ? 1 : -1;
}

/**
 * Checks whether a celestial body blocks the direct firing line between two points.
 */
export function hasClearLineOfFire(
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  bodies: CelestialBody[],
): boolean {
  const dx = toX - fromX;
  const dy = toY - fromY;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-4) return true;

  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    const bx = b.position.x - fromX;
    const by = b.position.y - fromY;
    const proj = (bx * dx + by * dy) / lenSq;
    if (proj <= 0 || proj >= 1) continue;

    const closestX = fromX + dx * proj;
    const closestY = fromY + dy * proj;
    const distSq = (b.position.x - closestX) ** 2 + (b.position.y - closestY) ** 2;
    const blockR = b.radius + ENEMY_BALANCE.combat.lineOfFireBodyPadding;
    if (distSq <= blockR * blockR) {
      return false;
    }
  }
  return true;
}

/**
 * Layer A: Computes a smooth tangential detour direction around the nearest celestial body
 * blocking the direct path from the enemy to its target, preserving evadeBodyId/evadeSide hysteresis.
 */
export function computeLosDetourDirection(
  enemy: Enemy,
  desiredDirX: number,
  desiredDirY: number,
  distToTarget: number,
  bodies: CelestialBody[],
): LosDetourResult {
  if (distToTarget <= 20) {
    return { active: false, dirX: desiredDirX, dirY: desiredDirY, blockingBody: null };
  }

  let blockingBody: CelestialBody | null = null;
  let blockingProj = Infinity;
  let blockingSafeR = 0;
  let blockingDist = 0;
  let blockingBx = 0;
  let blockingBy = 0;

  for (let bIdx = 0; bIdx < bodies.length; bIdx++) {
    const b = bodies[bIdx];
    const bx = b.position.x - enemy.position.x;
    const by = b.position.y - enemy.position.y;
    const proj = bx * desiredDirX + by * desiredDirY;
    if (proj <= 0 || proj >= distToTarget) continue;

    const safeR = getSafeClearance(b, enemy);
    const corridorR = safeR + 18;
    const bDistSq = bx * bx + by * by;
    // Skip bodies far beyond both the path segment and reasonable horizon.
    if (bDistSq > (distToTarget + corridorR) ** 2) continue;

    const perpX = bx - desiredDirX * proj;
    const perpY = by - desiredDirY * proj;
    const perpDistSq = perpX * perpX + perpY * perpY;

    if (perpDistSq < corridorR * corridorR && proj < blockingProj) {
      blockingProj = proj;
      blockingBody = b;
      blockingSafeR = safeR;
      blockingDist = Math.sqrt(bDistSq);
      blockingBx = bx;
      blockingBy = by;
    }
  }

  if (!blockingBody || blockingDist <= 1e-3) {
    return { active: false, dirX: desiredDirX, dirY: desiredDirY, blockingBody: null };
  }

  // Commit to a consistent bypass side around this obstacle to prevent left-right jitter.
  let side: number;
  if (enemy.evadeBodyId === blockingBody.id && enemy.evadeSide !== 0) {
    side = enemy.evadeSide;
  } else {
    const cross = blockingBx * desiredDirY - blockingBy * desiredDirX;
    if (Math.abs(cross) > 4) {
      side = cross > 0 ? -1 : 1;
    } else {
      // Collinear: prefer side matching current relative tangential velocity, else deterministic hash.
      const rvx = enemy.velocity.x - blockingBody.velocity.x;
      const rvy = enemy.velocity.y - blockingBody.velocity.y;
      const velCross = blockingBx * rvy - blockingBy * rvx;
      side =
        Math.abs(velCross) > 10
          ? velCross > 0
            ? -1
            : 1
          : pickDeterministicSide(enemy.id, blockingBody.id);
    }
    enemy.evadeBodyId = blockingBody.id;
    enemy.evadeSide = side;
  }

  const toBodyX = blockingBx / blockingDist;
  const toBodyY = blockingBy / blockingDist;
  // Outward normal from obstacle to enemy: n = -toBody.
  // Tangent vector matching Layer B convention: (-ny * side, nx * side) = (toBodyY * side, -toBodyX * side).
  const tangX = toBodyY * side;
  const tangY = -toBodyX * side;

  const bypassR = blockingSafeR + 42;
  let wpDirX = tangX;
  let wpDirY = tangY;

  if (blockingDist > bypassR) {
    // Aim smoothly along the tangent ray grazing the safe circle around the obstacle.
    const sinTheta = clamp(bypassR / blockingDist, 0, 1);
    const cosTheta = Math.sqrt(Math.max(0, 1 - sinTheta * sinTheta));
    wpDirX = toBodyX * cosTheta + tangX * sinTheta;
    wpDirY = toBodyY * cosTheta + tangY * sinTheta;
  } else {
    // Already inside bypass radius: swing around along tangent with gentle outward climb.
    const radialPush = clamp((bypassR - blockingDist) / 42, 0.25, 0.85);
    wpDirX = tangX * (1 - radialPush * 0.4) - toBodyX * radialPush;
    wpDirY = tangY * (1 - radialPush * 0.4) - toBodyY * radialPush;
    const wl = Math.hypot(wpDirX, wpDirY) || 1;
    wpDirX /= wl;
    wpDirY /= wl;
  }

  return {
    active: true,
    dirX: wpDirX,
    dirY: wpDirY,
    blockingBody,
  };
}

/**
 * Layer B (predictive CPA evasion) + Layer C (hard clearance & gravity-well escape autopilot).
 */
export function computeBodyAvoidanceAccel(
  enemy: Enemy,
  bodies: CelestialBody[],
  physics: PhysicsConfig,
  effThrust: number,
  physDt: number,
  isIdleGuardian: boolean,
  anchorBodyId: string | null,
): BodyAvoidanceResult {
  const softeningSq = physics.softening * physics.softening;
  let accX = 0;
  let accY = 0;
  let strongestThreat = 0;
  let closestThreatBodyId: string | null = null;
  let closestThreatSide = enemy.evadeSide;

  for (let bIdx = 0; bIdx < bodies.length; bIdx++) {
    const b = bodies[bIdx];
    const rx = enemy.position.x - b.position.x;
    const ry = enemy.position.y - b.position.y;
    const distSq = rx * rx + ry * ry;

    const safeR = getSafeClearance(b, enemy);
    const isAnchorIdle = isIdleGuardian && anchorBodyId === b.id;
    const scanPadding =
      b.type === 'black_hole' ? 700 : b.type === 'sun' ? 420 : b.type === 'planet' ? 210 : 120;
    const maxScanR = safeR + scanPadding;
    if (distSq > maxScanR * maxScanR) continue;

    const dist = Math.sqrt(distSq) || 1e-4;
    const nx = rx / dist; // outward unit vector from body to enemy
    const ny = ry / dist;

    const rvx = enemy.velocity.x - b.velocity.x;
    const rvy = enemy.velocity.y - b.velocity.y;
    const vRelSq = rvx * rvx + rvy * rvy;
    // Positive when moving inward toward the body.
    const closing = -(nx * rvx + ny * rvy);

    // Skip normal anchor orbit unless actually drifting close to safeR.
    if (isAnchorIdle && dist > safeR * 1.08 && closing < 15) {
      continue;
    }

    // Layer B: Closest Point of Approach (CPA) collision prediction.
    const lookahead = getBodyLookahead(b);
    let cpaThreat = 0;
    if (closing > 2 && vRelSq > 1e-2) {
      const tCpa = clamp(-(rx * rvx + ry * rvy) / vRelSq, 0, lookahead);
      const cx = rx + rvx * tCpa;
      const cy = ry + rvy * tCpa;
      const dMin = Math.hypot(cx, cy);
      const alertClearance = isAnchorIdle ? safeR : safeR * 1.18;

      if (dMin < alertClearance) {
        const timeFactor = clamp(1 - tCpa / lookahead, 0.25, 1.0);
        const depthFactor = clamp((alertClearance - dMin) / Math.max(alertClearance * 0.65, 1), 0.2, 1.6);
        cpaThreat = timeFactor * depthFactor;

        // Choose a stable evasion side (reuse committed side for this body).
        let side: number;
        if (enemy.evadeBodyId === b.id && enemy.evadeSide !== 0) {
          side = enemy.evadeSide;
        } else {
          const cross = rx * rvy - ry * rvx;
          side = Math.abs(cross) > 6 ? (cross > 0 ? 1 : -1) : pickDeterministicSide(enemy.id, b.id);
        }

        // Outward tangent + radial avoidance push.
        const tangX = -ny * side;
        const tangY = nx * side;
        const evadeStrength = effThrust * (1.2 + 2.1 * cpaThreat);
        accX += (tangX * 0.72 + nx * 0.69) * evadeStrength;
        accY += (tangY * 0.72 + ny * 0.69) * evadeStrength;

        // Emergency inward velocity braking to turn a dive into a clean flyby.
        const brakeAccel = clamp(closing / Math.max(tCpa, 0.25), 0, 950) * (0.65 + 0.55 * timeFactor);
        accX += nx * brakeAccel;
        accY += ny * brakeAccel;

        if (cpaThreat > strongestThreat) {
          strongestThreat = cpaThreat;
          closestThreatBodyId = b.id;
          closestThreatSide = side;
        }
      }
    }

    // Layer C: Hard safety clearance & radial gravity-well escape autopilot.
    const gravityOuterR = safeR * (b.type === 'black_hole' || b.type === 'sun' ? 2.1 : 1.45);
    if (dist < gravityOuterR && (!isAnchorIdle || dist < safeR * 1.05 || closing > 12)) {
      const prox = clamp((gravityOuterR - dist) / Math.max(gravityOuterR - safeR, 1), 0, 1);

      // Radial inward gravity from THIS body only.
      const softDistSq = distSq + softeningSq;
      const bodyGravMag = (physics.G * b.mass) / softDistSq;

      if (dist <= safeR) {
        // Inside safety margin: cancel 100%+ inward gravity + climb out strongly.
        const pen = clamp((safeR - dist) / Math.max(safeR - b.radius, 1), 0, 1);
        const escapeClimb = effThrust * (1.6 + 2.4 * pen) + bodyGravMag * 1.08;
        accX += nx * escapeClimb;
        accY += ny * escapeClimb;

        if (closing > 0) {
          const emergencyBrake = closing / Math.max(physDt * 4, 0.06);
          accX += nx * Math.min(emergencyBrake, 2_200);
          accY += ny * Math.min(emergencyBrake, 2_200);
        }

        if (1.0 + pen > strongestThreat) {
          strongestThreat = 1.0 + pen;
          closestThreatBodyId = b.id;
        }
      } else if (closing > 0) {
        // Approaching inside gravity zone: progressively cancel inward pull so ship can slingshot cleanly.
        const gravCancel = bodyGravMag * prox * (b.type === 'black_hole' || b.type === 'sun' ? 1.0 : 0.85);
        accX += nx * gravCancel;
        accY += ny * gravCancel;
      }
    }
  }

  return {
    accX,
    accY,
    strongestThreat,
    closestThreatBodyId,
    closestThreatSide,
  };
}

/**
 * Computes reactive lateral dodge impulse away from incoming player projectiles for agile enemies.
 */
export function computeProjectileDodge(
  enemy: Enemy,
  projectiles: Projectile[],
  effThrust: number,
  dt: number,
  rng: Rng = Math.random,
): Vec2 {
  if (enemy.type !== 'swarmer' && enemy.type !== 'interceptor') {
    return { x: 0, y: 0 };
  }

  const dodgeCfg = ENEMY_BALANCE.dodge;
  const dodgeScanSq = dodgeCfg.scanRange * dodgeCfg.scanRange;
  enemy.dodgeCooldown = Math.max(0, (enemy.dodgeCooldown ?? 0) - dt);
  enemy.dodgeTimer = Math.max(0, (enemy.dodgeTimer ?? 0) - dt);

  if (enemy.dodgeTimer > 0) {
    return {
      x: (enemy.dodgeDirX ?? 0) * effThrust * dodgeCfg.thrustMul,
      y: (enemy.dodgeDirY ?? 0) * effThrust * dodgeCfg.thrustMul,
    };
  }

  if (enemy.dodgeCooldown <= 0) {
    for (let pIdx = 0; pIdx < projectiles.length; pIdx++) {
      const p = projectiles[pIdx];
      if (p.owner !== 'player') continue;
      const rpx = enemy.position.x - p.position.x;
      const rpy = enemy.position.y - p.position.y;
      const distSq = rpx * rpx + rpy * rpy;
      if (distSq > dodgeScanSq) continue;

      const rvx = p.velocity.x - enemy.velocity.x;
      const rvy = p.velocity.y - enemy.velocity.y;
      const vSq = rvx * rvx + rvy * rvy;
      if (vSq < 1e-2) continue;

      const closingDot = rpx * rvx + rpy * rvy;
      if (closingDot <= 0) continue;
      const tCpa = closingDot / vSq;
      if (tCpa < dodgeCfg.minTimeToImpact || tCpa > dodgeCfg.maxTimeToImpact) continue;

      const closestX = p.position.x + rvx * tCpa;
      const closestY = p.position.y + rvy * tCpa;
      const dMin = Math.hypot(enemy.position.x - closestX, enemy.position.y - closestY);
      if (dMin < enemy.radius + p.radius + dodgeCfg.missMargin) {
        const chance = enemy.type === 'swarmer' ? dodgeCfg.swarmerChance : dodgeCfg.interceptorChance;
        if (rng() < chance) {
          const pSpeed = Math.hypot(p.velocity.x, p.velocity.y) || 1;
          const pxNorm = -p.velocity.y / pSpeed;
          const pyNorm = p.velocity.x / pSpeed;
          const side = rpx * pxNorm + rpy * pyNorm >= 0 ? 1 : -1;
          enemy.dodgeDirX = pxNorm * side;
          enemy.dodgeDirY = pyNorm * side;
          enemy.dodgeTimer = dodgeCfg.duration;
          enemy.dodgeCooldown = dodgeCfg.cooldownBase + rng() * dodgeCfg.cooldownRandom;
        } else {
          enemy.dodgeCooldown = dodgeCfg.missRollCooldown;
        }
        break;
      }
    }
  }

  return { x: 0, y: 0 };
}

/**
 * Computes soft boid separation acceleration pushing overlapping or crowded enemies apart.
 */
export function computeBoidSeparation(
  enemy: Enemy,
  enemyIndex: number,
  enemies: Enemy[],
  count: number,
): Vec2 {
  let accX = 0;
  let accY = 0;
  for (let j = 0; j < count; j++) {
    if (j === enemyIndex) continue;
    const other = enemies[j];
    if (other.hp <= 0) continue;
    const sx = enemy.position.x - other.position.x;
    const sy = enemy.position.y - other.position.y;
    const sepR = enemy.radius + other.radius + ENEMY_BALANCE.navigation.separationPadding;
    const distSq = sx * sx + sy * sy;
    if (distSq < sepR * sepR && distSq > 1e-4) {
      const d = Math.sqrt(distSq);
      const push = ((sepR - d) / sepR) * ENEMY_BALANCE.navigation.separationAccel;
      accX += (sx / d) * push;
      accY += (sy / d) * push;
    }
  }
  return { x: accX, y: accY };
}
