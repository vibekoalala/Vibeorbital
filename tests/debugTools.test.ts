import assert from 'node:assert/strict';
import test from 'node:test';

import { NOOP_AUDIO } from '../src/core/audio';
import { UPGRADES, getMaxHull, getWarpStats } from '../src/game/catalog';
import {
  debugAddDebris,
  debugClearEnemies,
  debugDockNearest,
  debugHealAll,
  debugMaxUpgrades,
  debugPlacePlayerInOrbit,
  debugSetPlayerLoadout,
  debugSpawnAsteroidAt,
  debugSpawnDebrisAt,
  debugSpawnEnemies,
  debugSpawnEnemyAt,
  debugSpawnPowerUpAt,
  debugTeleport,
  findNearestStation,
} from '../src/game/debugTools';
import { ENEMY_BALANCE, ENEMY_SPECS } from '../src/game/enemyConfig';
import { stepGameWorld, triggerWorldEvent } from '../src/game/gameWorld';
import type { PlayerControlsState } from '../src/game/types';
import { stepVelocityVerlet, type PhysicsConfig } from '../src/simulation/physics';
import {
  createNoopSound,
  createSeededRng,
  createTestBody,
  createTestState,
  createTestStation,
} from './helpers/fixtures';

function neutralControls(): PlayerControlsState {
  return {
    up: false,
    down: false,
    left: false,
    right: false,
    boost: false,
    brake: false,
    firing: false,
    aimWorldX: 0,
    aimWorldY: 0,
  };
}

test('debugDockNearest docks at nearest station even when far and fast', () => {
  const near = createTestStation({ id: 'near', position: { x: 5_000, y: 0 } });
  const far = createTestStation({ id: 'far', position: { x: 90_000, y: 0 } });
  const state = createTestState({
    stations: [far, near],
    player: { position: { x: 0, y: 0 }, velocity: { x: 500, y: 0 } },
  });
  assert.equal(findNearestStation(state)?.id, 'near');
  const fx: never[] = [];
  assert.equal(debugDockNearest(state, [], fx, NOOP_AUDIO), true);
  assert.equal(state.player.dockedStationId, 'near');
  assert.equal(state.shopOpen, true);
});

test('debugAddDebris, teleport, spawn and clear enemies', () => {
  const state = createTestState();
  const before = state.player.debris;
  debugAddDebris(state, 500);
  assert.equal(state.player.debris, before + 500);

  debugTeleport(state, 1234, -567, 3, 4);
  assert.deepEqual(state.player.position, { x: 1234, y: -567 });
  assert.equal(state.player.velocity.x, 3);

  const n = debugSpawnEnemies(state, [createTestBody()], 'gunship', 3, true);
  assert.equal(n, 3);
  assert.equal(state.enemies.length, 3);
  assert.ok(state.enemies.every((e) => e.type === 'gunship' && e.eliteAffix));
  assert.equal(debugClearEnemies(state), 3);
  assert.equal(state.enemies.length, 0);
});

test('debugHealAll and debugMaxUpgrades', () => {
  const state = createTestState();
  state.player.hull = 1;
  debugHealAll(state);
  assert.equal(state.player.hull, state.player.maxHull);
  debugMaxUpgrades(state);
  assert.ok(state.player.upgrades.thrusters > 0);
});

