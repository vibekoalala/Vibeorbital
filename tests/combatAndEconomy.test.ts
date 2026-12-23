import test from 'node:test';
import assert from 'node:assert/strict';

import type { SoundEngine } from '../src/audio/soundEngine';
import { awardEnemyKillRewards } from '../src/game/anomalies';
import {
  abandonActiveContract,
  createStationMarket,
  executeHyperdriveJump,
  stepContracts,
} from '../src/game/economy';
import { createEnemy, stepEnemies } from '../src/game/enemies';
import { dockAtNearestStation } from '../src/game/gameWorld';
import { getComboMultiplier } from '../src/game/progression';
import { createDefaultShipRunBonuses } from '../src/game/roguelite';
import { createPlayerShip } from '../src/game/ship';
import { spawnStationsForGalaxy } from '../src/game/stations';
import { MAX_PROJECTILES } from '../src/game/weapons';
import { createTrailBuffer, type CelestialBody } from '../src/simulation/body';
import type { VisualEffectEvent } from '../src/simulation/collisions';
import { createGalaxy, DEFAULT_PHYSICS_CONFIG } from '../src/simulation/initialState';
import type { PhysicsConfig } from '../src/simulation/physics';
import type { GameState, PlayerShip, Station } from '../src/game/types';

const PHYSICS: PhysicsConfig = { G: 1000, softening: 1.2 };
const DT = 1 / 120;

const noopSound = {
  playShoot() {},
  playHit() {},
  playExplosion() {},
  playPickup() {},
  playBuy() {},
  playDock() {},
  playWarp() {},
  playEmp() {},
  playSlingshot() {},
  playLevelUp() {},
  playPowerup() {},
  playShieldHit() {},
  playHullHit() {},
  playGameOver() {},
  playDiscovery() {},
  playContractComplete() {},
  playSniperWarn() {},
} as unknown as SoundEngine;

function makeState(): GameState {
  const player: PlayerShip = {
    position: { x: 0, y: 0 },
    prevPosition: { x: 0, y: 0 },
    velocity: { x: 0, y: 0 },
    angle: 0,
    radius: 5,
    invincible: false,
    usedInvincible: false,
    runEndReason: 'none',
    shipClass: 'vanguard',
    bonuses: createDefaultShipRunBonuses('vanguard'),
    gameOver: false,
    survivalTimeSec: 0,
    eliteKills: 0,
    bossKills: 0,
    xp: 0,
    xpToNextLevel: 500,
    level: 1,
    pendingPerkChoices: [],
    pendingPerkDrafts: 0,
    perks: {},
    reactiveEmpCooldown: 0,
    hull: 100,
    maxHull: 100,
    shield: 80,
    maxShield: 80,
    shieldRegenDelayTimer: 0,
    energy: 100,
    maxEnergy: 100,
    damageCooldown: 0,
    warpCooldown: 0,
    warpMaxCooldown: 2.2,
    empCooldown: 0,
    empMaxCooldown: 5.5,
    overdriveTimer: 0,
    wormholeCooldown: 0,
    solarScoopActive: false,
    cargo: { iridium: 0, he3: 0, quantum: 0, relic: 0 },
    drones: [],
    score: 0,
    comboCount: 0,
    comboTimer: 0,
    maxCombo: 0,
    slingshotCount: 0,
    contractsCompleted: 0,
    debris: 100,
    totalDebrisCollected: 0,
    totalKills: 0,
    ownedWeapons: ['pulse_cannon'],
    equippedWeapon: 'pulse_cannon',
    upgrades: {
      thrusters: 0,
      stabilizer: 0,
      overclock: 0,
      caliber: 0,
      magnet: 0,
      shields: 0,
      reactor: 0,
      drones: 0,
    },
    fireCooldown: 0,
    shieldFlashTimer: 0,
    thrustDir: { x: 0, y: 0 },
    localThrust: { x: 0, y: 0 },
    isBoosting: false,
    isBraking: false,
    dockedStationId: null,
    trail: createTrailBuffer(8),
  };

  return {
    player,
    stations: [],
    enemies: [],
    asteroids: [],
    wormholes: [],
    powerups: [],
    projectiles: [],
    debris: [],
    dockingStatus: null,
    shopOpen: false,
    difficulty: 'standard',
    threatLevel: 1,
    perkModalOpen: false,
    nextEventTimer: 60,
    solarStormTimer: 0,
    activeContract: null,
    discoveredSystems: new Set(),
    totalSystemsCount: 2,
    slingshotCooldownByBody: new Map(),
    floatingTexts: [],
    nextFloatingTextId: 1,
    customWaypoint: null,
    pendingShake: 0,
    orbitalStatusLabel: 'Test',
    orbitalLabelElapsed: 0,
    alerts: [],
    nextWaveTimer: 60,
    waveCount: 1,
    nextAlertId: 1,
    nextEntityId: 1,
  };
}

