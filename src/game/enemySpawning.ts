import type { Rng } from '../core/context';
import type { CelestialBody, Vec2 } from '../simulation/body';
import { circularSpeed, type PhysicsConfig } from '../simulation/physics';
import { ENEMY_BALANCE } from './enemyConfig';
import { configureSpawnedEnemy, createEnemy } from './enemyFactory';
import { DIFFICULTIES } from './rogueliteConfig';
import type { DifficultyId, Enemy, EnemyType, GameState, Station } from './types';

export const MAX_ACTIVE_PURSUERS = ENEMY_BALANCE.limits.maxActivePursuers;
export const MAX_TOTAL_ENEMIES = ENEMY_BALANCE.limits.maxTotalEnemies;

export function spawnOrbitingGuardian(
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
  rng: Rng = Math.random,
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
        rng,
      ),
      difficulty,
      threatLevel,
      false,
      rng,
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
  rng: Rng = Math.random,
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
      if (b.systemName !== starterSystemName && rng() < ENEMY_BALANCE.spawning.guardianSunBossChance) {
        const orbitR = Math.max(b.radius * 4.5, b.radius + 145);
        const angle = rng() * Math.PI * 2;
        const spin = rng() < 0.5 ? 1 : -1;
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
            rng,
          ),
          difficulty,
          threatLevel,
          false,
          rng,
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
            rng,
          );
        }
        continue;
      }

      if (rng() < ENEMY_BALANCE.spawning.guardianSunPatrolChance) {
        const isDread = rng() < ENEMY_BALANCE.spawning.guardianSunDreadnoughtChance;
        const baseR = Math.max(b.radius * 4.2, b.radius + 115) + rng() * 45;
        const angle = rng() * Math.PI * 2;
        const spin = rng() < 0.5 ? 1 : -1;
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
          rng,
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
              rng,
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
      if (rng() < chance) {
        const roll = rng();
        const spin = rng() < 0.5 ? 1 : -1;
        const baseAngle = rng() * Math.PI * 2;
        const baseR = b.radius + 38 + rng() * 18;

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
              rng,
            );
          }
        } else if (roll < 0.78) {
          const count = rng() < 0.45 ? 2 : 1;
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
              rng,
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
            rng,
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
  rng: Rng = Math.random,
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
    rng,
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
  rng: Rng = Math.random,
): Enemy {
  const orbitR =
    anchor.type === 'sun'
      ? Math.max(anchor.radius * 4.2, anchor.radius + 140)
      : anchor.radius + 78;
  const angle = rng() * Math.PI * 2;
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
      rng,
    ),
    difficulty,
    threatLevel,
    false,
    rng,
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
          rng,
        ),
        difficulty,
        threatLevel,
        false,
        rng,
      ),
    );
  }
  return boss;
}