test('stepGameWorld respects StepWorldOptions spawner freeze flags', () => {
  const physics: PhysicsConfig = { G: 100, softening: 4 };
  const sun = createTestBody({
    id: 'sun-helios',
    type: 'sun',
    systemName: 'Helios-1',
    mass: 5000,
    radius: 30,
    position: { x: 0, y: 0 },
  });
  const frozenState = createTestState({
    nextWaveTimer: 0.01,
    nextEventTimer: 0.01,
    waveCount: 1,
    player: { position: { x: 1000, y: 0 } },
  });
  const defaultState = createTestState({
    nextWaveTimer: 0.01,
    nextEventTimer: 0.01,
    waveCount: 1,
    player: { position: { x: 1000, y: 0 } },
  });
  const destroyed = new Set<string>();
  const controls = neutralControls();
  const sound = createNoopSound();

  stepGameWorld(
    frozenState,
    controls,
    [sun],
    destroyed,
    0.05,
    0.05,
    physics,
    sound,
    createSeededRng(101),
    {
      disableWaveSpawning: true,
      disableGuardianSpawning: true,
      disableRandomEvents: true,
    },
  );

  assert.equal(frozenState.waveCount, 1);
  assert.equal(frozenState.enemies.length, 0);
  assert.equal(frozenState.populatedGuardianSystems.size, 0);
  assert.equal(frozenState.nextEventTimer, 0.01);
  assert.equal(frozenState.solarStormTimer, 0);
  assert.equal(frozenState.asteroids.length, 0);

  stepGameWorld(
    defaultState,
    controls,
    [sun],
    destroyed,
    0.05,
    0.05,
    physics,
    sound,
    createSeededRng(101),
  );

  assert.ok(defaultState.waveCount > 1);
  assert.ok(defaultState.populatedGuardianSystems.has('Helios-1'));
  assert.ok(defaultState.nextEventTimer > 10);
});

test('triggerWorldEvent triggers asteroid_rain, elite_squad, and solar_storm', () => {
  const physics: PhysicsConfig = { G: 100, softening: 4 };
  const sun = createTestBody({
    id: 'sun-1',
    type: 'sun',
    mass: 4000,
    radius: 30,
    position: { x: 0, y: 0 },
  });
  const sound = createNoopSound();

  const rainState = createTestState({ player: { position: { x: 600, y: 0 } } });
  triggerWorldEvent(rainState, [sun], physics, 'asteroid_rain', createSeededRng(7));
  assert.equal(rainState.asteroids.length, 4);
  assert.ok(rainState.asteroids.every((a) => a.rich === true));
  assert.equal(rainState.alerts.length, 1);

  const squadState = createTestState({ player: { position: { x: 600, y: 0 } } });
  triggerWorldEvent(squadState, [sun], physics, 'elite_squad', createSeededRng(8));
  assert.equal(squadState.enemies.length, 2);
  assert.ok(squadState.enemies.every((e) => e.role === 'pursuer' && Boolean(e.eliteAffix)));

  const stormState = createTestState({ player: { position: { x: 600, y: 0 } } });
  triggerWorldEvent(stormState, [sun], physics, 'solar_storm', createSeededRng(9));
  assert.equal(stormState.solarStormTimer, 15);
  assert.equal(stormState.alerts.length, 1);

  stepGameWorld(
    stormState,
    neutralControls(),
    [sun],
    new Set(),
    0.5,
    0.5,
    physics,
    sound,
    createSeededRng(9),
    {
      disableWaveSpawning: true,
      disableGuardianSpawning: true,
      disableRandomEvents: true,
    },
  );
  assert.equal(stormState.solarStormTimer, 14.5);
});

