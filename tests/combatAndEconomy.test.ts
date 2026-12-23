import test from 'node:test';
import assert from 'node:assert/strict';

import type { SoundEngine } from '../src/audio/soundEngine';
import { awardEnemyKillRewards } from '../src/game/anomalies';
import {
  getEmpStats,
  getTrajectoryPredictionDuration,
  getWarpStats,
  UPGRADE_ORDER,
  WEAPON_ORDER,
} from '../src/game/catalog';
import {
  abandonActiveContract,
  createStationMarket,
  executeHyperdriveJump,
  generateContractsForStation,
  getHyperdriveTargets,
  SPECIALTY_ORDER,
  STATION_SPECIALTIES,
  stepContracts,
} from '../src/game/economy';
import { createEnemy, stepEnemies } from '../src/game/enemies';
import {
  buyOrEquipWeapon,
  buyUpgrade,
  dockAtNearestStation,
  undockFromStation,
} from '../src/game/gameWorld';
import { getComboMultiplier } from '../src/game/progression';
import { createDefaultShipRunBonuses } from '../src/game/roguelite';
import {
  createPlayerShip,
  stepPlayerShip,
  tryTriggerEmpNova,
  tryTriggerWarpDash,
} from '../src/game/ship';
import { spawnStationsForGalaxy, stepStations } from '../src/game/stations';
import { MAX_PROJECTILES } from '../src/game/weapons';
import { createTrailBuffer, type CelestialBody } from '../src/simulation/body';
import type { VisualEffectEvent } from '../src/simulation/collisions';
import { createGalaxy, DEFAULT_PHYSICS_CONFIG } from '../src/simulation/initialState';
import { stepVelocityVerlet, type PhysicsConfig } from '../src/simulation/physics';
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
      warp_drive: 0,
      emp_nova: 0,
      trajectory_computer: 0,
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

test('repeated dock and undock preserves exact ship position, velocity, and angle', () => {
  const state = makeState();
  const st = makeStation('starter', 'Vega-12', 100, -50);
  st.velocity = { x: 42.5, y: -18.25 };
  state.stations = [st];

  const initialPos = { x: 123.75, y: -31.5 };
  const initialPrevPos = { x: 123.2, y: -31.8 };
  const initialVel = { x: 47.1, y: -15.9 };
  const initialAngle = 1.234;

  state.player.position = { ...initialPos };
  state.player.prevPosition = { ...initialPrevPos };
  state.player.velocity = { ...initialVel };
  state.player.angle = initialAngle;

  for (let i = 0; i < 4; i++) {
    state.dockingStatus = {
      station: st,
      distance: Math.hypot(
        state.player.position.x - st.position.x,
        state.player.position.y - st.position.y,
      ),
      relSpeed: Math.hypot(
        state.player.velocity.x - st.velocity.x,
        state.player.velocity.y - st.velocity.y,
      ),
      maxDistance: 54,
      maxRelSpeed: 58,
      distanceOk: true,
      speedOk: true,
      canDock: true,
    };

    assert.equal(dockAtNearestStation(state, [], [], noopSound), true);
    assert.deepEqual(state.player.position, initialPos);
    assert.deepEqual(state.player.prevPosition, initialPrevPos);
    assert.deepEqual(state.player.velocity, initialVel);
    assert.equal(state.player.angle, initialAngle);

    undockFromStation(state);
    assert.equal(state.player.dockedStationId, null);
    assert.equal(state.player.dockedState, null);
    assert.deepEqual(state.player.position, initialPos);
    assert.deepEqual(state.player.prevPosition, initialPrevPos);
    assert.deepEqual(state.player.velocity, initialVel);
    assert.equal(state.player.angle, initialAngle);
  }
});

