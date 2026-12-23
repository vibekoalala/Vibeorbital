import assert from 'node:assert/strict';
import test from 'node:test';
import { checkMidRunRecords, finalizeRunRewardsAndRecords } from '../src/app/runRecords.ts';
import {
  SoundEngine,
  WEAPON_SOUND_CUES,
  computeComboPitchMultiplier,
  computeDistanceAttenuation,
} from '../src/audio/soundEngine.ts';
import { loadMetaProfile, type StorageLike } from '../src/game/metaProfile.ts';
import { formatDuration, formatInt, formatMultiplier } from '../src/ui/format.ts';
import { createTestProfile, createTestState } from './helpers/fixtures.ts';

function createMemoryStorage(): StorageLike {
  const data = new Map<string, string>();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
}

test('format helpers format integers, durations, and multipliers cleanly', () => {
  assert.equal(formatInt(0), '0');
  assert.equal(formatInt(1234.6), '1 235');
  assert.equal(formatInt(1000000), '1 000 000');

  assert.equal(formatDuration(-5), '0 s');
  assert.equal(formatDuration(42.9), '42 s');
  assert.equal(formatDuration(60), '1m 00s');
  assert.equal(formatDuration(125), '2m 05s');

  assert.equal(formatMultiplier(1), '1');
  assert.equal(formatMultiplier(1.5), '1.5');
  assert.equal(formatMultiplier(1.254), '1.25');
});

test('audio pure helpers compute distance attenuation and combo pitch multiplier', () => {
  assert.equal(computeDistanceAttenuation(0, 1800), 1);
  assert.equal(computeDistanceAttenuation(-200, 1800), 1);
  assert.ok(Math.abs(computeDistanceAttenuation(1800, 1800) - 0.5) < 1e-9);
  assert.ok(Math.abs(computeDistanceAttenuation(3600, 1800) - 1 / 3) < 1e-9);

  assert.equal(computeComboPitchMultiplier(0), 1);
  assert.equal(computeComboPitchMultiplier(-3), 1);
  assert.equal(computeComboPitchMultiplier(12), 2);
  assert.equal(computeComboPitchMultiplier(25), 2);
  assert.ok(Math.abs(computeComboPitchMultiplier(6) - Math.SQRT2) < 1e-9);
});

test('SoundEngine mute state, cue table, and throttling work without Web Audio in Node', () => {
  let nowMs = 1000;
  const sound = new SoundEngine(false, () => nowMs);

  assert.equal(sound.isMuted(), false);
  assert.equal(sound.toggleMute(), true);
  assert.equal(sound.isMuted(), true);
  assert.equal(sound.canPlayCue('hit', 50), false);

  sound.setMuted(false);
  assert.equal(sound.isMuted(), false);

  // Throttling with injected clock
  assert.equal(sound.canPlayCue('hit', 50), true);
  nowMs += 30;
  assert.equal(sound.canPlayCue('hit', 50), false);
  // Independent cue key is not blocked by 'hit'
  assert.equal(sound.canPlayCue('pickup', 50), true);
  nowMs += 20;
  assert.equal(sound.canPlayCue('hit', 50), true);

  // Safe no-op calls in Node without AudioContext
  sound.unlock();
  sound.playShoot('pulse_cannon');
  sound.playShoot('unknown_weapon_fallback');
  sound.dispose();

  for (const key of [
    'pulse_cannon',
    'scatter_flak',
    'grav_mortar',
    'rail_lance',
    'seeker_swarm',
    'singularity_cannon',
  ]) {
    assert.ok(WEAPON_SOUND_CUES[key]?.length > 0);
  }
});

