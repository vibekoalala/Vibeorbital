import assert from 'node:assert/strict';
import test from 'node:test';
import { checkMidRunRecords, finalizeRunRewardsAndRecords } from '../src/app/runRecords.ts';
import {
  MUSIC_MODE_META,
  MUSIC_MODE_ORDER,
  MusicEngine,
  computeMusicTargets,
  cycleMusicMode,
  extractMusicSnapshot,
  isMusicMode,
  pickMelodicNoteHz,
  pickNextChordIndex,
} from '../src/audio/musicEngine.ts';
import {
  SoundEngine,
  WEAPON_SOUND_CUES,
  computeComboPitchMultiplier,
  computeDistanceAttenuation,
} from '../src/audio/soundEngine.ts';
import { loadMetaProfile, saveMetaProfile, type StorageLike } from '../src/game/metaProfile.ts';
import { formatDuration, formatInt, formatMultiplier } from '../src/ui/format.ts';
import { createSeededRng, createTestBody, createTestProfile, createTestState } from './helpers/fixtures.ts';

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

test('music mode cycling, validation, Markov chords, and persistence work cleanly', () => {
  assert.deepEqual(MUSIC_MODE_ORDER, ['ambient', 'synth', 'cinematic', 'off']);
  assert.equal(cycleMusicMode('ambient'), 'synth');
  assert.equal(cycleMusicMode('synth'), 'cinematic');
  assert.equal(cycleMusicMode('cinematic'), 'off');
  assert.equal(cycleMusicMode('off'), 'ambient');

  assert.equal(isMusicMode('ambient'), true);
  assert.equal(isMusicMode('synth'), true);
  assert.equal(isMusicMode('cinematic'), true);
  assert.equal(isMusicMode('off'), true);
  assert.equal(isMusicMode('invalid'), false);

  for (const mode of MUSIC_MODE_ORDER) {
    assert.ok(MUSIC_MODE_META[mode].badge.length > 0);
    assert.ok(MUSIC_MODE_META[mode].label.length > 0);
  }

  // Markov chord transitions never repeat the same chord twice in a row
  const rng = createSeededRng(42);
  let idx = 0;
  for (let i = 0; i < 40; i++) {
    const next = pickNextChordIndex(idx, rng);
    assert.notEqual(next, idx);
    assert.ok(next >= 0 && next < 4);
    idx = next;
  }

  // All generated melodic notes stay within the warm mid register (~130-660 Hz)
  for (let i = 0; i < 40; i++) {
    const freq = pickMelodicNoteHz('lydian', i % 4, 0.9, 0, rng);
    assert.ok(freq >= 130 && freq <= 660, `Expected warm note freq, got ${freq}`);
  }

  // MetaProfile persists musicMode independently from SFX mute
  const storage = createMemoryStorage();
  const profile = createTestProfile({ muted: true, musicMode: 'cinematic' });
  saveMetaProfile(profile, storage);
  const loaded = loadMetaProfile(storage);
  assert.equal(loaded.muted, true);
  assert.equal(loaded.musicMode, 'cinematic');
});

test('extractMusicSnapshot and computeMusicTargets adapt to void, sun, black hole, hull, and combat', () => {
  const bh = createTestBody({
    id: 'bh',
    type: 'black_hole',
    radius: 40,
    position: { x: 0, y: 0 },
  });
  const sun = createTestBody({
    id: 'sun-1',
    type: 'sun',
    radius: 30,
    position: { x: 6000, y: 0 },
  });

  // 1. Interstellar void
  const voidState = createTestState({
    player: { position: { x: 10_000, y: 10_000 }, hull: 100, maxHull: 100, shield: 80, maxShield: 80 },
  });
  const voidSnap = extractMusicSnapshot(voidState, [bh, sun], { inHomeScreen: false, paused: false });
  assert.equal(voidSnap.sunProximity, 0);
  assert.equal(voidSnap.blackHoleProximity, 0);
  const voidTargets = computeMusicTargets('ambient', voidSnap);
  assert.equal(voidTargets.scaleKind, 'lydian');
  assert.equal(voidTargets.pulseGain, 0);

  // 2. Near a sun -> brighter note filter & master cutoff (still capped warm <= 1400 Hz)
  const sunState = createTestState({
    player: { position: { x: 6250, y: 0 }, solarScoopActive: true },
  });
  const sunSnap = extractMusicSnapshot(sunState, [bh, sun], { inHomeScreen: false, paused: false });
  assert.ok(sunSnap.sunProximity >= 0.85);
  const sunTargets = computeMusicTargets('ambient', sunSnap);
  assert.ok(sunTargets.noteFilterHz > voidTargets.noteFilterHz);
  assert.ok(sunTargets.masterCutoffHz > voidTargets.masterCutoffHz);
  assert.ok(sunTargets.masterCutoffHz <= 1400);

  // 3. Near central black hole -> phrygian scale, stronger bass, subtle detune, slower notes
  const bhState = createTestState({
    player: { position: { x: 450, y: 0 } },
  });
  const bhSnap = extractMusicSnapshot(bhState, [bh, sun], { inHomeScreen: false, paused: false });
  assert.ok(bhSnap.blackHoleProximity > 0.8);
  const bhTargets = computeMusicTargets('cinematic', bhSnap);
  assert.equal(bhTargets.scaleKind, 'phrygian');
  assert.ok(bhTargets.bassGain > voidTargets.bassGain);
  assert.ok(bhTargets.detuneCents > 5);
  assert.ok(bhTargets.noteIntervalSec > voidTargets.noteIntervalSec);

  // 4. Low hull -> minor_tense scale & heartbeat pulse
  const dangerState = createTestState({
    player: { position: { x: 10_000, y: 10_000 }, hull: 15, maxHull: 100, shield: 0, maxShield: 80 },
  });
  const dangerSnap = extractMusicSnapshot(dangerState, [bh, sun], { inHomeScreen: false, paused: false });
  const dangerTargets = computeMusicTargets('ambient', dangerSnap);
  assert.equal(dangerTargets.scaleKind, 'minor_tense');
  assert.ok(dangerTargets.pulseGain > 0.1);

  // 5. Synth mode in combat -> faster arpeggio & combat pulse
  const combatSnap = { ...voidSnap, combatIntensity: 0.85 };
  const synthCalm = computeMusicTargets('synth', voidSnap);
  const synthCombat = computeMusicTargets('synth', combatSnap);
  assert.ok(synthCombat.noteIntervalSec < synthCalm.noteIntervalSec);
  assert.ok(synthCombat.pulseGain > 0);

  // 6. Off mode -> completely silent
  const offTargets = computeMusicTargets('off', combatSnap);
  assert.equal(offTargets.masterGain, 0);
  assert.equal(offTargets.noteGain, 0);
  assert.equal(offTargets.bassGain, 0);

  // 7. MusicEngine works safely headless in Node without Web Audio
  const sound = new SoundEngine(false);
  const music = new MusicEngine(sound, 'ambient');
  assert.equal(music.getMode(), 'ambient');
  assert.equal(music.cycleMode(), 'synth');
  music.update(0.016, voidSnap);
  music.setSuspended(true);
  music.setMode('off');
  music.dispose();
  sound.dispose();
});
