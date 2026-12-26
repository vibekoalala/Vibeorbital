import assert from 'node:assert/strict';
import test from 'node:test';

import {
  ACTIVE_RUN_SAVE_ENVELOPE_VERSION,
  ACTIVE_RUN_STORAGE_KEY,
  AUTOSAVE_BIG_XP_THRESHOLD,
  AUTOSAVE_INTERVAL_SEC,
  clearActiveRun,
  loadActiveRun,
  readSavedRunSummary,
  RunAutosaveTracker,
  saveActiveRun,
  type RunSaveStorage,
} from '../src/app/runSave';
import { NOOP_AUDIO } from '../src/core/audio';
import { SeededRng } from '../src/core/rng';
import {
  createGameState,
  dockAtNearestStation,
  extractAtDockedStation,
} from '../src/game/gameWorld';
import { grantPlayerXp } from '../src/game/perks';
import { WORLD_SNAPSHOT_VERSION, type WorldSnapshotInput } from '../src/game/snapshot';
import { evaluateDocking } from '../src/game/stations';
import { pushTrailPoint, type CelestialBody } from '../src/simulation/body';
import {
  createGalaxy,
  DEFAULT_PHYSICS_CONFIG,
  DEFAULT_TARGET_OBJECT_COUNT,
} from '../src/simulation/initialState';
import type { PhysicsConfig } from '../src/simulation/physics';

function createMemoryStorage(): RunSaveStorage & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem(key: string): string | null {
      return map.has(key) ? (map.get(key) ?? null) : null;
    },
    setItem(key: string, value: string): void {
      map.set(key, value);
    },
    removeItem(key: string): void {
      map.delete(key);
    },
  };
}

function createSampleSnapshotInput(seed: number | string = 20260418): {
  input: WorldSnapshotInput;
  bodies: CelestialBody[];
  physics: PhysicsConfig;
  simRng: SeededRng;
} {
  const physics: PhysicsConfig = {
    G: DEFAULT_PHYSICS_CONFIG.G,
    softening: DEFAULT_PHYSICS_CONFIG.softening,
  };
  const runRng = new SeededRng(seed);
  const galaxyRng = runRng.fork('galaxy');
  const worldRng = runRng.fork('world');
  const simRng = runRng.fork('sim');

  const bodies = createGalaxy({
    targetObjectCount: DEFAULT_TARGET_OBJECT_COUNT,
    physics,
    rng: galaxyRng.next,
  });
  for (let i = 0; i < bodies.length; i++) {
    pushTrailPoint(bodies[i].trail, bodies[i].position.x, bodies[i].position.y);
    pushTrailPoint(bodies[i].trail, bodies[i].position.x + 1, bodies[i].position.y + 1);
  }

  const gameState = createGameState(bodies, physics, {
    preferInvincible: false,
    shipClass: 'phantom',
    shipSkin: 'neon',
    difficulty: 'unstable',
    rng: worldRng.next,
  });
  gameState.player.score = 12_450;
  gameState.player.survivalTimeSec = 185.5;
  gameState.player.debris = 340;
  gameState.waveCount = 4;

  const input: WorldSnapshotInput = {
    seed,
    rngStates: {
      world: worldRng.getState(),
      sim: simRng.getState(),
    },
    simTime: 185.5,
    stepCounter: 22_260,
    respawnTimer: 1.25,
    plannedNextSystemSize: 9,
    bodies,
    gameState,
  };

  return { input, bodies, physics, simRng };
}

