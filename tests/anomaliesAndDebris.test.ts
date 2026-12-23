import assert from 'node:assert/strict';
import test from 'node:test';

import { NOOP_AUDIO } from '../src/core/audio';
import { createStepContext } from '../src/core/context';
import type { VisualEffectEvent } from '../src/core/effects';
import {
  damageAsteroid,
  spawnAsteroidsForGalaxy,
  stepAsteroids,
} from '../src/game/asteroids';
import { getCargoCapacity, getMaxShield } from '../src/game/catalog';
import { MAX_ACTIVE_DEBRIS, spawnDebrisBurst, stepDebris } from '../src/game/debris';
import { stepPlayerDrones } from '../src/game/drones';
import { ENEMY_BALANCE } from '../src/game/enemyConfig';
import { createEnemy } from '../src/game/enemyFactory';
import { awardEnemyKillRewards } from '../src/game/enemyRewards';
import { spawnPowerup, stepPowerups } from '../src/game/powerups';
import type { Asteroid, DebrisPiece } from '../src/game/types';
import { spawnWormholesForGalaxy, stepWormholes } from '../src/game/wormholes';
import type { PhysicsConfig } from '../src/simulation/physics';
import { createSeededRng, createTestBody, createTestState } from './helpers/fixtures';

const PHYSICS: PhysicsConfig = { G: 1000, softening: 1.2 };

function makeDebris(overrides: Partial<DebrisPiece> = {}): DebrisPiece {
  const pos = overrides.position ? { ...overrides.position } : { x: 0, y: 0 };
  const prevPos = overrides.prevPosition ? { ...overrides.prevPosition } : { ...pos };
  const vel = overrides.velocity ? { ...overrides.velocity } : { x: 0, y: 0 };
  return {
    id: overrides.id ?? 'db-1',
    value: overrides.value ?? 5,
    radius: overrides.radius ?? 3,
    age: overrides.age ?? 0,
    maxAge: overrides.maxAge ?? 45,
    rotation: overrides.rotation ?? 0,
    rotSpeed: overrides.rotSpeed ?? 0,
    magnetized: overrides.magnetized ?? false,
    color: overrides.color ?? 0xffd166,
    ...overrides,
    position: pos,
    prevPosition: prevPos,
    velocity: vel,
  };
}

function makeAsteroid(overrides: Partial<Asteroid> = {}): Asteroid {
  const pos = overrides.position ? { ...overrides.position } : { x: 0, y: 0 };
  const prevPos = overrides.prevPosition ? { ...overrides.prevPosition } : { ...pos };
  const vel = overrides.velocity ? { ...overrides.velocity } : { x: 0, y: 0 };
  return {
    id: overrides.id ?? 'ast-1',
    radius: overrides.radius ?? 10,
    hp: overrides.hp ?? 10,
    maxHp: overrides.maxHp ?? 10,
    rotation: overrides.rotation ?? 0,
    rotSpeed: overrides.rotSpeed ?? 0,
    vertices: overrides.vertices ?? [1, 0.9, 1.1, 0.85, 1, 0.95, 1.05],
    rich: overrides.rich ?? false,
    debrisValue: overrides.debrisValue ?? 15,
    color: overrides.color ?? 0x7c8594,
    ...overrides,
    position: pos,
    prevPosition: prevPos,
    velocity: vel,
  };
}

// ---------------------------------------------------------------------------
// debris.ts
// ---------------------------------------------------------------------------

test('debris: magnet pull accelerates debris towards player', () => {
  const state = createTestState();
  state.debris = [makeDebris({ position: { x: 60, y: 0 }, velocity: { x: 0, y: 0 } })];
  const ctx = createStepContext(PHYSICS, NOOP_AUDIO, [], createSeededRng(1));

  const collected = stepDebris(state, [], 1 / 60, 1 / 60, ctx);

  assert.equal(collected, 0);
  assert.equal(state.debris.length, 1);
  assert.equal(state.debris[0].magnetized, true);
  assert.ok(state.debris[0].velocity.x < 0, 'Debris should be pulled towards player at origin');
  assert.ok(state.debris[0].position.x < 60, 'Debris position should move towards player');
});