function makeStation(id: string, systemName: string, x = 0, y = 0): Station {
  return {
    id,
    name: `Station ${id}`,
    hostPlanetId: 'p-1',
    systemName,
    specialty: 'tech',
    discovered: false,
    market: createStationMarket('tech'),
    contracts: [],
    orbitRadius: 40,
    orbitAngle: 0,
    orbitSpin: 1,
    position: { x, y },
    prevPosition: { x, y },
    velocity: { x: 0, y: 0 },
    radius: 11,
    rotation: 0,
  };
}

test('reactive_emp triggered during stepEnemies does not corrupt surviving enemies', () => {
  const state = makeState();
  state.player.shield = 5;
  state.player.perks.reactive_emp = 1;
  state.player.reactiveEmpCooldown = 0;

  const rammer = createEnemy('rammer', 'swarmer', 'pursuer', 0, 0, 0, 0);
  rammer.hp = 1;
  rammer.maxHp = 1;

  const survivorA = createEnemy('surv-a', 'interceptor', 'pursuer', 400, 0, 0, 0);
  survivorA.hp = 10;
  survivorA.maxHp = 10;

  const survivorB = createEnemy('surv-b', 'gunship', 'pursuer', 450, 50, 0, 0);
  survivorB.hp = 20;
  survivorB.maxHp = 20;

  state.enemies = [rammer, survivorA, survivorB];

  const effects: VisualEffectEvent[] = [];
  stepEnemies(state, [], DT, DT, PHYSICS, effects, noopSound);

  const ids = state.enemies.map((e) => e.id);
  assert.deepEqual(ids, ['surv-a', 'surv-b']);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(effects.some((fx) => fx.kind === 'emp_nova'));
});

test('stepEnemies does not run newly spawned boss minions in the same tick and caps projectiles', () => {
  const state = makeState();
  const boss = createEnemy('boss-1', 'boss', 'guardian', 200, 0, 0, 0);
  boss.alerted = true;
  boss.minionSpawnCooldown = 0.001;
  boss.fireCooldown = 0.001;

  // Pre-fill projectile list near cap so boss volley triggers cap enforcement.
  for (let i = 0; i < MAX_PROJECTILES - 1; i++) {
    state.projectiles.push({
      id: `old-${i}`,
      owner: 'enemy',
      position: { x: 900, y: 900 },
      prevPosition: { x: 900, y: 900 },
      velocity: { x: 0, y: 0 },
      radius: 2,
      damage: 5,
      gravityScale: 1,
      age: 0,
      maxAge: 5,
      color: 0xff7b29,
      pierceLeft: 1,
      splashRadius: 0,
      homingTurnRate: 0,
      vortexPullRadius: 0,
      bouncesLeft: 0,
      hitEnemyIds: new Set(),
      trail: createTrailBuffer(4),
    });
  }

  state.enemies = [boss];
  const effects: VisualEffectEvent[] = [];
  stepEnemies(state, [], 0.05, 0.05, PHYSICS, effects, noopSound);

  assert.equal(state.enemies.length, 3);
  const minion = state.enemies[1];
  assert.equal(minion.type, 'swarmer');
  assert.equal(minion.prevPosition.x, minion.position.x);
  assert.equal(minion.prevPosition.y, minion.position.y);
  assert.ok(state.projectiles.length <= MAX_PROJECTILES);
});