test('saveActiveRun, readSavedRunSummary, loadActiveRun, and clearActiveRun round-trip cleanly without trails', () => {
  const storage = createMemoryStorage();
  const { input } = createSampleSnapshotInput('run-save-test');
  const nowMs = 1_700_000_000_000;

  const savedSummary = saveActiveRun(input, storage, nowMs);
  assert.ok(savedSummary);
  assert.equal(savedSummary.shipClass, 'phantom');
  assert.equal(savedSummary.difficulty, 'unstable');
  assert.equal(savedSummary.level, 1);
  assert.equal(savedSummary.score, 12_450);
  assert.equal(savedSummary.survivalTimeSec, 185.5);
  assert.equal(savedSummary.waveCount, 4);
  assert.equal(savedSummary.debris, 340);
  assert.equal(savedSummary.dockedStationName, null);
  assert.equal(savedSummary.invincible, false);
  assert.equal(savedSummary.savedAt, nowMs);

  const readSummary = readSavedRunSummary(storage);
  assert.deepEqual(readSummary, savedSummary);

  const loaded = loadActiveRun(storage);
  assert.ok(loaded);
  assert.equal(loaded.snapshot.version, WORLD_SNAPSHOT_VERSION);
  assert.equal(loaded.snapshot.seed, 'run-save-test');
  assert.equal(loaded.snapshot.simTime, 185.5);
  assert.equal(loaded.snapshot.stepCounter, 22_260);
  assert.equal(loaded.snapshot.gameState.player.score, 12_450);
  assert.equal(loaded.snapshot.gameState.player.shipClass, 'phantom');
  assert.equal(loaded.snapshot.gameState.player.shipSkin, 'neon');
  assert.equal(loaded.snapshot.gameState.difficulty, 'unstable');
  // Saved without trails for compactness and zero hitching
  assert.equal(loaded.snapshot.gameState.player.trail.count, 0);
  assert.ok(loaded.snapshot.bodies.every((b) => b.trail.count === 0));

  clearActiveRun(storage);
  assert.equal(storage.getItem(ACTIVE_RUN_STORAGE_KEY), null);
  assert.equal(readSavedRunSummary(storage), null);
  assert.equal(loadActiveRun(storage), null);
});

test('saveActiveRun preserves docked station state, open perk modal, and invincible mode', () => {
  const storage = createMemoryStorage();
  const { input, bodies, simRng } = createSampleSnapshotInput(777);
  const { gameState } = input;

  // Move ship onto first station and dock
  const station = gameState.stations[0];
  assert.ok(station);
  gameState.player.position.x = station.position.x;
  gameState.player.position.y = station.position.y;
  gameState.player.velocity.x = station.velocity.x;
  gameState.player.velocity.y = station.velocity.y;
  gameState.dockingStatus = evaluateDocking(gameState.player, gameState.stations);
  assert.equal(dockAtNearestStation(gameState, bodies, [], NOOP_AUDIO, simRng.next), true);

  // Trigger a level-up with pending perk choices and enable invincible mode
  grantPlayerXp(gameState, 500, NOOP_AUDIO, simRng.next);
  gameState.player.invincible = true;
  gameState.player.usedInvincible = true;

  const summary = saveActiveRun(input, storage, 123_456);
  assert.ok(summary);
  assert.equal(summary.dockedStationName, station.name);
  assert.equal(summary.invincible, true);
  assert.ok(summary.level >= 2);

  const loaded = loadActiveRun(storage);
  assert.ok(loaded);
  assert.equal(loaded.snapshot.gameState.shopOpen, true);
  assert.equal(loaded.snapshot.gameState.player.dockedStationId, station.id);
  assert.equal(loaded.snapshot.gameState.perkModalOpen, true);
  assert.ok(loaded.snapshot.gameState.player.pendingPerkChoices.length > 0);
  assert.equal(loaded.snapshot.gameState.player.invincible, true);
  assert.equal(loaded.summary.dockedStationName, station.name);
});

test('saveActiveRun refuses finished runs (destroyed or extracted) and loaders purge gameOver saves', () => {
  const storage = createMemoryStorage();
  const { input, simRng } = createSampleSnapshotInput(999);

  // Save while alive first
  assert.ok(saveActiveRun(input, storage));
  assert.ok(readSavedRunSummary(storage));

  // Death: refuse to save and clear removes immediately
  input.gameState.player.gameOver = true;
  input.gameState.player.runEndReason = 'destroyed';
  assert.equal(saveActiveRun(input, storage), null);
  clearActiveRun(storage);
  assert.equal(readSavedRunSummary(storage), null);

  // Extraction: refuse to save
  const { input: extractInput, bodies: extractBodies } = createSampleSnapshotInput(1000);
  const st = extractInput.gameState.stations[0];
  extractInput.gameState.player.position = { ...st.position };
  extractInput.gameState.player.velocity = { ...st.velocity };
  extractInput.gameState.dockingStatus = evaluateDocking(
    extractInput.gameState.player,
    extractInput.gameState.stations,
  );
  dockAtNearestStation(extractInput.gameState, extractBodies, [], NOOP_AUDIO, simRng.next);
  extractInput.gameState.waveCount = 5;
  assert.equal(extractAtDockedStation(extractInput.gameState, NOOP_AUDIO), true);
  assert.equal(saveActiveRun(extractInput, storage), null);

  // Tampered storage with gameOver: true must be rejected and purged automatically
  const { input: aliveInput } = createSampleSnapshotInput(1001);
  assert.ok(saveActiveRun(aliveInput, storage));
  const raw = JSON.parse(storage.getItem(ACTIVE_RUN_STORAGE_KEY)!);
  raw.snapshot.gameState.player.gameOver = true;
  storage.setItem(ACTIVE_RUN_STORAGE_KEY, JSON.stringify(raw));

  assert.equal(readSavedRunSummary(storage), null);
  assert.equal(storage.getItem(ACTIVE_RUN_STORAGE_KEY), null);
});