test('stepPlayerShip while docked keeps exact relative offset if station moves', () => {
  const state = makeState();
  const st = makeStation('starter', 'Vega-12', 100, -50);
  st.velocity = { x: 20, y: -10 };
  state.stations = [st];

  state.player.position = { x: 118, y: -38 };
  state.player.prevPosition = { x: 117.5, y: -38.2 };
  state.player.velocity = { x: 23, y: -8 };
  state.player.angle = -0.75;

  state.dockingStatus = {
    station: st,
    distance: Math.hypot(18, 12),
    relSpeed: Math.hypot(3, 2),
    maxDistance: 54,
    maxRelSpeed: 58,
    distanceOk: true,
    speedOk: true,
    canDock: true,
  };

  assert.equal(dockAtNearestStation(state, [], [], noopSound), true);

  // Simulate station moving while docked
  st.position.x += 12;
  st.position.y -= 5;
  st.velocity.x += 1.5;
  st.velocity.y -= 0.5;

  stepPlayerShip(
    state,
    {
      up: true,
      down: false,
      left: false,
      right: false,
      boost: true,
      brake: false,
      firing: false,
      aimWorldX: 500,
      aimWorldY: 500,
    },
    [],
    state.stations,
    DT,
    DT,
    PHYSICS,
    [],
    noopSound,
  );

  assert.equal(state.player.position.x, 130);
  assert.equal(state.player.position.y, -43);
  assert.equal(state.player.velocity.x, 24.5);
  assert.equal(state.player.velocity.y, -8.5);
  assert.equal(state.player.angle, -0.75);

  undockFromStation(state);
  assert.equal(state.player.position.x, 130);
  assert.equal(state.player.position.y, -43);
  assert.equal(state.player.velocity.x, 24.5);
  assert.equal(state.player.velocity.y, -8.5);
  assert.equal(state.player.angle, -0.75);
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

  // Player spawns at rest relative to the frontier starter station
  const relSpeed = Math.hypot(
    player.velocity.x - starterStation.velocity.x,
    player.velocity.y - starterStation.velocity.y,
  );
  assert.ok(
    relSpeed < 1e-6,
    `Expected player to match starterStation velocity (relSpeed=${relSpeed.toFixed(3)})`,
  );
});

test('frontier starter station stays bound to the galaxy over several minutes of simulation', () => {
  const bodies = createGalaxy({ targetObjectCount: 90, physics: DEFAULT_PHYSICS_CONFIG });
  const { stations, starterStation } = spawnStationsForGalaxy(bodies, DEFAULT_PHYSICS_CONFIG);
  assert.ok(starterStation);

  const bh = bodies.find((b) => b.type === 'black_hole')!;
  const initialR = Math.hypot(
    starterStation.position.x - bh.position.x,
    starterStation.position.y - bh.position.y,
  );

  // Simulate 5 minutes (300 s) of N-body + station motion
  const stepDt = 0.1;
  const steps = 3000;
  const destroyed = new Set<string>();
  const effects: VisualEffectEvent[] = [];
  for (let i = 0; i < steps; i++) {
    stepVelocityVerlet(bodies, stepDt, DEFAULT_PHYSICS_CONFIG);
    stepStations(stations, bodies, stepDt, DEFAULT_PHYSICS_CONFIG, destroyed, effects);
  }

  assert.ok(
    stations.includes(starterStation),
    'Starter station should survive 5 minutes of orbital motion',
  );

  const finalR = Math.hypot(
    starterStation.position.x - bh.position.x,
    starterStation.position.y - bh.position.y,
  );
  const maxSunR = Math.max(
    ...bodies
      .filter((b) => b.type === 'sun')
      .map((s) => Math.hypot(s.position.x - bh.position.x, s.position.y - bh.position.y)),
  );
  assert.ok(
    finalR <= maxSunR + 3_000,
    `Starter station escaped the galaxy (initialR=${initialR.toFixed(0)}, finalR=${finalR.toFixed(0)}, maxSunR=${maxSunR.toFixed(0)})`,
  );
});

test('warp and emp abilities require unlocking and scale with station upgrades', () => {
  const state = makeState();
  state.player.energy = 100;

  assert.equal(tryTriggerWarpDash(state, 200, 0, [], [], noopSound), false);
  assert.equal(tryTriggerEmpNova(state, [], noopSound), false);

  state.player.upgrades.warp_drive = 1;
  state.player.upgrades.emp_nova = 1;
  const w1 = getWarpStats(state.player);
  const e1 = getEmpStats(state.player);

  assert.equal(tryTriggerWarpDash(state, 200, 0, [], [], noopSound), true);
  assert.equal(tryTriggerEmpNova(state, [], noopSound), true);

  state.player.upgrades.warp_drive = 5;
  state.player.upgrades.emp_nova = 5;
  const w5 = getWarpStats(state.player);
  const e5 = getEmpStats(state.player);
  assert.ok(w5.cooldown < w1.cooldown);
  assert.ok(w5.energyCost < w1.energyCost);
  assert.ok(w5.maxDist > w1.maxDist);
  assert.ok(e5.cooldown < e1.cooldown);
  assert.ok(e5.energyCost < e1.energyCost);
  assert.ok(e5.radius > e1.radius);
  assert.ok(e5.damage > e1.damage);
});