test('splitter elite spawns fully initialized swarmer children', () => {
  const state = makeState();
  const elite = createEnemy('elite-1', 'interceptor', 'pursuer', 50, 50, 0, 0);
  elite.eliteAffix = 'splitter';
  elite.hp = 0;
  state.enemies = [elite];

  awardEnemyKillRewards(state, elite, [], noopSound);

  assert.equal(state.enemies.length, 3);
  const child = state.enemies[1];
  assert.equal(child.type, 'swarmer');
  assert.equal(typeof child.dodgeCooldown, 'number');
  assert.equal(typeof child.strafePhase, 'number');
  assert.equal(typeof child.fleeTimer, 'number');
});

test('bounty contract cancels if boss crashes, completes with XP if killed, and clears flag on abandon', () => {
  const state = makeState();
  const boss = createEnemy('boss-ct', 'boss', 'guardian', 10, 0, 0, 0);
  boss.isContractTarget = true;
  state.enemies = [boss];
  state.activeContract = {
    id: 'ct-1',
    type: 'bounty',
    title: 'Prime Test',
    description: 'Test',
    reward: 200,
    originStationId: 'st-1',
    targetEnemyId: boss.id,
    bossName: 'Titan',
    scanProgress: 0,
    scanRequired: 0,
    completed: false,
  };

  // Abandon clears isContractTarget
  abandonActiveContract(state);
  assert.equal(boss.isContractTarget, false);
  assert.equal(state.activeContract, null);

  // Crash into a celestial body cancels bounty (does not award reward)
  boss.isContractTarget = true;
  state.activeContract = {
    id: 'ct-2',
    type: 'bounty',
    title: 'Prime Crash',
    description: 'Test',
    reward: 200,
    originStationId: 'st-1',
    targetEnemyId: boss.id,
    bossName: 'Titan',
    scanProgress: 0,
    scanRequired: 0,
    completed: false,
  };
  const sun: CelestialBody = {
    id: 'sun-1',
    name: 'Sun',
    type: 'sun',
    mass: 10_000,
    radius: 30,
    color: 0xffffff,
    position: { x: 10, y: 0 },
    prevPosition: { x: 10, y: 0 },
    velocity: { x: 0, y: 0 },
    acceleration: { x: 0, y: 0 },
    trail: createTrailBuffer(4),
    mergeCount: 0,
    createdAt: 0,
  };
  stepEnemies(state, [sun], DT, DT, PHYSICS, [], noopSound);
  stepContracts(state, [sun], DT, noopSound);
  assert.equal(state.activeContract, null);
  assert.equal(state.player.contractsCompleted, 0);
  assert.equal(state.player.debris, 100);

  // Killed by player marks targetDefeated and awards reward + 90 XP
  const boss2 = createEnemy('boss-ct-2', 'boss', 'guardian', 10, 0, 0, 0);
  boss2.isContractTarget = true;
  state.enemies = [boss2];
  state.activeContract = {
    id: 'ct-3',
    type: 'bounty',
    title: 'Prime Win',
    description: 'Test',
    reward: 200,
    originStationId: 'st-1',
    targetEnemyId: boss2.id,
    bossName: 'Titan',
    scanProgress: 0,
    scanRequired: 0,
    completed: false,
  };
  const xpBefore = state.player.xp;
  boss2.hp = 0;
  awardEnemyKillRewards(state, boss2, [], noopSound);
  assert.equal(state.activeContract.targetDefeated, true);
  stepContracts(state, [], DT, noopSound);
  assert.equal(state.activeContract, null);
  assert.equal(state.player.contractsCompleted, 1);
  assert.equal(state.player.debris, 300);
  assert.ok(state.player.xp >= xpBefore + 90);
});