test('debris: pickup collects value, increments player debris & emits pickup effect', () => {
  const state = createTestState({
    player: { debris: 100, totalDebrisCollected: 0 },
  });
  state.debris = [makeDebris({ position: { x: 4, y: 0 }, value: 12 })];
  const ctx = createStepContext(PHYSICS, NOOP_AUDIO, []);

  const collected = stepDebris(state, [], 1 / 60, 1 / 60, ctx);

  assert.equal(collected, 12);
  assert.equal(state.player.debris, 112);
  assert.equal(state.player.totalDebrisCollected, 12);
  assert.equal(state.debris.length, 0);
  assert.equal(ctx.effects.length, 1);
  assert.equal(ctx.effects[0].kind, 'pickup');
});

test('debris: spawnDebrisBurst enforces MAX_ACTIVE_DEBRIS cap by dropping oldest', () => {
  const state = createTestState();
  let seq = 1;
  spawnDebrisBurst({
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    count: MAX_ACTIVE_DEBRIS + 10,
    totalValue: 500,
    debrisList: state.debris,
    nextId: () => `db-${seq++}`,
  });

  assert.equal(state.debris.length, MAX_ACTIVE_DEBRIS);
  assert.equal(state.debris[0].id, 'db-11');
});

test('debris: hull_scavenger repairs deterministically when rng returns 0 and skips when rng returns 0.99', () => {
  const stateSuccess = createTestState({
    player: { hull: 60, maxHull: 100, perks: { hull_scavenger: 1 } },
  });
  stateSuccess.debris = [makeDebris({ position: { x: 0, y: 0 }, value: 5 })];
  const ctxHit = createStepContext(PHYSICS, NOOP_AUDIO, [], () => 0);

  stepDebris(stateSuccess, [], 1 / 60, 1 / 60, ctxHit);

  assert.equal(stateSuccess.player.hull, 64);
  assert.equal(stateSuccess.floatingTexts.length, 1);
  assert.equal(stateSuccess.floatingTexts[0].text, '+4 Coque');
  assert.equal(ctxHit.effects[0].color, 0x80ed99);

  const stateMiss = createTestState({
    player: { hull: 60, maxHull: 100, perks: { hull_scavenger: 1 } },
  });
  stateMiss.debris = [makeDebris({ position: { x: 0, y: 0 }, value: 5 })];
  const ctxMiss = createStepContext(PHYSICS, NOOP_AUDIO, [], () => 0.99);

  stepDebris(stateMiss, [], 1 / 60, 1 / 60, ctxMiss);

  assert.equal(stateMiss.player.hull, 60);
  assert.equal(stateMiss.floatingTexts.length, 0);
  assert.equal(ctxMiss.effects[0].color, 0xffd166);
});

test('debris: pieces inside a sun or black hole are consumed', () => {
  const sun = createTestBody({
    id: 'sun-1',
    type: 'sun',
    radius: 40,
    mass: 1000,
    position: { x: 1000, y: 0 },
  });
  const bh = createTestBody({
    id: 'bh-1',
    type: 'black_hole',
    radius: 50,
    mass: 5000,
    position: { x: 2000, y: 0 },
  });
  const state = createTestState();
  state.debris = [
    makeDebris({ id: 'in-sun', position: { x: 1010, y: 0 } }),
    makeDebris({ id: 'in-bh', position: { x: 2020, y: 0 } }),
    makeDebris({ id: 'safe', position: { x: 5000, y: 0 } }),
  ];
  const ctx = createStepContext(PHYSICS, NOOP_AUDIO, []);

  stepDebris(state, [sun, bh], 1 / 60, 1 / 60, ctx);

  assert.equal(state.debris.length, 1);
  assert.equal(state.debris[0].id, 'safe');
});

// ---------------------------------------------------------------------------
// asteroids.ts
// ---------------------------------------------------------------------------