test('getTrajectoryPredictionDuration scales from 2 s to 12 s', () => {
  const state = makeState();
  assert.equal(getTrajectoryPredictionDuration(state.player), 2.0);
  state.player.upgrades.trajectory_computer = 3;
  assert.equal(getTrajectoryPredictionDuration(state.player), 8.0);
  state.player.upgrades.trajectory_computer = 5;
  assert.equal(getTrajectoryPredictionDuration(state.player), 12.0);
});

test('station specialties define coherent subsets covering all weapons and upgrades', () => {
  const coveredWeapons = new Set<string>();
  const coveredUpgrades = new Set<string>();
  for (const specId of SPECIALTY_ORDER) {
    const meta = STATION_SPECIALTIES[specId];
    for (const w of meta.weapons) coveredWeapons.add(w);
    for (const u of meta.upgrades) coveredUpgrades.add(u);
  }
  for (const w of WEAPON_ORDER) {
    assert.ok(coveredWeapons.has(w), `Weapon ${w} must be sold by at least one specialty`);
  }
  for (const u of UPGRADE_ORDER) {
    assert.ok(coveredUpgrades.has(u), `Upgrade ${u} must be sold by at least one specialty`);
  }

  const state = makeState();
  state.player.debris = 1000;
  const mining = makeStation('m1', 'Sol-A', 0, 0);
  mining.specialty = 'mining';
  state.stations = [mining];
  state.player.dockedStationId = mining.id;

  // singularity_cannon and emp_nova are not stocked at a mining colony
  assert.equal(buyOrEquipWeapon(state, 'singularity_cannon', noopSound), false);
  assert.equal(buyUpgrade(state, 'emp_nova', noopSound), false);
  // grav_mortar and magnet are stocked at a mining colony
  assert.equal(buyOrEquipWeapon(state, 'grav_mortar', noopSound), true);
  assert.equal(buyUpgrade(state, 'magnet', noopSound), true);
});

test('contracts target other systems and Hyperdrive blocks direct jump into active contract system', () => {
  const bodies = createGalaxy({ targetObjectCount: 160, physics: DEFAULT_PHYSICS_CONFIG });
  const { stations } = spawnStationsForGalaxy(bodies, DEFAULT_PHYSICS_CONFIG);
  const origin = stations.find((s) => s.systemName !== '')!;
  assert.ok(origin);

  let seq = 1;
  const contracts = generateContractsForStation(origin, stations, bodies, () => `ct-${seq++}`);
  assert.ok(contracts.length >= 2);
  for (const c of contracts) {
    assert.notEqual(
      c.targetSystemName,
      origin.systemName,
      `Contract ${c.title} should not target the origin station's own system`,
    );
    assert.ok(c.reward > 0);
    assert.ok(c.distanceTier === 'near' || c.distanceTier === 'relay' || c.distanceTier === 'deep');
  }

  const state = makeState();
  const stA = makeStation('a', 'Sys-A', 0, 0);
  const stB = makeStation('b', 'Sys-B', 5000, 0);
  const stC = makeStation('c', 'Sys-C', 9000, 0);
  stA.discovered = true;
  stB.discovered = true;
  stC.discovered = true;
  state.stations = [stA, stB, stC];
  state.activeContract = {
    id: 'ct-block',
    type: 'delivery',
    title: 'Courrier B',
    description: 'Livraison',
    reward: 200,
    originStationId: stA.id,
    targetStationId: stB.id,
    targetStationName: stB.name,
    targetSystemName: 'Sys-B',
    distanceTier: 'near',
    effectiveTravelDist: 5000,
    scanProgress: 0,
    scanRequired: 0,
    completed: false,
  };

  const targets = getHyperdriveTargets(state, stA);
  const targetB = targets.find((t) => t.station.id === stB.id);
  const targetC = targets.find((t) => t.station.id === stC.id);
  assert.ok(targetB && targetB.blockedReason !== null);
  assert.ok(targetC && targetC.blockedReason === null);

  assert.equal(executeHyperdriveJump(state, stB, [], noopSound), false);
  assert.equal(executeHyperdriveJump(state, stC, [], noopSound), true);
});