test('docking and hyperdrive discover sister stations and grant system bonus once', () => {
  const state = makeState();
  const stA = makeStation('a', 'Vega-12', 0, 0);
  const stB = makeStation('b', 'Vega-12', 200, 0);
  const stC = makeStation('c', 'Lyra-22', 900, 0);
  const stD = makeStation('d', 'Lyra-22', 1100, 0);
  state.stations = [stA, stB, stC, stD];

  state.dockingStatus = {
    station: stA,
    distance: 10,
    relSpeed: 5,
    maxDistance: 54,
    maxRelSpeed: 58,
    distanceOk: true,
    speedOk: true,
    canDock: true,
  };
  assert.equal(dockAtNearestStation(state, [], [], noopSound), true);
  assert.equal(stA.discovered, true);
  assert.equal(stB.discovered, true);
  assert.equal(state.player.debris, 120);
  assert.equal(state.player.score, 200);

  assert.equal(executeHyperdriveJump(state, stC, [], noopSound), true);
  assert.equal(stC.discovered, true);
  assert.equal(stD.discovered, true);
  // -15 hyperdrive cost + 20 discovery bonus = +5
  assert.equal(state.player.debris, 125);
  assert.equal(state.player.score, 400);
});

test('getComboMultiplier follows expected tier progression', () => {
  assert.equal(getComboMultiplier(0), 1);
  assert.equal(getComboMultiplier(1), 1);
  assert.equal(getComboMultiplier(2), 1);
  assert.equal(getComboMultiplier(3), 1.25);
  assert.equal(getComboMultiplier(5), 1.5);
  assert.equal(getComboMultiplier(20), 3);
});

test('frontier starter station and player ship spawn at the galaxy rim near an outer solar system', () => {
  const bodies = createGalaxy({ targetObjectCount: 160, physics: DEFAULT_PHYSICS_CONFIG });
  const { starterPlanet, starterStation } = spawnStationsForGalaxy(bodies, DEFAULT_PHYSICS_CONFIG);
  assert.equal(starterPlanet, null);
  assert.ok(starterStation);

  const player = createPlayerShip(
    starterPlanet,
    starterStation,
    bodies,
    DEFAULT_PHYSICS_CONFIG,
  );

  const suns = bodies.filter((b) => b.type === 'sun');
  assert.ok(suns.length > 0);

  let nearestSunDist = Infinity;
  for (const sun of suns) {
    const d = Math.hypot(
      player.position.x - sun.position.x,
      player.position.y - sun.position.y,
    );
    if (d < nearestSunDist) nearestSunDist = d;
  }

  let nearestBodyDist = Infinity;
  for (const b of bodies) {
    if (b.type === 'black_hole') continue;
    const d = Math.hypot(
      player.position.x - b.position.x,
      player.position.y - b.position.y,
    );
    if (d < nearestBodyDist) nearestBodyDist = d;
  }

  const distFromCenter = Math.hypot(player.position.x, player.position.y);
  const maxSunR = Math.max(...suns.map((s) => Math.hypot(s.position.x, s.position.y)));

  // Still on the outer edge of the galaxy
  assert.ok(
    distFromCenter >= maxSunR - 4_000,
    `Expected frontier spawn near galaxy rim (r=${distFromCenter.toFixed(0)}, maxSunR=${maxSunR.toFixed(0)})`,
  );
  // Close to an outer solar system without colliding with any celestial body
  assert.ok(
    nearestSunDist <= 2_100,
    `Expected spawn closer to a solar system (nearestSunDist=${nearestSunDist.toFixed(0)})`,
  );
  assert.ok(
    nearestBodyDist >= 250,
    `Expected safe clearance from celestial bodies (nearestBodyDist=${nearestBodyDist.toFixed(0)})`,
  );
});
