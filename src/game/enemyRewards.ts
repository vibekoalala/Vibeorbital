import type { AudioSink } from '../core/audio';
import type { Rng } from '../core/context';
import type { VisualEffectEvent } from '../core/effects';
import { getDamageMultiplier } from './catalog';
import { spawnDebrisFromEnemy } from './debris';
import { ENEMY_BALANCE, ENEMY_SPECS } from './enemyConfig';
import { configureSpawnedEnemy, createEnemy } from './enemyFactory';
import { maybeSpawnEnemyPowerup } from './powerups';
import { registerEnemyKillScore } from './progression';
import { getPerkStacks, grantPlayerXp } from './perks';
import { PERK_BALANCE } from './rogueliteConfig';
import type { Enemy, EnemyType, GameState } from './types';

function getEnemyXpValue(type: EnemyType): number {
  return ENEMY_SPECS[type].xpValue;
}

function getEnemyScoreValue(type: EnemyType): number {
  return ENEMY_SPECS[type].scoreValue;
}

export function awardEnemyKillRewards(
  state: GameState,
  enemy: Enemy,
  effects: VisualEffectEvent[],
  sound: AudioSink,
  allowChainBlast = true,
  rng: Rng = Math.random,
): void {
  if (enemy.hp > 0) return;
  enemy.hp = 0;

  const player = state.player;
  player.totalKills++;
  if (enemy.eliteAffix) {
    player.eliteKills++;
  }
  if (enemy.type === 'boss') {
    player.bossKills++;
  }
  if (
    state.activeContract?.type === 'bounty' &&
    state.activeContract.targetEnemyId === enemy.id
  ) {
    state.activeContract.targetDefeated = true;
  }

  const eliteCfg = ENEMY_BALANCE.elites;
  const xpAmount = Math.round(getEnemyXpValue(enemy.type) * (enemy.eliteAffix ? eliteCfg.xpMul : 1.0));
  grantPlayerXp(state, xpAmount, sound, rng);

  const leechStacks = getPerkStacks(player, 'shield_leech');
  if (leechStacks > 0) {
    player.shield = Math.min(
      player.maxShield * 1.5,
      player.shield + PERK_BALANCE.shieldLeechPerStack * leechStacks,
    );
  }

  const basePts = getEnemyScoreValue(enemy.type);
  const pts = enemy.eliteAffix ? Math.round(basePts * eliteCfg.scoreMul) : basePts;
  registerEnemyKillScore(state, pts, enemy.position.x, enemy.position.y);

  const hyperMagnetStacks = getPerkStacks(player, 'hyper_magnet');
  const debrisMul =
    (enemy.eliteAffix ? eliteCfg.debrisMul : 1.0) *
    player.bonuses.lootMul *
    (1 + hyperMagnetStacks * PERK_BALANCE.hyperMagnetDebrisBonusPerStack);
  spawnDebrisFromEnemy(enemy, state.debris, () => `db-${state.nextEntityId++}`, debrisMul, rng);
  maybeSpawnEnemyPowerup(state, enemy, rng);

  effects.push({
    kind: 'enemy_explode',
    x: enemy.position.x,
    y: enemy.position.y,
    radius: enemy.radius,
    maxRadius: enemy.radius * 5.2 + 12,
    color: enemy.color,
    secondaryColor: 0xffd166,
    duration: enemy.type === 'boss' ? 1.15 : enemy.type === 'dreadnought' ? 0.85 : 0.48,
  });

  const dist = Math.hypot(
    enemy.position.x - player.position.x,
    enemy.position.y - player.position.y,
  );
  sound.playExplosion(
    enemy.type === 'boss' ? 2.2 : enemy.type === 'dreadnought' ? 1.5 : 0.9,
    dist,
  );
  if (enemy.type === 'boss') {
    state.pendingShake = Math.max(state.pendingShake, 16);
  } else if (enemy.type === 'dreadnought') {
    state.pendingShake = Math.max(state.pendingShake, 7);
  }

  // Chain Blast perk: secondary AoE explosion around defeated enemy
  const chainStacks = allowChainBlast ? getPerkStacks(player, 'chain_blast') : 0;
  if (chainStacks > 0) {
    const chainRadius = PERK_BALANCE.chainBlastRadius;
    const chainRSq = chainRadius * chainRadius;
    const chainDmg = PERK_BALANCE.chainBlastBaseDamage * chainStacks * getDamageMultiplier(player);
    effects.push({
      kind: 'enemy_explode',
      x: enemy.position.x,
      y: enemy.position.y,
      radius: 6,
      maxRadius: chainRadius,
      color: 0xff595e,
      secondaryColor: 0xffd166,
      duration: 0.34,
    });
    const scanCount = state.enemies.length;
    for (let i = 0; i < scanCount; i++) {
      const other = state.enemies[i];
      if (other.hp <= 0 || other.id === enemy.id) continue;
      const dx = other.position.x - enemy.position.x;
      const dy = other.position.y - enemy.position.y;
      if (dx * dx + dy * dy <= chainRSq) {
        other.hp -= chainDmg;
        other.hitFlashTimer = 0.14;
        other.alerted = true;
        if (other.hp <= 0) {
          other.hp = 0;
          awardEnemyKillRewards(state, other, effects, sound, false, rng);
        }
      }
    }
  }

  // Splitter elite affix: spawn swarmer pursuers
  if (enemy.eliteAffix === 'splitter') {
    for (
      let s = 0;
      s < eliteCfg.splitterChildCount && state.enemies.length < ENEMY_BALANCE.limits.maxTotalEnemies;
      s++
    ) {
      const a = rng() * Math.PI * 2;
      const sx = enemy.position.x + Math.cos(a) * (enemy.radius + eliteCfg.splitterSpawnOffset);
      const sy = enemy.position.y + Math.sin(a) * (enemy.radius + eliteCfg.splitterSpawnOffset);
      const child = configureSpawnedEnemy(
        createEnemy(
          `en-${state.nextEntityId++}`,
          'swarmer',
          'pursuer',
          sx,
          sy,
          enemy.velocity.x + Math.cos(a) * eliteCfg.splitterLaunchSpeed,
          enemy.velocity.y + Math.sin(a) * eliteCfg.splitterLaunchSpeed,
          null,
          0,
          0,
          1,
          ENEMY_BALANCE.aggro.defaultAlertRadius,
          rng,
        ),
        state.difficulty,
        state.threatLevel,
        false,
        rng,
      );
      child.angle = a;
      state.enemies.push(child);
    }
  }
}
