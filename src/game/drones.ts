import type { StepContext } from '../core/context';
import { damageAsteroid } from './asteroids';
import { getDamageMultiplier } from './catalog';
import { awardEnemyKillRewards } from './enemyRewards';
import { getPerkStacks } from './perks';
import type { Asteroid, Enemy, GameState } from './types';

export function stepPlayerDrones(
  state: GameState,
  dt: number,
  ctx: StepContext,
): void {
  const player = state.player;
  const targetCount =
    player.upgrades.drones + player.bonuses.startingDrones + getPerkStacks(player, 'free_drone');

  while (player.drones.length < targetCount) {
    player.drones.push({
      angle: (player.drones.length * Math.PI * 2) / Math.max(1, targetCount),
      fireCooldown: 0.3,
      lastShotTarget: null,
      beamTimer: 0,
    });
  }
  if (player.drones.length > targetCount) {
    player.drones.length = targetCount;
  }

  if (player.dockedStationId || player.gameOver || player.drones.length === 0) return;

  const orbitR = 24;
  const rangeSq = 330 * 330;
  const droneDmg = 0.85 * getDamageMultiplier(player);
  let enemyKilled = false;

  for (let i = 0; i < player.drones.length; i++) {
    const d = player.drones[i];
    d.angle += dt * 1.9;
    if (d.fireCooldown > 0) d.fireCooldown = Math.max(0, d.fireCooldown - dt);
    if (d.beamTimer > 0) {
      d.beamTimer = Math.max(0, d.beamTimer - dt);
      if (d.beamTimer <= 0) d.lastShotTarget = null;
    }

    if (d.fireCooldown > 0) continue;

    const dx0 = player.position.x + Math.cos(d.angle) * orbitR;
    const dy0 = player.position.y + Math.sin(d.angle) * orbitR;

    // Prioritize nearest enemy
    let bestEnemy: Enemy | null = null;
    let bestDistSq = rangeSq;
    for (let eIdx = 0; eIdx < state.enemies.length; eIdx++) {
      const e = state.enemies[eIdx];
      if (e.hp <= 0) continue;
      const distSq = (e.position.x - dx0) ** 2 + (e.position.y - dy0) ** 2;
      if (distSq < bestDistSq) {
        bestDistSq = distSq;
        bestEnemy = e;
      }
    }

    if (bestEnemy) {
      d.fireCooldown = 0.6;
      d.lastShotTarget = { x: bestEnemy.position.x, y: bestEnemy.position.y };
      d.beamTimer = 0.11;
      bestEnemy.hp -= droneDmg;
      bestEnemy.hitFlashTimer = 0.12;
      bestEnemy.alerted = true;
      ctx.effects.push({
        kind: 'hit',
        x: bestEnemy.position.x,
        y: bestEnemy.position.y,
        radius: 2,
        maxRadius: bestEnemy.radius * 1.4 + 4,
        color: 0x00f5d4,
        secondaryColor: 0xffffff,
        duration: 0.16,
      });
      if (bestEnemy.hp <= 0) {
        bestEnemy.hp = 0;
        awardEnemyKillRewards(state, bestEnemy, ctx.effects, ctx.audio, true, ctx.rng);
        enemyKilled = true;
      }
      continue;
    }

    // Fallback: mine nearby asteroid
    let bestAst: Asteroid | null = null;
    bestDistSq = 260 ** 2;
    for (let aIdx = 0; aIdx < state.asteroids.length; aIdx++) {
      const a = state.asteroids[aIdx];
      if (a.hp <= 0) continue;
      const distSq = (a.position.x - dx0) ** 2 + (a.position.y - dy0) ** 2;
      if (distSq < bestDistSq) {
        bestDistSq = distSq;
        bestAst = a;
      }
    }
    if (bestAst) {
      d.fireCooldown = 0.65;
      d.lastShotTarget = { x: bestAst.position.x, y: bestAst.position.y };
      d.beamTimer = 0.11;
      damageAsteroid(state, bestAst, droneDmg, ctx.effects, ctx.audio, true, ctx.rng);
    }
  }

  if (enemyKilled) {
    let eWrite = 0;
    for (let i = 0; i < state.enemies.length; i++) {
      if (state.enemies[i].hp > 0) {
        state.enemies[eWrite++] = state.enemies[i];
      }
    }
    state.enemies.length = eWrite;
  }
}