test('finalizeRunRewardsAndRecords awards shards, updates records, applies +25% on extraction, and blocks invincible runs', () => {
  const storage = createMemoryStorage();
  const profile = createTestProfile();

  // Normal death run
  const deathState = createTestState({
    discoveredSystems: new Set(['s1', 's2']),
    player: {
      score: 1200,
      totalKills: 10,
      eliteKills: 1,
      bossKills: 0,
      contractsCompleted: 1,
      survivalTimeSec: 185,
      runEndReason: 'destroyed',
    },
  });
  const deathRes = finalizeRunRewardsAndRecords(deathState, profile, storage);
  assert.equal(deathRes.isNewBestScore, true);
  assert.equal(deathRes.breakdown.extractionMul, 1);
  assert.ok(deathRes.breakdown.totalShards > 0);
  assert.equal(profile.quantumShards, deathRes.breakdown.totalShards);
  assert.equal(profile.extractionsCount, 0);
  assert.equal(profile.bestScore, 1200);
  assert.equal(profile.bestKills, 10);
  assert.equal(profile.bestSurvivalSec, 185);
  assert.equal(profile.bestSystems, 2);
  assert.equal(profile.totalLifetimeKills, 10);

  // Extracted run gets +25% multiplier and increments extractionsCount
  const prevShards = profile.quantumShards;
  const extractState = createTestState({
    discoveredSystems: new Set(['s1', 's2']),
    player: {
      score: 900,
      totalKills: 10,
      eliteKills: 1,
      bossKills: 1,
      contractsCompleted: 1,
      survivalTimeSec: 120,
      runEndReason: 'extracted',
    },
  });
  const extractRes = finalizeRunRewardsAndRecords(extractState, profile, storage);
  assert.equal(extractRes.isNewBestScore, false);
  assert.equal(extractRes.breakdown.extractionMul, 1.25);
  assert.equal(profile.extractionsCount, 1);
  assert.equal(profile.quantumShards, prevShards + extractRes.breakdown.totalShards);
  assert.equal(profile.totalBossKills, 1);

  // Invincible run awards 0 shards and does not update records
  const invState = createTestState({
    discoveredSystems: new Set(['s1', 's2', 's3', 's4']),
    player: {
      usedInvincible: true,
      score: 99_999,
      totalKills: 500,
      bossKills: 5,
      survivalTimeSec: 999,
      runEndReason: 'extracted',
    },
  });
  const shardsBeforeInv = profile.quantumShards;
  const invRes = finalizeRunRewardsAndRecords(invState, profile, storage);
  assert.equal(invRes.breakdown.totalShards, 0);
  assert.equal(invRes.isNewBestScore, false);
  assert.equal(profile.quantumShards, shardsBeforeInv);
  assert.equal(profile.bestScore, 1200);
  assert.equal(profile.extractionsCount, 1);
  assert.equal(loadMetaProfile(storage).bestScore, 1200);
});

test('checkMidRunRecords updates improved records to storage and skips invincible runs', () => {
  const storage = createMemoryStorage();
  const profile = createTestProfile({ bestScore: 500, bestKills: 5 });

  // No improvement -> not dirty
  const below = createTestState({
    player: { score: 400, totalKills: 3, survivalTimeSec: 0 },
  });
  const resBelow = checkMidRunRecords(below, profile, storage);
  assert.deepEqual(resBelow, { isNewBestScore: false, dirty: false });

  // Improvement -> updates and persists
  const better = createTestState({
    discoveredSystems: new Set(['s1']),
    player: { score: 750, totalKills: 8, survivalTimeSec: 45 },
  });
  const resBetter = checkMidRunRecords(better, profile, storage);
  assert.deepEqual(resBetter, { isNewBestScore: true, dirty: true });
  assert.equal(loadMetaProfile(storage).bestScore, 750);
  assert.equal(loadMetaProfile(storage).bestKills, 8);
  assert.equal(loadMetaProfile(storage).bestSystems, 1);

  // Invincible -> skipped even if score is huge
  const inv = createTestState({
    player: { invincible: true, score: 50_000, totalKills: 200 },
  });
  const resInv = checkMidRunRecords(inv, profile, storage);
  assert.deepEqual(resInv, { isNewBestScore: false, dirty: false });
  assert.equal(profile.bestScore, 750);
});
