import type { Rng, StepContext } from '../core/context';
import type { CelestialBody } from '../simulation/body';
import {
  getDamageMultiplier,
  getEmpStats,
  getWarpStats,
  hasEmpNova,
  hasWarpDrive,
} from './catalog';
import { awardEnemyKillRewards } from './enemyRewards';
import { pushFloatingText } from './feedback';
import { getPerkStacks } from './perks';
import { PERK_BALANCE } from './rogueliteConfig';
import type { GameState } from './types';

export interface EmpPulseOptions {
  originX: number;
  originY: number;
  radius: number;
  damage: number;
  stunDuration: number;
  pushSpeed?: number;
  destroyProjectiles?: boolean;
  effectColor?: number;
  effectSecondaryColor?: number;
  effectDuration?: number;
  shakeAmount?: number;
  compact?: boolean;
}

/**
 * Triggers an electromagnetic pulse centered at `(originX, originY)` that damages/stuns
 * enemies and optionally clears enemy projectiles. Set `compact: false` when called mid-loop
 * inside `stepEnemies` or `stepProjectiles` so array indices stay valid until pass end.
 */
export function triggerEmpPulse(
  state: GameState,
  options: EmpPulseOptions,
  ctx: Pick<StepContext, 'effects' | 'audio'> & { rng?: Rng },
): void {
  const {
    originX,
    originY,
    radius,
    damage,
    stunDuration,
    pushSpeed = 220,
    destroyProjectiles = true,
    effectColor = 0x00f5d4,
    effectSecondaryColor = 0x56cfe1,
    effectDuration = radius >= 200 ? 0.62 : 0.36,
    shakeAmount = 0,
    compact = true,
  } = options;

  const rSq = radius * radius;

  if (destroyProjectiles) {
    if (compact) {
      let pWrite = 0;
      for (let i = 0; i < state.projectiles.length; i++) {
        const p = state.projectiles[i];
        if (p.owner === 'enemy') {
          const dx = p.position.x - originX;
          const dy = p.position.y - originY;
          if (dx * dx + dy * dy <= rSq) {
            continue;
          }
        }
        state.projectiles[pWrite++] = p;
      }
      state.projectiles.length = pWrite;
    } else {
      for (let i = 0; i < state.projectiles.length; i++) {
        const p = state.projectiles[i];
        if (p.owner === 'enemy') {
          const dx = p.position.x - originX;
          const dy = p.position.y - originY;
          if (dx * dx + dy * dy <= rSq) {
            p.age = p.maxAge;
          }
        }
      }
    }
  }

  const scanLen = state.enemies.length;
  for (let i = 0; i < scanLen; i++) {
    const e = state.enemies[i];
    if (e.hp <= 0) continue;
    const dx = e.position.x - originX;
    const dy = e.position.y - originY;
    const distSq = dx * dx + dy * dy;
    if (distSq <= rSq) {
      const d = Math.sqrt(distSq) || 1;
      e.velocity.x += (dx / d) * pushSpeed;
      e.velocity.y += (dy / d) * pushSpeed;
      e.stunTimer = Math.max(e.stunTimer, stunDuration);
      e.sniperChargeTimer = 0;
      e.hitFlashTimer = 0.25;
      e.hp -= damage;
      if (e.hp <= 0) {
        e.hp = 0;
        awardEnemyKillRewards(state, e, ctx.effects, ctx.audio, true, ctx.rng);
      }
    }
  }

  if (compact) {
    let eWrite = 0;
    for (let i = 0; i < state.enemies.length; i++) {
      if (state.enemies[i].hp > 0) {
        state.enemies[eWrite++] = state.enemies[i];
      }
    }
    state.enemies.length = eWrite;
  }

  if (shakeAmount > 0) {
    state.pendingShake = Math.max(state.pendingShake, shakeAmount);
  }

  ctx.effects.push({
    kind: 'emp_nova',
    x: originX,
    y: originY,
    radius: Math.min(12, radius * 0.15),
    maxRadius: radius,
    color: effectColor,
    secondaryColor: effectSecondaryColor,
    duration: effectDuration,
  });
}