test('asteroids: spawnAsteroidsForGalaxy spawns asteroids orbiting suns and handles empty suns', () => {
  let seq = 1;
  assert.deepEqual(spawnAsteroidsForGalaxy([], PHYSICS, () => `ast-${seq++}`), []);

  const sunA = createTestBody({
    id: 'sun-a',
    type: 'sun',
    radius: 40,
    mass: 50_000,
    position: { x: 2000, y: 0 },
  });
  const sunB = createTestBody({
    id: 'sun-b',
    type: 'sun',
    radius: 50,
    mass: 60_000,
    position: { x: -2000, y: 1500 },
  });
  const planet = createTestBody({
    id: 'pl-1',
    type: 'planet',
    radius: 10,
    mass: 50,
    position: { x: 2300, y: 0 },
  });

  const asteroids = spawnAsteroidsForGalaxy([sunA, sunB, planet], PHYSICS, () => `ast-${seq++}`);
  assert.equal(asteroids.length, 42);

  for (const ast of asteroids) {
    assert.ok(ast.hp > 0);
    assert.ok(ast.vertices.length >= 7);
    const dA = Math.hypot(ast.position.x - sunA.position.x, ast.position.y - sunA.position.y);
    const dB = Math.hypot(ast.position.x - sunB.position.x, ast.position.y - sunB.position.y);
    const nearestDist = Math.min(dA, dB);
    assert.ok(nearestDist >= 239 && nearestDist <= 701, `Unexpected sun orbit distance ${nearestDist}`);
  }
});

test('asteroids: damageAsteroid breaks asteroid into debris and enforces MAX_ACTIVE_DEBRIS cap', () => {
  const state = createTestState({ player: { score: 0, xp: 0 } });
  let seq = 1;
  spawnDebrisBurst({
    x: 500,
    y: 500,
    vx: 0,
    vy: 0,
    count: MAX_ACTIVE_DEBRIS - 1,
    totalValue: 200,
    debrisList: state.debris,
    nextId: () => `pre-${seq++}`,
  });

  const asteroid = makeAsteroid({
    id: 'ast-break',
    position: { x: 100, y: 0 },
    hp: 10,
    maxHp: 10,
    rich: false,
    debrisValue: 18,
  });
  const effects: VisualEffectEvent[] = [];

  const firstHit = damageAsteroid(state, asteroid, 4, effects, NOOP_AUDIO);
  assert.equal(firstHit, false);
  assert.equal(asteroid.hp, 6);
  assert.equal(effects[0].kind, 'hit');

  const broken = damageAsteroid(state, asteroid, 10, effects, NOOP_AUDIO);
  assert.equal(broken, true);
  assert.equal(asteroid.hp, 0);
  assert.equal(state.debris.length, MAX_ACTIVE_DEBRIS);
  assert.ok(state.player.score >= 30);
  assert.ok(state.player.xp >= 12);
  assert.ok(effects.some((e) => e.kind === 'asteroid_break'));
});

test('asteroids: stepAsteroids removes asteroids consumed by a sun', () => {
  const sun = createTestBody({
    id: 'sun-1',
    type: 'sun',
    radius: 40,
    mass: 10_000,
    position: { x: 500, y: 0 },
  });
  const state = createTestState();
  state.asteroids = [
    makeAsteroid({ id: 'swallowed', position: { x: 510, y: 0 }, radius: 10 }),
    makeAsteroid({ id: 'orbiting', position: { x: 1500, y: 0 }, radius: 10 }),
  ];
  const ctx = createStepContext(PHYSICS, NOOP_AUDIO, []);

  stepAsteroids(state, [sun], 1 / 60, ctx);

  assert.equal(state.asteroids.length, 1);
  assert.equal(state.asteroids[0].id, 'orbiting');
});

// ---------------------------------------------------------------------------
// wormholes.ts
// ---------------------------------------------------------------------------

test('wormholes: spawnWormholesForGalaxy creates matched pairs', () => {
  const bh = createTestBody({
    id: 'bh-1',
    type: 'black_hole',
    radius: 50,
    mass: 4_500_000,
  });

  const wormholes = spawnWormholesForGalaxy([bh], PHYSICS);
  assert.equal(wormholes.length, 6);

  const byPair = new Map<string, typeof wormholes>();
  for (const wh of wormholes) {
    const list = byPair.get(wh.pairId) ?? [];
    list.push(wh);
    byPair.set(wh.pairId, list);
  }

  assert.equal(byPair.size, 3);
  for (const [pairId, ends] of byPair.entries()) {
    assert.equal(ends.length, 2, `Pair ${pairId} must have 2 endpoints`);
    assert.notEqual(ends[0].id, ends[1].id);
    assert.equal(ends[0].label, ends[1].label);
  }
});