test('debugSpawnEnemyAt supports exact fields, elite boss scaling, and guardian anchoring', () => {
  const state = createTestState({ player: { position: { x: 0, y: 0 } } });
  const enemy = debugSpawnEnemyAt(state, {
    type: 'interceptor',
    x: 250,
    y: -120,
    vx: 15,
    vy: -25,
    role: 'pursuer',
    eliteAffix: 'berserk',
    alerted: false,
    sensorClarity: 0.75,
    name: 'Alpha',
    rng: createSeededRng(11),
  });
  assert.deepEqual(enemy.position, { x: 250, y: -120 });
  assert.deepEqual(enemy.velocity, { x: 15, y: -25 });
  assert.equal(enemy.role, 'pursuer');
  assert.equal(enemy.eliteAffix, 'berserk');
  assert.equal(enemy.alerted, false);
  assert.equal(enemy.sensorClarity, 0.75);
  assert.equal(enemy.name, 'Alpha');

  const boss = debugSpawnEnemyAt(state, {
    type: 'boss',
    x: 800,
    y: 0,
    eliteAffix: 'shielded',
    rng: createSeededRng(12),
  });
  assert.equal(boss.eliteAffix, 'shielded');
  assert.ok(boss.hp > ENEMY_SPECS.boss.hp);
  assert.ok(boss.maxHp > ENEMY_SPECS.boss.hp);
  assert.ok(Math.abs(boss.radius - ENEMY_SPECS.boss.radius * ENEMY_BALANCE.elites.radiusMul) < 1e-6);

  const anchorBody = createTestBody({
    id: 'planet-guard',
    type: 'planet',
    mass: 300,
    radius: 20,
    position: { x: 1000, y: 500 },
  });
  const guardian = debugSpawnEnemyAt(state, {
    type: 'gunship',
    x: 1120,
    y: 660,
    role: 'guardian',
    anchorBody,
    rng: createSeededRng(13),
  });
  assert.equal(guardian.anchorBodyId, anchorBody.id);
  assert.ok(Math.abs(guardian.orbitRadius - Math.hypot(120, 160)) < 1e-6);

  const physics: PhysicsConfig = { G: 100, softening: 4 };
  stepGameWorld(
    state,
    neutralControls(),
    [anchorBody],
    new Set(),
    1 / 60,
    1 / 60,
    physics,
    createNoopSound(),
    createSeededRng(14),
    {
      disableWaveSpawning: true,
      disableGuardianSpawning: true,
      disableRandomEvents: true,
    },
  );
  assert.equal(guardian.role, 'guardian');
});

test('debugSpawnAsteroidAt produces exact state and deterministic geometry', () => {
  const s1 = createTestState();
  const s2 = createTestState();

  const normal = debugSpawnAsteroidAt(s1, {
    x: 100,
    y: -50,
    vx: 12,
    vy: -8,
    rich: false,
    rng: createSeededRng(42),
  });
  const rich = debugSpawnAsteroidAt(s1, {
    x: 200,
    y: 75,
    vx: -4,
    vy: 6,
    rich: true,
    rng: createSeededRng(42),
  });
  const normalRepeat = debugSpawnAsteroidAt(s2, {
    x: 100,
    y: -50,
    vx: 12,
    vy: -8,
    rich: false,
    rng: createSeededRng(42),
  });

  assert.deepEqual(normal.position, { x: 100, y: -50 });
  assert.deepEqual(normal.velocity, { x: 12, y: -8 });
  assert.equal(normal.rich, false);
  assert.deepEqual(rich.position, { x: 200, y: 75 });
  assert.deepEqual(rich.velocity, { x: -4, y: 6 });
  assert.equal(rich.rich, true);
  assert.ok(rich.debrisValue > normal.debrisValue);

  assert.deepEqual(normal.vertices, normalRepeat.vertices);
  assert.equal(normal.rotation, normalRepeat.rotation);
  assert.equal(normal.rotSpeed, normalRepeat.rotSpeed);
});

test('debugSpawnPowerUpAt and debugSpawnDebrisAt spawn accurately and are collected on step', () => {
  const state = createTestState({
    player: {
      position: { x: 300, y: -100 },
      hull: 50,
      maxHull: 100,
      debris: 120,
    },
  });

  const powerup = debugSpawnPowerUpAt(state, 'repair', 300, -100, 3, -4);
  assert.equal(powerup.kind, 'repair');
  assert.deepEqual(powerup.position, { x: 300, y: -100 });
  assert.deepEqual(powerup.velocity, { x: 3, y: -4 });

  const debris = debugSpawnDebrisAt(state, 300, -100, 35, -2, 5);
  assert.equal(debris.value, 35);
  assert.deepEqual(debris.position, { x: 300, y: -100 });
  assert.deepEqual(debris.velocity, { x: -2, y: 5 });

  const hullBefore = state.player.hull;
  const debrisBefore = state.player.debris;

  stepGameWorld(
    state,
    neutralControls(),
    [],
    new Set(),
    1 / 60,
    1 / 60,
    { G: 100, softening: 4 },
    createNoopSound(),
    createSeededRng(21),
    {
      disableWaveSpawning: true,
      disableGuardianSpawning: true,
      disableRandomEvents: true,
    },
  );

  assert.equal(state.powerups.length, 0);
  assert.equal(state.debris.length, 0);
  assert.ok(state.player.hull > hullBefore);
  assert.equal(state.player.debris, debrisBefore + 35);
});