export function tryTriggerWarpDash(
  state: GameState,
  aimWorldX: number,
  aimWorldY: number,
  bodies: CelestialBody[],
  ctx: Pick<StepContext, 'effects' | 'audio'> & { rng?: Rng },
): boolean {
  const player = state.player;
  if (player.gameOver || player.dockedStationId || player.warpCooldown > 0) return false;
  if (!hasWarpDrive(player)) {
    pushFloatingText(state, player.position.x, player.position.y - 16, 'Module Warp requis (Station)', '#ffbe55', 0.9);
    return false;
  }
  const warpStats = getWarpStats(player);
  const free = player.invincible || player.overdriveTimer > 0;
  if (!free && player.energy < warpStats.energyCost) {
    pushFloatingText(state, player.position.x, player.position.y - 16, 'Énergie insuffisante', '#ffbe55', 0.9);
    return false;
  }

  if (!free) {
    player.energy = Math.max(0, player.energy - warpStats.energyCost);
  }
  player.warpCooldown = warpStats.cooldown;
  player.warpMaxCooldown = warpStats.cooldown;
  player.damageCooldown = Math.max(player.damageCooldown, 0.45);

  const dx = aimWorldX - player.position.x;
  const dy = aimWorldY - player.position.y;
  const rawDist = Math.hypot(dx, dy);
  const dirX = rawDist > 1e-3 ? dx / rawDist : Math.cos(player.angle);
  const dirY = rawDist > 1e-3 ? dy / rawDist : Math.sin(player.angle);
  const jumpDist = rawDist > 40 ? Math.min(rawDist, warpStats.maxDist) : warpStats.maxDist;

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

  player.prevPosition.x = destX;
  player.prevPosition.y = destY;
  player.position.x = destX;
  player.position.y = destY;
  player.velocity.x += dirX * warpStats.impulse;
  player.velocity.y += dirY * warpStats.impulse;

  ctx.effects.push(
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
  const warpShockStacks = getPerkStacks(player, 'warp_shock');
  if (warpShockStacks > 0) {
    triggerEmpPulse(
      state,
      {
        originX: destX,
        originY: destY,
        radius: PERK_BALANCE.warpShockRadius,
        damage: PERK_BALANCE.warpShockBaseDamage * warpShockStacks * getDamageMultiplier(player),
        stunDuration: PERK_BALANCE.warpShockStunDuration,
        pushSpeed: 180,
        destroyProjectiles: false,
      },
      ctx,
    );
  }

  state.pendingShake = Math.max(state.pendingShake, 6);
  ctx.audio.playWarp();
  return true;
}

export function tryTriggerEmpNova(
  state: GameState,
  ctx: Pick<StepContext, 'effects' | 'audio'> & { rng?: Rng },
): boolean {
  const player = state.player;
  if (player.gameOver || player.dockedStationId || player.empCooldown > 0) return false;
  if (!hasEmpNova(player)) {
    pushFloatingText(state, player.position.x, player.position.y - 16, 'Nova IEM requise (Station)', '#ffbe55', 0.9);
    return false;
  }
  const empStats = getEmpStats(player);
  const free = player.invincible || player.overdriveTimer > 0;
  if (!free && player.energy < empStats.energyCost) {
    pushFloatingText(state, player.position.x, player.position.y - 16, 'Énergie insuffisante', '#ffbe55', 0.9);
    return false;
  }

  if (!free) {
    player.energy = Math.max(0, player.energy - empStats.energyCost);
  }
  player.empCooldown = empStats.cooldown;
  player.empMaxCooldown = empStats.cooldown;

  triggerEmpPulse(
    state,
    {
      originX: player.position.x,
      originY: player.position.y,
      radius: empStats.radius,
      damage: empStats.damage,
      stunDuration: empStats.stunDuration,
      pushSpeed: 220,
      destroyProjectiles: true,
      shakeAmount: 9,
    },
    ctx,
  );
  ctx.audio.playEmp();
  return true;
}
