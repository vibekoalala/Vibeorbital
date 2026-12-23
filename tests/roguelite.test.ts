import test from 'node:test';
import assert from 'node:assert/strict';

import type { SoundEngine } from '../src/audio/soundEngine';
import { hasSolarTrajectoryPrediction } from '../src/game/catalog';
import {
  computeRunShardBreakdown,
  computeShipRunBonuses,
  createDefaultShipRunBonuses,
  grantPlayerXp,
  loadMetaProfile,
  PERK_ORDER,
  PERKS,
  rollPerkChoices,
  selectPerkChoice,
  SHIP_CLASSES,
  type MetaProfile,
} from '../src/game/roguelite';
import type { GameState, PlayerShip } from '../src/game/types';
import { createTrailBuffer } from '../src/simulation/body';

const noopSound = {
  playLevelUp() {},
  playPowerup() {},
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
    xpToNextLevel: 50,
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
    debris: 0,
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
    discoveredSystems: new Set(['Sol-10']),
    totalSystemsCount: 1,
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

function makeProfile(): MetaProfile {
  return {
    quantumShards: 0,
    totalShardsEarned: 0,
    unlockedShips: ['vanguard'],
    selectedShip: 'vanguard',
    selectedDifficulty: 'standard',
    metaUpgrades: {
      meta_hull: 0,
      meta_energy: 0,
      meta_thrust: 0,
      meta_weapon: 0,
      meta_starting_debris: 0,
      meta_loot: 0,
      meta_cooldowns: 0,
      meta_shards: 0,
    },
    runsPlayed: 0,
    extractionsCount: 0,
    bestScore: 0,
    bestKills: 0,
    bestSurvivalSec: 0,
    bestSystems: 0,
    totalLifetimeKills: 0,
    totalBossKills: 0,
    muted: false,
  };
}

test('multi-level-up queues one perk draft per level gained', () => {
  const state = makeState();
  // Level 1 -> 2 costs 50, 2 -> 3 costs round(50*1.32+25)=91, 3 -> 4 costs round(91*1.32+25)=145
  grantPlayerXp(state, 50 + 91 + 145, noopSound);

  assert.equal(state.player.level, 4);
  assert.equal(state.player.pendingPerkDrafts, 3);
  assert.equal(state.perkModalOpen, true);
  assert.equal(state.player.pendingPerkChoices.length, 3);

  const picked1 = state.player.pendingPerkChoices[0];
  assert.equal(selectPerkChoice(state, picked1, noopSound), true);
  assert.equal(state.player.pendingPerkDrafts, 2);
  assert.equal(state.perkModalOpen, true);
  assert.equal(state.player.pendingPerkChoices.length, 3);

  const picked2 = state.player.pendingPerkChoices[0];
  assert.equal(selectPerkChoice(state, picked2, noopSound), true);
  assert.equal(state.player.pendingPerkDrafts, 1);
  assert.equal(state.perkModalOpen, true);

  const picked3 = state.player.pendingPerkChoices[0];
  assert.equal(selectPerkChoice(state, picked3, noopSound), true);
  assert.equal(state.player.pendingPerkDrafts, 0);
  assert.equal(state.perkModalOpen, false);
  assert.equal(state.player.pendingPerkChoices.length, 0);
});

test('queued perk drafts clear gracefully when all perks are maxed', () => {
  const state = makeState();
  for (const id of PERK_ORDER) {
    state.player.perks[id] = PERKS[id].maxStacks;
  }
  grantPlayerXp(state, 500, noopSound);
  assert.equal(state.player.pendingPerkDrafts, 0);
  assert.equal(state.perkModalOpen, false);
  assert.equal(state.player.pendingPerkChoices.length, 0);
});

test('armor_plating increases both maxHull and current hull by 35', () => {
  const state = makeState();
  state.player.hull = 60;
  state.player.pendingPerkDrafts = 1;
  state.player.pendingPerkChoices = ['armor_plating'];
  state.perkModalOpen = true;

  assert.equal(selectPerkChoice(state, 'armor_plating', noopSound), true);
  assert.equal(state.player.maxHull, 135);
  assert.equal(state.player.hull, 95);
});

test('computeRunShardBreakdown returns zero for invincible runs and applies 1.25x on extraction', () => {
  const state = makeState();
  const profile = makeProfile();
  state.player.survivalTimeSec = 100;
  state.player.totalKills = 10;

  const base = computeRunShardBreakdown(state, profile, false);
  const extracted = computeRunShardBreakdown(state, profile, true);
  assert.ok(base.totalShards > 0);
  assert.ok(extracted.totalShards > base.totalShards);
  assert.equal(extracted.extractionMul, 1.25);

  state.player.usedInvincible = true;
  const sandbox = computeRunShardBreakdown(state, profile, true);
  assert.equal(sandbox.sandboxZero, true);
  assert.equal(sandbox.totalShards, 0);
});

test('computeRunShardBreakdown ignores survival time completely (anti-AFK)', () => {
  const state = makeState();
  const profile = makeProfile();
  state.discoveredSystems = new Set();
  state.player.totalKills = 0;
  state.player.eliteKills = 0;
  state.player.bossKills = 0;
  state.player.contractsCompleted = 0;
  state.player.survivalTimeSec = 3600;

  const idle = computeRunShardBreakdown(state, profile, false);
  assert.equal(idle.totalShards, 0);

  state.player.totalKills = 10;
  state.discoveredSystems = new Set(['Sol-1']);
  state.player.survivalTimeSec = 5;
  const shortRun = computeRunShardBreakdown(state, profile, false);
  state.player.survivalTimeSec = 1800;
  const longRun = computeRunShardBreakdown(state, profile, false);
  assert.equal(shortRun.totalShards, longRun.totalShards);
  assert.equal(shortRun.killShards, longRun.killShards);
  assert.equal(shortRun.objectiveShards, longRun.objectiveShards);
});

test('ship starting abilities match specialization', () => {
  assert.equal(SHIP_CLASSES.vanguard.startingWarpLevel, 0);
  assert.equal(SHIP_CLASSES.vanguard.startingEmpLevel, 0);
  assert.equal(SHIP_CLASSES.bastion.startingWarpLevel, 0);
  assert.equal(SHIP_CLASSES.bastion.startingEmpLevel, 0);
  assert.equal(SHIP_CLASSES.phantom.startingWarpLevel, 1);
  assert.equal(SHIP_CLASSES.phantom.startingEmpLevel, 0);
  assert.equal(SHIP_CLASSES.archon.startingWarpLevel, 0);
  assert.equal(SHIP_CLASSES.archon.startingEmpLevel, 1);

  const profile = makeProfile();
  const phantomBonuses = computeShipRunBonuses(profile, 'phantom');
  assert.equal(phantomBonuses.startingWarpLevel, 1);
  assert.equal(phantomBonuses.startingEmpLevel, 0);

  const archonBonuses = computeShipRunBonuses(profile, 'archon');
  assert.equal(archonBonuses.startingWarpLevel, 0);
  assert.equal(archonBonuses.startingEmpLevel, 1);
  assert.ok(typeof loadMetaProfile === 'function');
});

test('ability perks are gated behind unlocked abilities and orbital_computer enables solar prediction', () => {
  const state = makeState();
  // Leave only warp_shock, reactive_emp, and orbital_computer unmaxed.
  for (const id of PERK_ORDER) {
    if (id !== 'warp_shock' && id !== 'reactive_emp' && id !== 'orbital_computer') {
      state.player.perks[id] = PERKS[id].maxStacks;
    }
  }

  // Without warp_drive or emp_nova, only orbital_computer should be rollable.
  const lockedChoices = rollPerkChoices(state.player, 3);
  assert.deepEqual(lockedChoices, ['orbital_computer']);

  // Unlocking warp_drive adds warp_shock.
  state.player.upgrades.warp_drive = 1;
  const warpChoices = rollPerkChoices(state.player, 3);
  assert.ok(warpChoices.includes('warp_shock'));
  assert.ok(warpChoices.includes('orbital_computer'));
  assert.equal(warpChoices.includes('reactive_emp'), false);

  // Unlocking emp_nova adds reactive_emp.
  state.player.upgrades.emp_nova = 1;
  const allChoices = rollPerkChoices(state.player, 3);
  assert.ok(allChoices.includes('warp_shock'));
  assert.ok(allChoices.includes('reactive_emp'));
  assert.ok(allChoices.includes('orbital_computer'));

  // Selecting orbital_computer enables solar trajectory prediction.
  assert.equal(hasSolarTrajectoryPrediction(state.player), false);
  state.player.pendingPerkDrafts = 1;
  state.player.pendingPerkChoices = ['orbital_computer'];
  state.perkModalOpen = true;
  assert.equal(selectPerkChoice(state, 'orbital_computer', noopSound), true);
  assert.equal(hasSolarTrajectoryPrediction(state.player), true);
});
