import type { AudioSink } from '../core/audio';
import type { VisualEffectEvent } from '../core/effects';
import { clamp } from '../core/math';
import { createTrailBuffer, type CelestialBody, type Vec2 } from '../simulation/body';
import {
  circularSpeed,
  computeGravitationalAccelerationInto,
  type PhysicsConfig,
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
import { pushAlert } from './progression';
import { DIFFICULTIES } from './roguelite';
import { applyDamageToPlayer } from './ship';
import { enforceProjectileCap } from './weapons';
import type {
  DifficultyId,
  Enemy,
  EnemyRole,
  EnemyType,
  GameState,
  Station,
} from './types';

export {
  ELITE_AFFIXES,
  ENEMY_BALANCE,
  ENEMY_ORDER,
  ENEMY_SPECS,
  pushAlert,
  SNIPER_CHARGE_DURATION,
  type EnemyClassSpec,
};

const MAX_ACTIVE_PURSUERS = ENEMY_BALANCE.limits.maxActivePursuers;
const MAX_TOTAL_ENEMIES = ENEMY_BALANCE.limits.maxTotalEnemies;
const PURSUER_DESPAWN_DIST = ENEMY_BALANCE.limits.pursuerDespawnDist;

const gravityScratch: Vec2 = { x: 0, y: 0 };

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
    angle: Math.random() * Math.PI * 2,
    radius: spec.radius,
    hp: spec.hp,
    maxHp: spec.hp,
    thrust: spec.thrust,
    maxRelSpeed: spec.maxRelSpeed,
    debrisValue: spec.debrisValue,
    debrisCount: spec.debrisCount,
    color: spec.color,
    fireCooldown: spec.fireCooldown > 0 ? 0.6 + Math.random() * spec.fireCooldown : 999,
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
    dodgeCooldown: 0.6 + Math.random() * 0.8,
    dodgeTimer: 0,
    dodgeDirX: 0,
    dodgeDirY: 0,
    fleeTimer: 0,
    strafePhase: Math.random() * Math.PI * 2,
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
): Enemy {
  const diff = DIFFICULTIES[difficulty];
  const shouldRollElite =
    enemy.type !== 'boss' &&
    (forceElite === true ||
      (forceElite !== false && enemy.role === 'pursuer' && Math.random() < diff.eliteChance));

  if (shouldRollElite) {
    enemy.eliteAffix = ELITE_AFFIXES[Math.floor(Math.random() * ELITE_AFFIXES.length)];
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

function spawnOrbitingGuardian(
  enemies: Enemy[],
  body: CelestialBody,
  type: EnemyType,
  orbitRadius: number,
  angle: number,
  spin: number,
  alertRadius: number,
  physics: PhysicsConfig,
  nextId: () => string,
  difficulty: DifficultyId = 'standard',
  threatLevel = 1,
): void {
  const speed = circularSpeed(orbitRadius, body.mass, physics);
  const x = body.position.x + Math.cos(angle) * orbitRadius;
  const y = body.position.y + Math.sin(angle) * orbitRadius;
  const vx = body.velocity.x - Math.sin(angle) * speed * spin;
  const vy = body.velocity.y + Math.cos(angle) * speed * spin;
  enemies.push(
    configureSpawnedEnemy(
      createEnemy(
        nextId(),
        type,
        'guardian',
        x,
        y,
        vx,
        vy,
        body.id,
        orbitRadius,
        angle,
        spin,
        alertRadius,
      ),
      difficulty,
      threatLevel,
      false,
    ),
  );
}

export function spawnGuardiansForSystemBodies(
  systemBodies: CelestialBody[],
  stations: Station[],
  starterPlanetId: string | null,
  physics: PhysicsConfig,
  nextId: () => string,
  targetEnemies: Enemy[],
  difficulty: DifficultyId = 'standard',
  threatLevel = 1,
): void {
  const stationPlanets = new Set<string>();
  for (let i = 0; i < stations.length; i++) {
    stationPlanets.add(stations[i].hostPlanetId);
  }

  let starterSystemName: string | null = null;
  if (starterPlanetId) {
    const starterBody = systemBodies.find((b) => b.id === starterPlanetId);
    starterSystemName = starterBody?.systemName ?? null;
  }

  for (let i = 0; i < systemBodies.length; i++) {
    if (targetEnemies.length >= MAX_TOTAL_ENEMIES) break;
    const b = systemBodies[i];

    if (b.type === 'sun') {
      if (b.systemName !== starterSystemName && Math.random() < ENEMY_BALANCE.spawning.guardianSunBossChance) {
        const orbitR = Math.max(b.radius * 4.5, b.radius + 145);
        const angle = Math.random() * Math.PI * 2;
        const spin = Math.random() < 0.5 ? 1 : -1;
        const speed = circularSpeed(orbitR, b.mass, physics);
        const bx = b.position.x + Math.cos(angle) * orbitR;
        const by = b.position.y + Math.sin(angle) * orbitR;
        const bvx = b.velocity.x - Math.sin(angle) * speed * spin;
        const bvy = b.velocity.y + Math.cos(angle) * speed * spin;
        const boss = configureSpawnedEnemy(
          createEnemy(
            nextId(),
            'boss',
            'guardian',
            bx,
            by,
            bvx,
            bvy,
            b.id,
            orbitR,
            angle,
            spin,
            780,
          ),
          difficulty,
          threatLevel,
          false,
        );
        boss.name = `Léviathan de ${b.name}`;
        targetEnemies.push(boss);

        for (let e = 0; e < 2 && targetEnemies.length < MAX_TOTAL_ENEMIES; e++) {
          spawnOrbitingGuardian(
            targetEnemies,
            b,
            'interceptor',
            orbitR + 30,
            angle + (e === 0 ? 0.45 : -0.45),
            spin,
            780,
            physics,
            nextId,
            difficulty,
            threatLevel,
          );
        }
        continue;
      }

      if (Math.random() < ENEMY_BALANCE.spawning.guardianSunPatrolChance) {
        const isDread = Math.random() < ENEMY_BALANCE.spawning.guardianSunDreadnoughtChance;
        const baseR = Math.max(b.radius * 4.2, b.radius + 115) + Math.random() * 45;
        const angle = Math.random() * Math.PI * 2;
        const spin = Math.random() < 0.5 ? 1 : -1;
        spawnOrbitingGuardian(
          targetEnemies,
          b,
          isDread ? 'dreadnought' : 'gunship',
          baseR,
          angle,
          spin,
          720,
          physics,
          nextId,
          difficulty,
          threatLevel,
        );
        if (isDread) {
          for (let e = 0; e < 2 && targetEnemies.length < MAX_TOTAL_ENEMIES; e++) {
            spawnOrbitingGuardian(
              targetEnemies,
              b,
              'swarmer',
              baseR + 28,
              angle + (e === 0 ? 0.35 : -0.35),
              spin,
              720,
              physics,
              nextId,
              difficulty,
              threatLevel,
            );
          }
        }
      }
      continue;
    }

    if (b.type === 'planet') {
      if (b.id === starterPlanetId) continue;
      const chance = stationPlanets.has(b.id)
        ? ENEMY_BALANCE.spawning.guardianStationPlanetChance
        : ENEMY_BALANCE.spawning.guardianPlanetChance;
      if (Math.random() < chance) {
        const roll = Math.random();
        const spin = Math.random() < 0.5 ? 1 : -1;
        const baseAngle = Math.random() * Math.PI * 2;
        const baseR = b.radius + 38 + Math.random() * 18;

        if (roll < 0.38) {
          for (let s = 0; s < 3 && targetEnemies.length < MAX_TOTAL_ENEMIES; s++) {
            spawnOrbitingGuardian(
              targetEnemies,
              b,
              'swarmer',
              baseR,
              baseAngle + (s * Math.PI * 2) / 3,
              spin,
              500,
              physics,
              nextId,
              difficulty,
              threatLevel,
            );
          }
        } else if (roll < 0.78) {
          const count = Math.random() < 0.45 ? 2 : 1;
          for (let s = 0; s < count && targetEnemies.length < MAX_TOTAL_ENEMIES; s++) {
            spawnOrbitingGuardian(
              targetEnemies,
              b,
              'interceptor',
              baseR,
              baseAngle + s * Math.PI,
              spin,
              500,
              physics,
              nextId,
              difficulty,
              threatLevel,
            );
          }
        } else {
          spawnOrbitingGuardian(
            targetEnemies,
            b,
            'gunship',
            baseR + 8,
            baseAngle,
            spin,
            520,
            physics,
            nextId,
            difficulty,
            threatLevel,
          );
        }
      }
    }
  }
}

export function spawnGuardiansForGalaxy(
  bodies: CelestialBody[],
  stations: Station[],
  starterPlanetId: string | null,
  physics: PhysicsConfig,
  nextId: () => string,
  difficulty: DifficultyId = 'standard',
  threatLevel = 1,
): Enemy[] {
  const enemies: Enemy[] = [];
  spawnGuardiansForSystemBodies(
    bodies,
    stations,
    starterPlanetId,
    physics,
    nextId,
    enemies,
    difficulty,
    threatLevel,
  );
  return enemies;
}

export function spawnBountyBoss(
  enemies: Enemy[],
  anchor: CelestialBody,
  bossName: string,
  physics: PhysicsConfig,
  nextId: () => string,
  difficulty: DifficultyId = 'standard',
  threatLevel = 1,
): Enemy {
  const orbitR =
    anchor.type === 'sun'
      ? Math.max(anchor.radius * 4.2, anchor.radius + 140)
      : anchor.radius + 78;
  const angle = Math.random() * Math.PI * 2;
  const speed = circularSpeed(orbitR, anchor.mass, physics);
  const x = anchor.position.x + Math.cos(angle) * orbitR;
  const y = anchor.position.y + Math.sin(angle) * orbitR;
  const vx = anchor.velocity.x - Math.sin(angle) * speed;
  const vy = anchor.velocity.y + Math.cos(angle) * speed;

  const boss = configureSpawnedEnemy(
    createEnemy(
      nextId(),
      'boss',
      'guardian',
      x,
      y,
      vx,
      vy,
      anchor.id,
      orbitR,
      angle,
      1,
      1_050,
    ),
    difficulty,
    threatLevel,
    false,
  );
  boss.name = bossName;
  boss.isContractTarget = true;
  enemies.push(boss);

  // Two interceptor escorts
  for (let i = 0; i < 2 && enemies.length < MAX_TOTAL_ENEMIES; i++) {
    const a = angle + (i === 0 ? 0.45 : -0.45);
    const escortR = orbitR + 28;
    const eSpd = circularSpeed(escortR, anchor.mass, physics);
    enemies.push(
      configureSpawnedEnemy(
        createEnemy(
          nextId(),
          'interceptor',
          'guardian',
          anchor.position.x + Math.cos(a) * escortR,
          anchor.position.y + Math.sin(a) * escortR,
          anchor.velocity.x - Math.sin(a) * eSpd,
          anchor.velocity.y + Math.cos(a) * eSpd,
          anchor.id,
          escortR,
          a,
          1,
          950,
        ),
        difficulty,
        threatLevel,
        false,
      ),
    );
  }
  return boss;
}

function pickClearSpawnPointNearPlayer(
  px: number,
  py: number,
  bodies: CelestialBody[],
): Vec2 {
  for (let attempt = 0; attempt < 16; attempt++) {
    const angle = Math.random() * Math.PI * 2;
    const dist =
      ENEMY_BALANCE.spawning.squadSpawnDistMin +
      Math.random() * ENEMY_BALANCE.spawning.squadSpawnDistRange;
    const cx = px + Math.cos(angle) * dist;
    const cy = py + Math.sin(angle) * dist;

    let clear = true;
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      const safeR =
        b.radius + (b.type === 'black_hole' ? 180 : b.type === 'sun' ? 120 : b.type === 'planet' ? 48 : 30);
      const dx = cx - b.position.x;
      const dy = cy - b.position.y;
      if (dx * dx + dy * dy < safeR * safeR) {
        clear = false;
        break;
      }
    }
    if (clear) return { x: cx, y: cy };
  }
  const fallbackA = Math.random() * Math.PI * 2;
  const fallbackDist = ENEMY_BALANCE.spawning.squadSpawnFallbackDist;
  return { x: px + Math.cos(fallbackA) * fallbackDist, y: py + Math.sin(fallbackA) * fallbackDist };
}

export function spawnElitePursuerSquad(
  state: GameState,
  bodies: CelestialBody[],
  count: number,
): void {
  const player = state.player;
  const basePt = pickClearSpawnPointNearPlayer(player.position.x, player.position.y, bodies);
  const spawnCfg = ENEMY_BALANCE.spawning;
  const baseApproachAngle = Math.atan2(player.position.y - basePt.y, player.position.x - basePt.x);
  const approachAngle = baseApproachAngle + (Math.random() - 0.5) * spawnCfg.squadApproachJitter;
  const closingVx = Math.cos(approachAngle) * spawnCfg.squadClosingSpeed;
  const closingVy = Math.sin(approachAngle) * spawnCfg.squadClosingSpeed;
  const elitePool: EnemyType[] = ['interceptor', 'gunship', 'sniper'];

  for (let i = 0; i < count; i++) {
    if (state.enemies.length >= MAX_TOTAL_ENEMIES) break;
    const type = elitePool[Math.floor(Math.random() * elitePool.length)];
    const ox = (Math.random() - 0.5) * spawnCfg.squadSpawnJitter;
    const oy = (Math.random() - 0.5) * spawnCfg.squadSpawnJitter;
    const enemy = configureSpawnedEnemy(
      createEnemy(
        `en-${state.nextEntityId++}`,
        type,
        'pursuer',
        basePt.x + ox,
        basePt.y + oy,
        player.velocity.x + closingVx,
        player.velocity.y + closingVy,
      ),
      state.difficulty,
      state.threatLevel,
      true,
    );
    state.enemies.push(enemy);
  }
}

export function stepEnemySpawner(
  state: GameState,
  bodies: CelestialBody[],
  dt: number,
): void {
  if (state.player.dockedStationId || state.player.gameOver) return;

  state.nextWaveTimer -= dt;
  if (state.nextWaveTimer > 0) return;

  const spawnCfg = ENEMY_BALANCE.spawning;
  const diff = DIFFICULTIES[state.difficulty];
  state.nextWaveTimer =
    (spawnCfg.waveBaseInterval + Math.random() * spawnCfg.waveRandomInterval) * diff.waveIntervalMul;

  let activePursuers = 0;
  for (let i = 0; i < state.enemies.length; i++) {
    if (state.enemies[i].role === 'pursuer') activePursuers++;
  }
  if (activePursuers >= MAX_ACTIVE_PURSUERS || state.enemies.length >= MAX_TOTAL_ENEMIES) {
    return;
  }

  const player = state.player;
  const basePt = pickClearSpawnPointNearPlayer(player.position.x, player.position.y, bodies);
  const baseApproachAngle = Math.atan2(player.position.y - basePt.y, player.position.x - basePt.x);
  const approachAngle = baseApproachAngle + (Math.random() - 0.5) * spawnCfg.squadApproachJitter;
  const closingVx = Math.cos(approachAngle) * spawnCfg.squadClosingSpeed;
  const closingVy = Math.sin(approachAngle) * spawnCfg.squadClosingSpeed;

  state.waveCount++;

  const isHorde = Math.random() < spawnCfg.hordeWaveChance;

  if (isHorde) {
    const swarmerCount =
      spawnCfg.hordeBaseSwarmers + Math.floor(Math.random() * spawnCfg.hordeExtraSwarmersMax);
    for (let i = 0; i < swarmerCount; i++) {
      if (state.enemies.length >= MAX_TOTAL_ENEMIES || activePursuers >= MAX_ACTIVE_PURSUERS) break;
      const ox = (Math.random() - 0.5) * spawnCfg.squadSpawnJitter;
      const oy = (Math.random() - 0.5) * spawnCfg.squadSpawnJitter;
      state.enemies.push(
        configureSpawnedEnemy(
          createEnemy(
            `en-${state.nextEntityId++}`,
            'swarmer',
            'pursuer',
            basePt.x + ox,
            basePt.y + oy,
            player.velocity.x + closingVx,
            player.velocity.y + closingVy,
          ),
          state.difficulty,
          state.threatLevel,
        ),
      );
      activePursuers++;
    }

    if (
      state.enemies.length < MAX_TOTAL_ENEMIES &&
      activePursuers < MAX_ACTIVE_PURSUERS &&
      Math.random() < spawnCfg.hordeLeaderChance
    ) {
      const leaderRoll = Math.random();
      const leaderType: EnemyType =
        player.totalKills >= spawnCfg.hordeLeaderGunshipMinKills && leaderRoll < 0.3
          ? 'gunship'
          : leaderRoll < 0.55
            ? 'sniper'
            : 'interceptor';
      state.enemies.push(
        configureSpawnedEnemy(
          createEnemy(
            `en-${state.nextEntityId++}`,
            leaderType,
            'pursuer',
            basePt.x,
            basePt.y,
            player.velocity.x + closingVx,
            player.velocity.y + closingVy,
          ),
          state.difficulty,
          state.threatLevel,
        ),
      );
    }

    pushAlert(state, `Patrouille ennemie détectée au loin (${swarmerCount} chasseurs)`, 'danger', 4.8);
  } else {
    let type: EnemyType = 'interceptor';
    const roll = Math.random();
    if (player.totalKills >= spawnCfg.soloDreadnoughtMinKills && roll < 0.2) {
      type = 'dreadnought';
    } else if (roll < 0.44) {
      type = 'sniper';
    } else if (roll < 0.72) {
      type = 'gunship';
    }
    state.enemies.push(
      configureSpawnedEnemy(
        createEnemy(
          `en-${state.nextEntityId++}`,
          type,
          'pursuer',
          basePt.x,
          basePt.y,
          player.velocity.x + closingVx,
          player.velocity.y + closingVy,
        ),
        state.difficulty,
        state.threatLevel,
      ),
    );
    const label = ENEMY_SPECS[type].label;
    pushAlert(
      state,
      `Patrouille détectée : ${label} en approche`,
      type === 'dreadnought' || type === 'sniper' ? 'danger' : 'warning',
      4.2,
    );
  }
}

function getSafeClearance(body: CelestialBody, enemy: Enemy): number {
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

function getBodyLookahead(body: CelestialBody): number {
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
function hasClearLineOfFire(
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

export function stepEnemies(
  state: GameState,
  bodies: CelestialBody[],
  dt: number,
  physDt: number,
  physics: PhysicsConfig,
  effects: VisualEffectEvent[],
  sound: AudioSink,
): void {
  const player = state.player;
  const bodyById = new Map<string, CelestialBody>();
  for (let i = 0; i < bodies.length; i++) {
    bodyById.set(bodies[i].id, bodies[i]);
  }

  const softeningSq = physics.softening * physics.softening;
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

    // --- Layer A: Line-of-sight tangent detour around blocking celestial bodies ---
    let blockingBody: CelestialBody | null = null;
    let blockingProj = Infinity;
    let blockingSafeR = 0;
    let blockingDist = 0;
    let blockingBx = 0;
    let blockingBy = 0;

    if (!isIdleGuardian && distT > 20) {
      for (let bIdx = 0; bIdx < bodies.length; bIdx++) {
        const b = bodies[bIdx];
        const bx = b.position.x - e.position.x;
        const by = b.position.y - e.position.y;
        const proj = bx * desiredDirX + by * desiredDirY;
        if (proj <= 0 || proj >= distT) continue;

        const safeR = getSafeClearance(b, e);
        const corridorR = safeR + 18;
        const bDistSq = bx * bx + by * by;
        // Skip bodies far beyond both the path segment and reasonable horizon.
        if (bDistSq > (distT + corridorR) ** 2) continue;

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
    }

    let detourActive = false;
    let detourDirX = desiredDirX;
    let detourDirY = desiredDirY;

    if (blockingBody && blockingDist > 1e-3) {
      // Commit to a consistent bypass side around this obstacle to prevent left-right jitter.
      let side: number;
      if (e.evadeBodyId === blockingBody.id && e.evadeSide !== 0) {
        side = e.evadeSide;
      } else {
        const cross = blockingBx * desiredDirY - blockingBy * desiredDirX;
        if (Math.abs(cross) > 4) {
          side = cross > 0 ? -1 : 1;
        } else {
          // Collinear: prefer side matching current relative tangential velocity, else deterministic hash.
          const rvx = e.velocity.x - blockingBody.velocity.x;
          const rvy = e.velocity.y - blockingBody.velocity.y;
          const velCross = blockingBx * rvy - blockingBy * rvx;
          side =
            Math.abs(velCross) > 10
              ? velCross > 0
                ? -1
                : 1
              : pickDeterministicSide(e.id, blockingBody.id);
        }
        e.evadeBodyId = blockingBody.id;
        e.evadeSide = side;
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

      detourDirX = wpDirX;
      detourDirY = wpDirY;
      detourActive = true;
    }

    // Compute desired velocity toward target (or detour tangent direction).
    let desiredVx = targetVx;
    let desiredVy = targetVy;
    if (distT > 1e-3) {
      if (detourActive && blockingBody) {
        // Keep brisk maneuvering speed when swinging around a planet or star.
        const detourSpeed = Math.max(effMaxRelSpeed * 0.92, 120);
        desiredVx = blockingBody.velocity.x * 0.55 + targetVx * 0.45 + detourDirX * detourSpeed;
        desiredVy = blockingBody.velocity.y * 0.55 + targetVy * 0.45 + detourDirY * detourSpeed;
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

    // --- Layer B & C: Predictive CPA evasion + hard clearance + gravity-well autopilot ---
    let evadeAccX = 0;
    let evadeAccY = 0;
    let strongestThreat = 0;
    let closestThreatBodyId: string | null = null;
    let closestThreatSide = e.evadeSide;

    for (let bIdx = 0; bIdx < bodies.length; bIdx++) {
      const b = bodies[bIdx];
      const rx = e.position.x - b.position.x;
      const ry = e.position.y - b.position.y;
      const distSq = rx * rx + ry * ry;

      const safeR = getSafeClearance(b, e);
      const isAnchorIdle = isIdleGuardian && anchor?.id === b.id;
      const scanPadding =
        b.type === 'black_hole' ? 700 : b.type === 'sun' ? 420 : b.type === 'planet' ? 210 : 120;
      const maxScanR = safeR + scanPadding;
      if (distSq > maxScanR * maxScanR) continue;

      const dist = Math.sqrt(distSq) || 1e-4;
      const nx = rx / dist; // outward unit vector from body to enemy
      const ny = ry / dist;

      const rvx = e.velocity.x - b.velocity.x;
      const rvy = e.velocity.y - b.velocity.y;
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
          if (e.evadeBodyId === b.id && e.evadeSide !== 0) {
            side = e.evadeSide;
          } else {
            const cross = rx * rvy - ry * rvx;
            side = Math.abs(cross) > 6 ? (cross > 0 ? 1 : -1) : pickDeterministicSide(e.id, b.id);
          }

          // Outward tangent + radial avoidance push.
          const tangX = -ny * side;
          const tangY = nx * side;
          const evadeStrength = effThrust * (1.2 + 2.1 * cpaThreat);
          evadeAccX += (tangX * 0.72 + nx * 0.69) * evadeStrength;
          evadeAccY += (tangY * 0.72 + ny * 0.69) * evadeStrength;

          // Emergency inward velocity braking to turn a dive into a clean flyby.
          const brakeAccel = clamp(closing / Math.max(tCpa, 0.25), 0, 950) * (0.65 + 0.55 * timeFactor);
          evadeAccX += nx * brakeAccel;
          evadeAccY += ny * brakeAccel;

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
          evadeAccX += nx * escapeClimb;
          evadeAccY += ny * escapeClimb;

          if (closing > 0) {
            const emergencyBrake = closing / Math.max(physDt * 4, 0.06);
            evadeAccX += nx * Math.min(emergencyBrake, 2_200);
            evadeAccY += ny * Math.min(emergencyBrake, 2_200);
          }

          if (1.0 + pen > strongestThreat) {
            strongestThreat = 1.0 + pen;
            closestThreatBodyId = b.id;
          }
        } else if (closing > 0) {
          // Approaching inside gravity zone: progressively cancel inward pull so ship can slingshot cleanly.
          const gravCancel = bodyGravMag * prox * (b.type === 'black_hole' || b.type === 'sun' ? 1.0 : 0.85);
          evadeAccX += nx * gravCancel;
          evadeAccY += ny * gravCancel;
        }
      }
    }

    // Update anti-oscillation evasion memory.
    if (closestThreatBodyId) {
      e.evadeBodyId = closestThreatBodyId;
      e.evadeSide = closestThreatSide;
    } else if (!detourActive) {
      e.evadeBodyId = null;
    }
    e.isEvading = strongestThreat > 0.25 || detourActive;

    // Moderate projectile dodging for small agile enemies (swarmer & interceptor).
    if ((e.type === 'swarmer' || e.type === 'interceptor') && !isIdleGuardian && !e.isEvading && e.alerted) {
      const dodgeCfg = ENEMY_BALANCE.dodge;
      const dodgeScanSq = dodgeCfg.scanRange * dodgeCfg.scanRange;
      e.dodgeCooldown = Math.max(0, (e.dodgeCooldown ?? 0) - dt);
      e.dodgeTimer = Math.max(0, (e.dodgeTimer ?? 0) - dt);
      if (e.dodgeTimer > 0) {
        steerX += (e.dodgeDirX ?? 0) * effThrust * dodgeCfg.thrustMul;
        steerY += (e.dodgeDirY ?? 0) * effThrust * dodgeCfg.thrustMul;
      } else if (e.dodgeCooldown <= 0) {
        const projectiles = state.projectiles;
        for (let pIdx = 0; pIdx < projectiles.length; pIdx++) {
          const p = projectiles[pIdx];
          if (p.owner !== 'player') continue;
          const rpx = e.position.x - p.position.x;
          const rpy = e.position.y - p.position.y;
          const distSq = rpx * rpx + rpy * rpy;
          if (distSq > dodgeScanSq) continue;

          const rvx = p.velocity.x - e.velocity.x;
          const rvy = p.velocity.y - e.velocity.y;
          const vSq = rvx * rvx + rvy * rvy;
          if (vSq < 1e-2) continue;

          const closingDot = rpx * rvx + rpy * rvy;
          if (closingDot <= 0) continue;
          const tCpa = closingDot / vSq;
          if (tCpa < dodgeCfg.minTimeToImpact || tCpa > dodgeCfg.maxTimeToImpact) continue;

          const closestX = p.position.x + rvx * tCpa;
          const closestY = p.position.y + rvy * tCpa;
          const dMin = Math.hypot(e.position.x - closestX, e.position.y - closestY);
          if (dMin < e.radius + p.radius + dodgeCfg.missMargin) {
            const chance = e.type === 'swarmer' ? dodgeCfg.swarmerChance : dodgeCfg.interceptorChance;
            if (Math.random() < chance) {
              const pSpeed = Math.hypot(p.velocity.x, p.velocity.y) || 1;
              const pxNorm = -p.velocity.y / pSpeed;
              const pyNorm = p.velocity.x / pSpeed;
              const side = rpx * pxNorm + rpy * pyNorm >= 0 ? 1 : -1;
              e.dodgeDirX = pxNorm * side;
              e.dodgeDirY = pyNorm * side;
              e.dodgeTimer = dodgeCfg.duration;
              e.dodgeCooldown = dodgeCfg.cooldownBase + Math.random() * dodgeCfg.cooldownRandom;
            } else {
              e.dodgeCooldown = dodgeCfg.missRollCooldown;
            }
            break;
          }
        }
      }
    }

    // Combine base steering with avoidance burn (preserve tangential detour when bypassing).
    const chaseWeight = detourActive
      ? 1.0
      : strongestThreat > 0.6
        ? clamp(1.3 - strongestThreat, 0.25, 1)
        : 1.0;
    let totalSteerX = steerX * chaseWeight + evadeAccX;
    let totalSteerY = steerY * chaseWeight + evadeAccY;

    // Boid separation between nearby enemies (reads consistent non-compacted initial slots).
    for (let j = 0; j < initialCount; j++) {
      if (j === i) continue;
      const other = enemies[j];
      if (other.hp <= 0) continue;
      const sx = e.position.x - other.position.x;
      const sy = e.position.y - other.position.y;
      const sepR = e.radius + other.radius + ENEMY_BALANCE.navigation.separationPadding;
      const distSq = sx * sx + sy * sy;
      if (distSq < sepR * sepR && distSq > 1e-4) {
        const d = Math.sqrt(distSq);
        const push = ((sepR - d) / sepR) * ENEMY_BALANCE.navigation.separationAccel;
        totalSteerX += (sx / d) * push;
        totalSteerY += (sy / d) * push;
      }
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
    if (strongestThreat > 0.5 && (evadeAccX * evadeAccX + evadeAccY * evadeAccY > 25)) {
      e.angle = Math.atan2(evadeAccY, evadeAccX);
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
          const a = Math.random() * Math.PI * 2;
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
            e.fireCooldown = spec.fireCooldown * (0.9 + Math.random() * 0.2);
            const a = e.sniperAimAngle;
            const sx = e.position.x + Math.cos(a) * (e.radius + combatCfg.sniperSpawnOffset);
            const sy = e.position.y + Math.sin(a) * (e.radius + combatCfg.sniperSpawnOffset);
            state.projectiles.push({
              id: `ep-${state.nextEntityId++}`,
              owner: 'enemy',
              position: { x: sx, y: sy },
              prevPosition: { x: sx, y: sy },
              velocity: {
                x: e.velocity.x + Math.cos(a) * spec.boltSpeed,
                y: e.velocity.y + Math.sin(a) * spec.boltSpeed,
              },
              radius: spec.boltRadius,
              damage: spec.boltDamage,
              gravityScale: combatCfg.sniperBoltGravityScale,
              age: 0,
              maxAge: combatCfg.sniperBoltMaxAge,
              color: spec.boltColor,
              pierceLeft: 1,
              splashRadius: 0,
              homingTurnRate: 0,
              vortexPullRadius: 0,
              bouncesLeft: 0,
              hitEnemyIds: new Set(),
              trail: createTrailBuffer(combatCfg.sniperBoltTrailLength),
            });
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
        e.fireCooldown = spec.fireCooldown * (0.85 + Math.random() * 0.3);
        const tFlight = distToPlayer / Math.max(spec.boltSpeed, 1);
        const leadTime = Math.min(tFlight, combatCfg.maxLeadTime);
        const leadX = player.position.x + (player.velocity.x - e.velocity.x) * leadTime;
        const leadY = player.position.y + (player.velocity.y - e.velocity.y) * leadTime;
        const baseAngle = Math.atan2(leadY - e.position.y, leadX - e.position.x);

        for (let b = 0; b < spec.burstCount; b++) {
          const offset =
            spec.burstCount === 1
              ? (Math.random() - 0.5) * spec.spread
              : (b / (spec.burstCount - 1) - 0.5) * spec.spread;
          const a = baseAngle + offset;
          const sx = e.position.x + Math.cos(a) * (e.radius + combatCfg.standardSpawnOffset);
          const sy = e.position.y + Math.sin(a) * (e.radius + combatCfg.standardSpawnOffset);
          state.projectiles.push({
            id: `ep-${state.nextEntityId++}`,
            owner: 'enemy',
            position: { x: sx, y: sy },
            prevPosition: { x: sx, y: sy },
            velocity: {
              x: e.velocity.x + Math.cos(a) * spec.boltSpeed,
              y: e.velocity.y + Math.sin(a) * spec.boltSpeed,
            },
            radius: spec.boltRadius,
            damage: spec.boltDamage,
            gravityScale: combatCfg.standardBoltGravityScale,
            age: 0,
            maxAge: combatCfg.standardBoltMaxAge,
            color: spec.boltColor,
            pierceLeft: 1,
            splashRadius: 0,
            homingTurnRate: 0,
            vortexPullRadius: 0,
            bouncesLeft: 0,
            hitEnemyIds: new Set(),
            trail: createTrailBuffer(combatCfg.standardBoltTrailLength),
          });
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
          effects,
          sound,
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