test('wormholes: stepWormholes teleports player to paired wormhole and sets cooldown to prevent bounce-back', () => {
  const state = createTestState({
    player: {
      position: { x: 4, y: 0 },
      prevPosition: { x: 4, y: 0 },
      velocity: { x: 120, y: 0 },
      wormholeCooldown: 0,
    },
  });
  state.wormholes = [
    {
      id: 'wh-alpha-a',
      pairId: 'alpha',
      label: 'Vortex Alpha',
      position: { x: 0, y: 0 },
      prevPosition: { x: 0, y: 0 },
      velocity: { x: 0, y: 0 },
      radius: 22,
      color: 0x56cfe1,
      phase: 0,
    },
    {
      id: 'wh-alpha-b',
      pairId: 'alpha',
      label: 'Vortex Alpha',
      position: { x: 3000, y: 0 },
      prevPosition: { x: 3000, y: 0 },
      velocity: { x: 0, y: 0 },
      radius: 22,
      color: 0x56cfe1,
      phase: 0,
    },
  ];

  const ctx = createStepContext(PHYSICS, NOOP_AUDIO, []);
  stepWormholes(state, [], 1 / 60, ctx);

  assert.equal(state.player.position.x, 3040);
  assert.equal(state.player.position.y, 0);
  assert.equal(state.player.wormholeCooldown, 3.0);
  assert.equal(ctx.effects.filter((e) => e.kind === 'warp_flash').length, 2);
  assert.equal(state.alerts.length, 1);
  assert.equal(state.floatingTexts.length, 1);

  // Move player onto destination wormhole immediately: cooldown must block bounce-back
  state.player.position.x = 3000;
  state.player.position.y = 0;
  stepWormholes(state, [], 1 / 60, ctx);

  assert.equal(state.player.position.x, 3000);
  assert.equal(state.player.position.y, 0);
});

// ---------------------------------------------------------------------------
// powerups.ts
// ---------------------------------------------------------------------------

test('powerups: picking up repair, overdrive, shield_boost, and relic applies expected effects', () => {
  // 1. repair
  const stateRepair = createTestState({
    player: { hull: 40, maxHull: 100, shield: 20, maxShield: 80 },
  });
  spawnPowerup(stateRepair, 0, 0, 0, 0, 'repair');
  stepPowerups(stateRepair, 1 / 60, 1 / 60, createStepContext(PHYSICS, NOOP_AUDIO, []));
  assert.equal(stateRepair.player.hull, 85);
  assert.equal(stateRepair.player.shield, 55);
  assert.equal(stateRepair.powerups.length, 0);

  // 2. overdrive
  const stateOverdrive = createTestState({ player: { overdriveTimer: 0 } });
  spawnPowerup(stateOverdrive, 0, 0, 0, 0, 'overdrive');
  stepPowerups(stateOverdrive, 1 / 60, 1 / 60, createStepContext(PHYSICS, NOOP_AUDIO, []));
  assert.equal(stateOverdrive.player.overdriveTimer, 10.0);
  assert.equal(stateOverdrive.powerups.length, 0);

  // 3. shield_boost
  const stateShield = createTestState({ player: { shield: 10 } });
  const expectedShield = getMaxShield(stateShield.player) * 1.5;
  spawnPowerup(stateShield, 0, 0, 0, 0, 'shield_boost');
  stepPowerups(stateShield, 1 / 60, 1 / 60, createStepContext(PHYSICS, NOOP_AUDIO, []));
  assert.equal(stateShield.player.shield, expectedShield);
  assert.equal(stateShield.powerups.length, 0);

  // 4. relic (into cargo when space available, else converted to +55 debris)
  const stateRelicCargo = createTestState();
  spawnPowerup(stateRelicCargo, 0, 0, 0, 0, 'relic');
  stepPowerups(stateRelicCargo, 1 / 60, 1 / 60, createStepContext(PHYSICS, NOOP_AUDIO, []));
  assert.equal(stateRelicCargo.player.cargo.relic, 1);

  const stateRelicFull = createTestState({ player: { debris: 100 } });
  stateRelicFull.player.cargo.iridium = getCargoCapacity(stateRelicFull.player);
  spawnPowerup(stateRelicFull, 0, 0, 0, 0, 'relic');
  stepPowerups(stateRelicFull, 1 / 60, 1 / 60, createStepContext(PHYSICS, NOOP_AUDIO, []));
  assert.equal(stateRelicFull.player.cargo.relic, 0);
  assert.equal(stateRelicFull.player.debris, 155);
  assert.equal(stateRelicFull.player.totalDebrisCollected, 55);
});

