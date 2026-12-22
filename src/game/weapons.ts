import { createTrailBuffer, pushTrailPoint, type CelestialBody, type Vec2 } from '../simulation/body';
import { minSegmentDistanceSq, type VisualEffectEvent } from '../simulation/collisions';
import { computeGravitationalAccelerationInto, type PhysicsConfig } from '../simulation/physics';
import {
  getDamageMultiplier,
  getFireRateMultiplier,
  getMuzzleSpeedMultiplier,
  WEAPONS,
} from './catalog';
import { spawnDebrisFromEnemy } from './debris';
import type { Enemy, GameState, Projectile } from './types';

const MAX_PROJECTILES = 220;
const gravityScratch: Vec2 = { x: 0, y: 0 };

function destroyEnemy(
  state: GameState,
  enemy: Enemy,
  effects: VisualEffectEvent[],
): void {
  if (enemy.hp > 0) return;
  enemy.hp = 0;
  state.player.totalKills++;
  spawnDebrisFromEnemy(enemy, state.debris, () => `db-${state.nextEntityId++}`);
  effects.push({
    kind: 'enemy_explode',
    x: enemy.position.x,
    y: enemy.position.y,
    radius: enemy.radius,
    maxRadius: enemy.radius * 5.2 + 12,
    color: enemy.color,
    secondaryColor: 0xffd166,
    duration: enemy.type === 'dreadnought' ? 0.85 : 0.48,
  });
}

export function tryFirePlayerWeapon(
  state: GameState,
  isFiring: boolean,
): void {
  const player = state.player;
  if (!isFiring || state.shopOpen || player.dockedStationId || player.fireCooldown > 0) {
    return;
  }

  const spec = WEAPONS[player.equippedWeapon];
  const dmgMul = getDamageMultiplier(player);
  const speedMul = getMuzzleSpeedMultiplier(player);
  const rateMul = getFireRateMultiplier(player);

  const forwardX = Math.cos(player.angle);
  const forwardY = Math.sin(player.angle);
  const perpX = -forwardY;
  const perpY = forwardX;
  const noseDist = player.radius + 5;

  for (let i = 0; i < spec.count; i++) {
    let angleOffset = 0;
    let latOffset = 0;

    if (spec.count === 2 && spec.lateralOffset > 0) {
      const side = i === 0 ? -1 : 1;
      latOffset = side * spec.lateralOffset;
      angleOffset = (Math.random() - 0.5) * spec.spread;
    } else if (spec.count > 1) {
      const t = i / (spec.count - 1) - 0.5;
      angleOffset = t * spec.spread + (Math.random() - 0.5) * 0.04;
    } else if (spec.spread > 0) {
      angleOffset = (Math.random() - 0.5) * spec.spread;
    }

    const shotAngle = player.angle + angleOffset;
    const speed = spec.muzzleSpeed * speedMul;
    const sx = player.position.x + forwardX * noseDist + perpX * latOffset;
    const sy = player.position.y + forwardY * noseDist + perpY * latOffset;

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
      damage: spec.damage * dmgMul,
      gravityScale: spec.gravityScale,
      age: 0,
      maxAge: spec.maxAge,
      color: spec.color,
      pierceLeft: spec.pierce,
      splashRadius: spec.splashRadius,
      hitEnemyIds: new Set(),
      trail: createTrailBuffer(16),
    };
    pushTrailPoint(proj.trail, sx, sy);
    state.projectiles.push(proj);
  }

  if (state.projectiles.length > MAX_PROJECTILES) {
    state.projectiles.splice(0, state.projectiles.length - MAX_PROJECTILES);
  }

  player.fireCooldown = 1 / (spec.fireRate * rateMul);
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
): void {
  effects.push({
    kind: 'enemy_explode',
    x,
    y,
    radius: 8,
    maxRadius: splashRadius,
    color,
    secondaryColor: 0xffe5b4,
    duration: 0.42,
  });

  const rSq = splashRadius * splashRadius;
  for (let i = 0; i < state.enemies.length; i++) {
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
        destroyEnemy(state, e, effects);
      }
    }
  }
}

export function stepProjectiles(
  state: GameState,
  bodies: CelestialBody[],
  dt: number,
  physics: PhysicsConfig,
  effects: VisualEffectEvent[],
): void {
  const player = state.player;
  const projectiles = state.projectiles;
  const enemies = state.enemies;
  let writeIdx = 0;

  for (let i = 0; i < projectiles.length; i++) {
    const p = projectiles[i];
    p.age += dt;
    if (p.age >= p.maxAge) continue;

    p.prevPosition.x = p.position.x;
    p.prevPosition.y = p.position.y;

    // Gravity-following ballistic integration.
    computeGravitationalAccelerationInto(
      p.position.x,
      p.position.y,
      bodies,
      physics,
      gravityScratch,
    );
    p.velocity.x += gravityScratch.x * p.gravityScale * dt;
    p.velocity.y += gravityScratch.y * p.gravityScale * dt;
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

    // 2. Player projectile vs enemies.
    if (p.owner === 'player') {
      let consumed = false;
      for (let eIdx = 0; eIdx < enemies.length; eIdx++) {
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

          if (p.splashRadius > 0) {
            triggerSplashDamage(
              state,
              p.position.x,
              p.position.y,
              p.splashRadius,
              p.damage,
              e.id,
              p.color,
              effects,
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
          }

          if (e.hp <= 0) {
            destroyEnemy(state, e, effects);
          }

          p.pierceLeft--;
          if (p.pierceLeft <= 0) {
            consumed = true;
            break;
          }
        }
      }
      if (consumed) continue;
    } else if (!player.dockedStationId) {
      // 3. Enemy projectile vs invincible player.
      const radSum = p.radius + player.radius + 2.0;
      const distSq = minSegmentDistanceSq(
        p.prevPosition,
        p.position,
        player.prevPosition,
        player.position,
      );
      if (distSq <= radSum * radSum) {
        if (player.shieldFlashTimer <= 0.05) {
          effects.push({
            kind: 'shield_hit',
            x: p.position.x,
            y: p.position.y,
            radius: player.radius * 1.2,
            maxRadius: player.radius * 4.2,
            color: 0x64dfdf,
            secondaryColor: 0xffffff,
            duration: 0.28,
          });
        }
        player.shieldFlashTimer = 0.2;
        continue;
      }
    }

    projectiles[writeIdx++] = p;
  }

  projectiles.length = writeIdx;

  // Compact destroyed enemies after projectile hits.
  let eWrite = 0;
  for (let i = 0; i < enemies.length; i++) {
    if (enemies[i].hp > 0) {
      enemies[eWrite++] = enemies[i];
    }
  }
  enemies.length = eWrite;
}