test('readSavedRunSummary and loadActiveRun reject and clean corrupted or incompatible saves', () => {
  const storage = createMemoryStorage();

  // Corrupted JSON
  storage.setItem(ACTIVE_RUN_STORAGE_KEY, '{not-json');
  assert.equal(readSavedRunSummary(storage), null);
  assert.equal(storage.getItem(ACTIVE_RUN_STORAGE_KEY), null);

  // Wrong envelope version
  const { input } = createSampleSnapshotInput(42);
  assert.ok(saveActiveRun(input, storage));
  const wrongEnvelope = JSON.parse(storage.getItem(ACTIVE_RUN_STORAGE_KEY)!);
  wrongEnvelope.envelopeVersion = ACTIVE_RUN_SAVE_ENVELOPE_VERSION + 99;
  storage.setItem(ACTIVE_RUN_STORAGE_KEY, JSON.stringify(wrongEnvelope));
  assert.equal(readSavedRunSummary(storage), null);
  assert.equal(storage.getItem(ACTIVE_RUN_STORAGE_KEY), null);

  // Wrong snapshot version
  assert.ok(saveActiveRun(input, storage));
  const wrongSnapVersion = JSON.parse(storage.getItem(ACTIVE_RUN_STORAGE_KEY)!);
  wrongSnapVersion.snapshot.version = WORLD_SNAPSHOT_VERSION + 1;
  storage.setItem(ACTIVE_RUN_STORAGE_KEY, JSON.stringify(wrongSnapVersion));
  assert.equal(readSavedRunSummary(storage), null);
  assert.equal(storage.getItem(ACTIVE_RUN_STORAGE_KEY), null);

  // Structurally broken snapshot fails deserialization and is purged on loadActiveRun
  assert.ok(saveActiveRun(input, storage));
  const brokenSnap = JSON.parse(storage.getItem(ACTIVE_RUN_STORAGE_KEY)!);
  brokenSnap.snapshot.bodies = 'corrupt';
  storage.setItem(ACTIVE_RUN_STORAGE_KEY, JSON.stringify(brokenSnap));
  assert.equal(loadActiveRun(storage), null);
  assert.equal(storage.getItem(ACTIVE_RUN_STORAGE_KEY), null);
});

test('RunAutosaveTracker triggers on periodic interval, level-up, and large XP gain', () => {
  const { input, simRng } = createSampleSnapshotInput(31415);
  const { gameState } = input;
  const tracker = new RunAutosaveTracker({
    intervalSec: AUTOSAVE_INTERVAL_SEC,
    bigXpThreshold: AUTOSAVE_BIG_XP_THRESHOLD,
    minCooldownSec: 1.5,
  });

  tracker.reset(gameState);

  // Small XP gain does not trigger
  grantPlayerXp(gameState, 20, NOOP_AUDIO, simRng.next);
  assert.equal(tracker.evaluate(gameState, 5), null);

  // Large XP gain (>= 45 XP) triggers immediately
  grantPlayerXp(gameState, AUTOSAVE_BIG_XP_THRESHOLD, NOOP_AUDIO, simRng.next);
  assert.equal(tracker.evaluate(gameState, 0.1), 'xp_gain');
  tracker.markSaved(gameState);

  // Level-up triggers immediately even right after a save (within cooldown)
  grantPlayerXp(gameState, gameState.player.xpToNextLevel, NOOP_AUDIO, simRng.next);
  assert.equal(tracker.evaluate(gameState, 0.05), 'level_up');
  tracker.markSaved(gameState);

  // Periodic interval triggers once elapsed >= AUTOSAVE_INTERVAL_SEC
  assert.equal(tracker.evaluate(gameState, AUTOSAVE_INTERVAL_SEC - 1), null);
  assert.equal(tracker.evaluate(gameState, 1.5), 'interval');
  tracker.markSaved(gameState);

  // Timer resets after markSaved
  assert.equal(tracker.evaluate(gameState, 10), null);

  // Game over never triggers autosave
  gameState.player.gameOver = true;
  assert.equal(tracker.evaluate(gameState, AUTOSAVE_INTERVAL_SEC * 2), null);
});