test('debugPlacePlayerInOrbit undocks and maintains a stable circular orbit', () => {
  const physics: PhysicsConfig = { G: 100, softening: 4 };
  const sun = createTestBody({
    id: 'sun-orbit',
    type: 'sun',
    mass: 20_000,
    radius: 40,
    position: { x: 500, y: -300 },
  });
  const state = createTestState({
    player: { dockedStationId: 'st-1' },
  });
  const orbitRadius = 300;

  debugPlacePlayerInOrbit(state, sun, physics, orbitRadius, Math.PI / 4, 1);
  assert.equal(state.player.dockedStationId, null);

  const FIXED_DT = 1 / 120;
  const controls = neutralControls();
  const destroyed = new Set<string>();
  const sound = createNoopSound();
  const rng = createSeededRng(33);
  const opts = {
    disableWaveSpawning: true,
    disableGuardianSpawning: true,
    disableRandomEvents: true,
  };

  for (let i = 0; i < 300; i++) {
    stepVelocityVerlet([sun], FIXED_DT, physics);
    stepGameWorld(state, controls, [sun], destroyed, FIXED_DT, FIXED_DT, physics, sound, rng, opts);
    const dist = Math.hypot(
      state.player.position.x - sun.position.x,
      state.player.position.y - sun.position.y,
    );
    assert.ok(
      Math.abs(dist - orbitRadius) <= 2,
      `orbit drifted at tick ${i}: dist=${dist.toFixed(3)}`,
    );
  }
});

test('debugSetPlayerLoadout equips weapons, clamps upgrades/perks, sets gauges, and resets', () => {
  const state = createTestState();
  const pl = state.player;

  debugSetPlayerLoadout(state, {
    weapon: 'rail_lance',
    upgrades: { shields: 3, drones: 2, warp_drive: 4, thrusters: 99 },
    perks: { armor_plating: 2, free_drone: 1 },
  });

  assert.ok(pl.ownedWeapons.includes('rail_lance'));
  assert.equal(pl.equippedWeapon, 'rail_lance');
  assert.equal(pl.upgrades.thrusters, UPGRADES.thrusters.maxLevel);
  assert.equal(pl.drones.length, 3);
  assert.equal(pl.maxHull, getMaxHull(pl));
  assert.equal(pl.warpMaxCooldown, getWarpStats(pl).cooldown);

  const overshield = pl.maxShield + 50;
  debugSetPlayerLoadout(state, {
    hull: 42,
    shield: overshield,
    energy: 17,
    debris: 777,
  });
  assert.equal(pl.hull, 42);
  assert.equal(pl.shield, overshield);
  assert.equal(pl.energy, 17);
  assert.equal(pl.debris, 777);

  debugSetPlayerLoadout(state, { perks: { free_drone: 0 } });
  assert.equal(pl.perks.free_drone, undefined);
  assert.equal(pl.drones.length, 2);

  debugSetPlayerLoadout(state, { resetPerks: true, resetUpgrades: true });
  assert.deepEqual(pl.perks, {});
  assert.equal(pl.upgrades.shields, 0);
  assert.equal(pl.upgrades.drones, 0);
  assert.equal(pl.upgrades.warp_drive, 0);
  assert.equal(pl.upgrades.thrusters, 0);
  assert.equal(pl.drones.length, 0);
});