// ---------------------------------------------------------------------------
// drones.ts
// ---------------------------------------------------------------------------

test('drones: stepPlayerDrones shoots nearby enemy, awards kill rewards, and compacts dead enemy', () => {
  const state = createTestState({
    player: {
      upgrades: {
        thrusters: 0,
        stabilizer: 0,
        overclock: 0,
        caliber: 0,
        magnet: 0,
        shields: 0,
        reactor: 0,
        drones: 1,
        warp_drive: 0,
        emp_nova: 0,
        trajectory_computer: 0,
      },
    },
  });
  const weakEnemy = createEnemy('near-weak', 'swarmer', 'pursuer', 100, 0, 0, 0);
  weakEnemy.hp = 0.5;
  const farEnemy = createEnemy('far-alive', 'interceptor', 'pursuer', 2000, 0, 0, 0);
  farEnemy.hp = 50;
  state.enemies = [weakEnemy, farEnemy];

  const ctx = createStepContext(PHYSICS, NOOP_AUDIO, []);
  stepPlayerDrones(state, 0.35, ctx);

  assert.equal(state.player.drones.length, 1);
  assert.equal(state.player.totalKills, 1);
  assert.ok(state.player.score > 0);
  assert.ok(state.debris.length > 0, 'Lethal drone shot should drop debris');
  assert.equal(state.enemies.length, 1, 'Killed enemy must be compacted out of state.enemies');
  assert.equal(state.enemies[0].id, 'far-alive');
  assert.ok(ctx.effects.some((e) => e.kind === 'hit'));
  assert.ok(ctx.effects.some((e) => e.kind === 'enemy_explode'));
});

// ---------------------------------------------------------------------------
// enemyRewards.ts
// ---------------------------------------------------------------------------

test('enemyRewards: shield_leech restores shield on kill', () => {
  const state = createTestState({
    player: {
      shield: 50,
      maxShield: 80,
      perks: { shield_leech: 2 },
    },
  });
  const enemy = createEnemy('en-leech', 'swarmer', 'pursuer', 20, 0, 0, 0);
  enemy.hp = 0;

  awardEnemyKillRewards(state, enemy, [], NOOP_AUDIO);

  assert.equal(state.player.shield, 66);
});

test('enemyRewards: chain_blast damages nearby enemies and cascades kills without infinite recursion', () => {
  const state = createTestState({
    player: { perks: { chain_blast: 1 } },
  });
  const primary = createEnemy('en-primary', 'interceptor', 'pursuer', 0, 0, 0, 0);
  primary.hp = 0;
  const chainKilled = createEnemy('en-chain-kill', 'swarmer', 'pursuer', 20, 0, 0, 0);
  chainKilled.hp = 2;
  const chainDamaged = createEnemy('en-chain-dmg', 'gunship', 'pursuer', 30, 0, 0, 0);
  chainDamaged.hp = 50;
  const outOfRange = createEnemy('en-far', 'swarmer', 'pursuer', 200, 0, 0, 0);
  outOfRange.hp = 2;

  state.enemies = [primary, chainKilled, chainDamaged, outOfRange];
  const effects: VisualEffectEvent[] = [];

  awardEnemyKillRewards(state, primary, effects, NOOP_AUDIO);

  assert.equal(chainKilled.hp, 0);
  assert.equal(state.player.totalKills, 2);
  assert.ok(chainDamaged.hp < 50 && chainDamaged.hp > 0);
  assert.equal(chainDamaged.alerted, true);
  assert.equal(outOfRange.hp, 2);
});

test('enemyRewards: splitter elite spawns initialized swarmer children', () => {
  const state = createTestState();
  const elite = createEnemy('en-split', 'interceptor', 'pursuer', 40, 40, 0, 0);
  elite.eliteAffix = 'splitter';
  elite.hp = 0;
  state.enemies = [elite];

  awardEnemyKillRewards(state, elite, [], NOOP_AUDIO);

  assert.equal(state.player.eliteKills, 1);
  assert.equal(state.enemies.length, 1 + ENEMY_BALANCE.elites.splitterChildCount);
  for (let i = 1; i < state.enemies.length; i++) {
    assert.equal(state.enemies[i].type, 'swarmer');
    assert.equal(state.enemies[i].role, 'pursuer');
    assert.ok(state.enemies[i].hp > 0);
  }
});