test('alerted swarmer pursuing the player fires a low-damage projectile', () => {
  const state = makeState();
  const swarmer = createEnemy('sw-1', 'swarmer', 'pursuer', 180, 0, 0, 0);
  swarmer.alerted = true;
  swarmer.fireCooldown = 0.01;
  state.enemies = [swarmer];

  stepEnemies(state, [], 0.05, 0.05, PHYSICS, [], noopSound);

  assert.equal(state.projectiles.length, 1);
  assert.equal(state.projectiles[0].owner, 'enemy');
  assert.equal(state.projectiles[0].damage, 3);
});

test('offered relay contracts expose their neighboring mission relay in Hyperdrive and generic relay skips adjacent station', () => {
  const state = makeState();
  const origin = makeStation('origin', '', 0, 0);
  origin.discovered = true;
  const adjacent = makeStation('adj', 'Veum-41', 1_500, 0);
  adjacent.discovered = false;
  const mid = makeStation('mid', 'Lyra-12', 14_000, 0);
  mid.discovered = false;
  const missionRelay = makeStation('mrel', 'Cygni-9', 26_000, 12_000);
  missionRelay.discovered = false;
  const target = makeStation('tgt', 'Siria-43', 28_000, 14_000);
  target.discovered = false;

  origin.contracts = [
    {
      id: 'ct-rel',
      type: 'delivery',
      title: 'Courrier Siria',
      description: 'Livraison',
      reward: 350,
      originStationId: origin.id,
      targetStationId: target.id,
      targetStationName: target.name,
      targetSystemName: 'Siria-43',
      distanceTier: 'relay',
      effectiveTravelDist: 2_828,
      recommendedRelayStationId: missionRelay.id,
      scanProgress: 0,
      scanRequired: 0,
      completed: false,
    },
  ];
  state.stations = [origin, adjacent, mid, missionRelay, target];

  const targets = getHyperdriveTargets(state, origin);
  const exposedMissionRelay = targets.find((t) => t.station.id === missionRelay.id);
  assert.ok(exposedMissionRelay, 'Expected recommended mission relay to appear before accepting contract');
  assert.equal(exposedMissionRelay.kind, 'mission_relay');
  assert.equal(exposedMissionRelay.relayForSystem, 'Siria-43');
  assert.equal(exposedMissionRelay.blockedReason, null);

  const genericRelay = targets.find((t) => t.kind === 'relay');
  assert.ok(genericRelay, 'Expected a generic long-range relay');
  assert.notEqual(
    genericRelay.station.id,
    adjacent.id,
    'Long-range relay should skip adjacent station (< 5 000 u) when farther stations exist',
  );
  assert.ok(genericRelay.distance >= 5_000);
});

test('generated near contracts pick closer targets than deep contracts in a full galaxy', () => {
  const bodies = createGalaxy({ targetObjectCount: 160, physics: DEFAULT_PHYSICS_CONFIG });
  const { stations } = spawnStationsForGalaxy(bodies, DEFAULT_PHYSICS_CONFIG);
  const origin = stations.find((s) => s.systemName === '') ?? stations[0];
  let seq = 1;
  const contracts = generateContractsForStation(origin, stations, bodies, () => `ct-${seq++}`);
  const near = contracts.find((c) => c.distanceTier === 'near');
  const deep = contracts.find((c) => c.distanceTier === 'deep');
  if (near && deep && near.effectiveTravelDist !== undefined && deep.effectiveTravelDist !== undefined) {
    assert.ok(
      near.effectiveTravelDist <= deep.effectiveTravelDist,
      `Expected near (${near.effectiveTravelDist}) <= deep (${deep.effectiveTravelDist})`,
    );
  }
});
