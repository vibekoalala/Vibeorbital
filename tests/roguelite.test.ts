import test from 'node:test';
import assert from 'node:assert/strict';

import { hasSolarTrajectoryPrediction } from '../src/game/catalog';
import {
  computeRunShardBreakdown,
  computeShipRunBonuses,
  loadMetaProfile,
} from '../src/game/metaProfile';
import { grantPlayerXp, rollPerkChoices, selectPerkChoice } from '../src/game/perks';
import { PERK_ORDER, PERKS, SHIP_CLASSES } from '../src/game/rogueliteConfig';
import {
  createNoopSound,
  createTestProfile,
  createTestState,
} from './helpers/fixtures';

const noopSound = createNoopSound();
const makeState = () =>
  createTestState({
    discoveredSystems: new Set(['Sol-10']),
    totalSystemsCount: 1,
    player: {
      xpToNextLevel: 50,
      debris: 0,
    },
  });
const makeProfile = () => createTestProfile();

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

test('targeted_ricochet perk is gated behind acquiring ricochet', () => {
  const state = makeState();
  for (const id of PERK_ORDER) {
    if (id !== 'ricochet' && id !== 'targeted_ricochet') {
      state.player.perks[id] = PERKS[id].maxStacks;
    }
  }

  const beforeRicochet = rollPerkChoices(state.player, 3);
  assert.deepEqual(beforeRicochet, ['ricochet']);

  state.player.perks.ricochet = 1;
  const afterRicochet = rollPerkChoices(state.player, 3);
  assert.ok(afterRicochet.includes('ricochet'));
  assert.ok(afterRicochet.includes('targeted_ricochet'));
});
