import type { Rng } from '../core/context';
import { ELITE_AFFIXES, ENEMY_BALANCE, ENEMY_SPECS } from './enemyConfig';
import { DIFFICULTIES } from './rogueliteConfig';
import type { DifficultyId, Enemy, EnemyRole, EnemyType } from './types';

export function createEnemy(
  id: string,
  type: EnemyType,
  role: EnemyRole,
  x: number,
  y: number,
  vx: number,
  vy: number,
  anchorBodyId: string | null = null,
  orbitRadius = 0,
  orbitAngle = 0,
  orbitSpin = 1,
  alertRadius: number = ENEMY_BALANCE.aggro.defaultAlertRadius,
  rng: Rng = Math.random,
): Enemy {
  const spec = ENEMY_SPECS[type];
  return {
    id,
    type,
    role,
    anchorBodyId,
    orbitRadius,
    orbitAngle,
    orbitSpin,
    position: { x, y },
    prevPosition: { x, y },
    velocity: { x: vx, y: vy },
    angle: rng() * Math.PI * 2,
    radius: spec.radius,
    hp: spec.hp,
    maxHp: spec.hp,
    thrust: spec.thrust,
    maxRelSpeed: spec.maxRelSpeed,
    debrisValue: spec.debrisValue,
    debrisCount: spec.debrisCount,
    color: spec.color,
    fireCooldown: spec.fireCooldown > 0 ? 0.6 + rng() * spec.fireCooldown : 999,
    hitFlashTimer: 0,
    stunTimer: 0,
    sniperChargeTimer: 0,
    sniperAimAngle: 0,
    minionSpawnCooldown: type === 'boss' ? ENEMY_BALANCE.spawning.bossMinionSpawnInterval : 999,
    slowTimer: 0,
    sensorClarity: 0,
    alerted: role === 'pursuer',
    alertRadius,
    evadeBodyId: null,
    evadeSide: 1,
    isEvading: false,
    dodgeCooldown: 0.6 + rng() * 0.8,
    dodgeTimer: 0,
    dodgeDirX: 0,
    dodgeDirY: 0,
    fleeTimer: 0,
    strafePhase: rng() * Math.PI * 2,
  };
}

/**
 * Calcule la vitesse de résolution capteur (en s⁻¹) d'un ennemi en fonction de sa distance au joueur.
 * Plus l'ennemi s'approche, plus il devient net rapidement ; même loin (<= maxScanDistance),
 * il finit par devenir net plus lentement.
 */
export function computeEnemySensorResolveRate(distToPlayer: number): number {
  const det = ENEMY_BALANCE.detection;
  if (distToPlayer > det.maxScanDistance) return 0;
  if (distToPlayer <= det.sharpDistance) return det.nearResolveRate;
  if (distToPlayer >= det.farDistance) return det.farResolveRate;
  const t = (distToPlayer - det.sharpDistance) / (det.farDistance - det.sharpDistance);
  // Courbe quadratique : l'approche accélère nettement la résolution
  const proximity = (1 - t) * (1 - t);
  return det.farResolveRate + (det.nearResolveRate - det.farResolveRate) * proximity;
}

/**
 * Fait progresser la netteté capteur (`sensorClarity` dans [0, 1]) d'un ennemi.
 */
export function updateEnemySensorClarity(enemy: Enemy, distToPlayer: number, dt: number): void {
  if (enemy.sensorClarity >= 1 || dt <= 0) return;
  const rate = computeEnemySensorResolveRate(distToPlayer);
  if (rate <= 0) return;
  enemy.sensorClarity = Math.min(1, enemy.sensorClarity + rate * dt);
}

export function configureSpawnedEnemy(
  enemy: Enemy,
  difficulty: DifficultyId,
  threatLevel: number,
  forceElite?: boolean,
  rng: Rng = Math.random,
): Enemy {
  const diff = DIFFICULTIES[difficulty];
  const shouldRollElite =
    enemy.type !== 'boss' &&
    (forceElite === true ||
      (forceElite !== false && enemy.role === 'pursuer' && rng() < diff.eliteChance));

  if (shouldRollElite) {
    enemy.eliteAffix = ELITE_AFFIXES[Math.floor(rng() * ELITE_AFFIXES.length)];
    enemy.hp *= ENEMY_BALANCE.elites.hpMul;
    enemy.maxHp *= ENEMY_BALANCE.elites.hpMul;
    enemy.radius *= ENEMY_BALANCE.elites.radiusMul;
  }

  const hpMul =
    enemy.role === 'guardian'
      ? diff.enemyHpMul * (1 + (threatLevel - 1) * ENEMY_BALANCE.scaling.guardianThreatHpWeight)
      : diff.enemyHpMul * threatLevel;
  enemy.hp = Math.max(1, Math.round(enemy.hp * hpMul * 10) / 10);
  enemy.maxHp = enemy.hp;
  enemy.thrust *= diff.enemySpeedMul;
  enemy.maxRelSpeed *= diff.enemySpeedMul;
  return enemy;
}