export function pickClearSpawnPointNearPlayer(
  px: number,
  py: number,
  bodies: CelestialBody[],
  rng: Rng = Math.random,
): Vec2 {
  for (let attempt = 0; attempt < 16; attempt++) {
    const angle = rng() * Math.PI * 2;
    const dist =
      ENEMY_BALANCE.spawning.squadSpawnDistMin +
      rng() * ENEMY_BALANCE.spawning.squadSpawnDistRange;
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
  const fallbackA = rng() * Math.PI * 2;
  const fallbackDist = ENEMY_BALANCE.spawning.squadSpawnFallbackDist;
  return { x: px + Math.cos(fallbackA) * fallbackDist, y: py + Math.sin(fallbackA) * fallbackDist };
}

export function spawnElitePursuerSquad(
  state: GameState,
  bodies: CelestialBody[],
  count: number,
  rng: Rng = Math.random,
): void {
  const player = state.player;
  const basePt = pickClearSpawnPointNearPlayer(player.position.x, player.position.y, bodies, rng);
  const spawnCfg = ENEMY_BALANCE.spawning;
  const baseApproachAngle = Math.atan2(player.position.y - basePt.y, player.position.x - basePt.x);
  const approachAngle = baseApproachAngle + (rng() - 0.5) * spawnCfg.squadApproachJitter;
  const closingVx = Math.cos(approachAngle) * spawnCfg.squadClosingSpeed;
  const closingVy = Math.sin(approachAngle) * spawnCfg.squadClosingSpeed;
  const elitePool: EnemyType[] = ['interceptor', 'gunship', 'sniper'];

  for (let i = 0; i < count; i++) {
    if (state.enemies.length >= MAX_TOTAL_ENEMIES) break;
    const type = elitePool[Math.floor(rng() * elitePool.length)];
    const ox = (rng() - 0.5) * spawnCfg.squadSpawnJitter;
    const oy = (rng() - 0.5) * spawnCfg.squadSpawnJitter;
    const enemy = configureSpawnedEnemy(
      createEnemy(
        `en-${state.nextEntityId++}`,
        type,
        'pursuer',
        basePt.x + ox,
        basePt.y + oy,
        player.velocity.x + closingVx,
        player.velocity.y + closingVy,
        null,
        0,
        0,
        1,
        ENEMY_BALANCE.aggro.defaultAlertRadius,
        rng,
      ),
      state.difficulty,
      state.threatLevel,
      true,
      rng,
    );
    state.enemies.push(enemy);
  }
}

export function stepEnemySpawner(
  state: GameState,
  bodies: CelestialBody[],
  dt: number,
  rng: Rng = Math.random,
): void {
  if (state.player.dockedStationId || state.player.gameOver) return;

  state.nextWaveTimer -= dt;
  if (state.nextWaveTimer > 0) return;

  const spawnCfg = ENEMY_BALANCE.spawning;
  const diff = DIFFICULTIES[state.difficulty];
  state.nextWaveTimer =
    (spawnCfg.waveBaseInterval + rng() * spawnCfg.waveRandomInterval) * diff.waveIntervalMul;

  let activePursuers = 0;
  for (let i = 0; i < state.enemies.length; i++) {
    if (state.enemies[i].role === 'pursuer') activePursuers++;
  }
  if (activePursuers >= MAX_ACTIVE_PURSUERS || state.enemies.length >= MAX_TOTAL_ENEMIES) {
    return;
  }

  const player = state.player;
  const basePt = pickClearSpawnPointNearPlayer(player.position.x, player.position.y, bodies, rng);
  const baseApproachAngle = Math.atan2(player.position.y - basePt.y, player.position.x - basePt.x);
  const approachAngle = baseApproachAngle + (rng() - 0.5) * spawnCfg.squadApproachJitter;
  const closingVx = Math.cos(approachAngle) * spawnCfg.squadClosingSpeed;
  const closingVy = Math.sin(approachAngle) * spawnCfg.squadClosingSpeed;

  state.waveCount++;

  const isHorde = rng() < spawnCfg.hordeWaveChance;

  if (isHorde) {
    const swarmerCount =
      spawnCfg.hordeBaseSwarmers + Math.floor(rng() * spawnCfg.hordeExtraSwarmersMax);
    for (let i = 0; i < swarmerCount; i++) {
      if (state.enemies.length >= MAX_TOTAL_ENEMIES || activePursuers >= MAX_ACTIVE_PURSUERS) break;
      const ox = (rng() - 0.5) * spawnCfg.squadSpawnJitter;
      const oy = (rng() - 0.5) * spawnCfg.squadSpawnJitter;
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
            null,
            0,
            0,
            1,
            ENEMY_BALANCE.aggro.defaultAlertRadius,
            rng,
          ),
          state.difficulty,
          state.threatLevel,
          undefined,
          rng,
        ),
      );
      activePursuers++;
    }

    if (
      state.enemies.length < MAX_TOTAL_ENEMIES &&
      activePursuers < MAX_ACTIVE_PURSUERS &&
      rng() < spawnCfg.hordeLeaderChance
    ) {
      const leaderRoll = rng();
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
            null,
            0,
            0,
            1,
            ENEMY_BALANCE.aggro.defaultAlertRadius,
            rng,
          ),
          state.difficulty,
          state.threatLevel,
          undefined,
          rng,
        ),
      );
    }
  } else {
    let type: EnemyType = 'interceptor';
    const roll = rng();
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
          null,
          0,
          0,
          1,
          ENEMY_BALANCE.aggro.defaultAlertRadius,
          rng,
        ),
        state.difficulty,
        state.threatLevel,
        undefined,
        rng,
      ),
    );
  }
}

export const GUARDIAN_LAZY_SPAWN_RADIUS = 3_200;

/**
 * Lazily spawns fixed guardian enemies around a star system once the player
 * approaches within {@link GUARDIAN_LAZY_SPAWN_RADIUS} of its sun. Each system
 * is populated at most once using the current difficulty and threat level.
 */
export function stepLazyGuardianSpawning(
  state: GameState,
  bodies: CelestialBody[],
  physics: PhysicsConfig,
  rng: Rng = Math.random,
): void {
  const px = state.player.position.x;
  const py = state.player.position.y;
  const maxDistSq = GUARDIAN_LAZY_SPAWN_RADIUS * GUARDIAN_LAZY_SPAWN_RADIUS;

  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    if (b.type !== 'sun' || !b.systemName) continue;
    const sysName = b.systemName;
    if (state.populatedGuardianSystems.has(sysName)) continue;

    const dx = b.position.x - px;
    const dy = b.position.y - py;
    if (dx * dx + dy * dy > maxDistSq) continue;

    state.populatedGuardianSystems.add(sysName);

    const systemBodies: CelestialBody[] = [];
    for (let j = 0; j < bodies.length; j++) {
      if (bodies[j].systemName === sysName) {
        systemBodies.push(bodies[j]);
      }
    }
    spawnGuardiansForSystemBodies(
      systemBodies,
      state.stations,
      null,
      physics,
      () => `en-${state.nextEntityId++}`,
      state.enemies,
      state.difficulty,
      state.threatLevel,
      rng,
    );
  }
}
