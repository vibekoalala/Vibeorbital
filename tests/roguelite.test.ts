import test from 'node:test';
import assert from 'node:assert/strict';

import type { SoundEngine } from '../src/audio/soundEngine';
import {
  computeRunShardBreakdown,
  createDefaultShipRunBonuses,
  grantPlayerXp,
  PERK_ORDER,
  PERKS,
  selectPerkChoice,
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
