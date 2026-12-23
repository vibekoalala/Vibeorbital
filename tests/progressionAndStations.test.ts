import assert from 'node:assert/strict';
import test from 'node:test';

import { NOOP_AUDIO } from '../src/core/audio';
import { createStepContext } from '../src/core/context';
import { canExtractAtStation, extractAtDockedStation } from '../src/game/gameWorld';
import { stepProgression, updateOrbitalStatusLabel } from '../src/game/progression';
import { evaluateDocking, stepStations } from '../src/game/stations';
import type { PhysicsConfig } from '../src/simulation/physics';
import { createTestBody, createTestState, createTestStation } from './helpers/fixtures';

const PHYSICS: PhysicsConfig = { G: 1000, softening: 1.2 };

// ---------------------------------------------------------------------------
// stations.ts
// ---------------------------------------------------------------------------

test('evaluateDocking enforces distance and speed bounds and scales with stabilizer', () => {
  const station = createTestStation({
    id: 'st-dock',
    position: { x: 100, y: 0 },
    velocity: { x: 10, y: 0 },
  });
  const state = createTestState({
    player: {
      position: { x: 160, y: 0 }, // 60 u away (> base 54 u)
      velocity: { x: 70, y: 0 }, // 60 u/s rel speed (> base 58 u/s)
    },
  });

  const baseStatus = evaluateDocking(state.player, [station]);
  assert.ok(baseStatus);
  assert.equal(baseStatus.distanceOk, false);
  assert.equal(baseStatus.speedOk, false);
  assert.equal(baseStatus.canDock, false);

  state.player.upgrades.stabilizer = 2; // +36% -> maxDist = 73.44, maxRelSpeed = 78.88
  const upgradedStatus = evaluateDocking(state.player, [station]);
  assert.ok(upgradedStatus);
  assert.equal(upgradedStatus.distanceOk, true);
  assert.equal(upgradedStatus.speedOk, true);
  assert.equal(upgradedStatus.canDock, true);
});

test('stepStations destroys a station colliding with a sun', () => {
  const sun = createTestBody({
    id: 'sun-1',
    type: 'sun',
    radius: 40,
    mass: 10_000,
    position: { x: 500, y: 0 },
  });
  const doomed = createTestStation({
    id: 'st-doomed',
    position: { x: 515, y: 0 },
    radius: 11,
  });
  const safe = createTestStation({
    id: 'st-safe',
    position: { x: 1500, y: 0 },
    radius: 11,
  });
  const stations = [doomed, safe];
  const effects: ReturnType<typeof createStepContext>['effects'] = [];

  stepStations(stations, [sun], 1 / 60, PHYSICS, new Set(), effects);

  assert.equal(stations.length, 1);
  assert.equal(stations[0].id, 'st-safe');
  assert.ok(effects.some((e) => e.kind === 'enemy_explode'));
});

// ---------------------------------------------------------------------------
// progression.ts
// ---------------------------------------------------------------------------

test('stepProgression resets comboCount when comboTimer decays', () => {
  const state = createTestState({
    player: { comboCount: 4, comboTimer: 0.05 },
  });
  const ctx = createStepContext(PHYSICS, NOOP_AUDIO, []);

  stepProgression(state, [], 0.1, ctx);

  assert.equal(state.player.comboTimer, 0);
  assert.equal(state.player.comboCount, 0);
});

test('stepProgression awards gravitational slingshot around a sun and sets cooldown', () => {
  const sun = createTestBody({
    id: 'sun-sl',
    name: 'Helios',
    type: 'sun',
    radius: 40,
    mass: 50_000,
    position: { x: 0, y: 0 },
  });
  const state = createTestState({
    player: {
      position: { x: 100, y: 0 }, // between minClearR (49) and triggerR (156)
      velocity: { x: 0, y: 400 }, // > sun threshold 310
      energy: 20,
      maxEnergy: 100,
      debris: 10,
      score: 0,
      xp: 0,
    },
  });
  const ctx = createStepContext(PHYSICS, NOOP_AUDIO, []);

  stepProgression(state, [sun], 0.05, ctx);

  assert.equal(state.player.energy, 65);
  assert.equal(state.player.debris, 25);
  assert.equal(state.player.score, 250);
  assert.equal(state.player.slingshotCount, 1);
  assert.equal(state.player.xp, 35);
  assert.ok((state.slingshotCooldownByBody.get(sun.id) ?? 0) > 0);
  assert.ok(ctx.effects.some((e) => e.kind === 'slingshot'));
});

test('stepProgression discovers star system and sister stations on proximity to sun', () => {
  const sun = createTestBody({
    id: 'sun-disc',
    name: 'Lyra',
    systemName: 'Lyra-1',
    type: 'sun',
    radius: 40,
    mass: 50_000,
    position: { x: 1000, y: 0 },
  });
  const st1 = createTestStation({ id: 'st-1', systemName: 'Lyra-1', discovered: false });
  const st2 = createTestStation({ id: 'st-2', systemName: 'Lyra-1', discovered: false });
  const stOther = createTestStation({ id: 'st-3', systemName: 'Vega-9', discovered: false });
  const state = createTestState({
    stations: [st1, st2, stOther],
    player: {
      position: { x: 1400, y: 0 }, // 400 u < 560 u discovery radius
      debris: 0,
      score: 0,
      xp: 0,
    },
  });
  const ctx = createStepContext(PHYSICS, NOOP_AUDIO, []);

  stepProgression(state, [sun], 0.05, ctx);

  assert.equal(state.discoveredSystems.has('Lyra-1'), true);
  assert.equal(st1.discovered, true);
  assert.equal(st2.discovered, true);
  assert.equal(stOther.discovered, false);
  assert.equal(state.player.debris, 20);
  assert.equal(state.player.score, 200);
  assert.equal(state.player.xp, 45);
});

test('updateOrbitalStatusLabel covers docked, planet orbit, planet flyby, solar well, black hole approach, and galactic transit', () => {
  const bh = createTestBody({
    id: 'bh',
    name: 'Sagittarius',
    type: 'black_hole',
    radius: 50,
    mass: 4_500_000,
    position: { x: 0, y: 0 },
  });
  const sun = createTestBody({
    id: 'sun',
    name: 'Solaria',
    type: 'sun',
    radius: 40,
    mass: 50_000,
    position: { x: 5000, y: 0 },
  });
  const planet = createTestBody({
    id: 'pl',
    name: 'Terra',
    type: 'planet',
    radius: 12,
    mass: 2_000,
    position: { x: 5200, y: 0 },
  });
  const station = createTestStation({ id: 'st-1', name: 'Relais Terra' });

  const state = createTestState({ stations: [station] });

  // 1. Docked
  state.player.dockedStationId = station.id;
  updateOrbitalStatusLabel(state, [bh, sun, planet], PHYSICS);
  assert.equal(state.orbitalStatusLabel, 'Arrimé : Relais Terra');
  state.player.dockedStationId = null;

  // 2. Planet orbit (negative specific orbital energy)
  state.player.position = { x: 5260, y: 0 };
  state.player.velocity = { x: 0, y: 120 };
  updateOrbitalStatusLabel(state, [bh, sun, planet], PHYSICS);
  assert.equal(state.orbitalStatusLabel, 'Orbite : Terra');

  // 3. Planet flyby (positive specific orbital energy)
  state.player.velocity = { x: 0, y: 800 };
  updateOrbitalStatusLabel(state, [bh, sun, planet], PHYSICS);
  assert.equal(state.orbitalStatusLabel, 'Survol : Terra');

  // 4. Solar well (outside planet 360 u, inside sun 1350 u)
  state.player.position = { x: 4400, y: 0 };
  state.player.velocity = { x: 0, y: 0 };
  updateOrbitalStatusLabel(state, [bh, sun, planet], PHYSICS);
  assert.equal(state.orbitalStatusLabel, 'Puits solaire : Solaria');

  // 5. Black hole approach (< 2200 u)
  state.player.position = { x: 1500, y: 0 };
  updateOrbitalStatusLabel(state, [bh, sun, planet], PHYSICS);
  assert.equal(state.orbitalStatusLabel, 'Approche Sagittarius');

  // 6. Galactic transit
  state.player.position = { x: 20_000, y: 0 };
  updateOrbitalStatusLabel(state, [bh, sun, planet], PHYSICS);
  assert.equal(state.orbitalStatusLabel, 'Transit galactique');
});

// ---------------------------------------------------------------------------
// Extraction gating
// ---------------------------------------------------------------------------

test('canExtractAtStation and extractAtDockedStation enforce wave/boss unlocks and block invincible runs', () => {
  const station = createTestStation({ id: 'st-ext' });
  const state = createTestState({
    stations: [station],
    waveCount: 4,
    shopOpen: true,
    player: { bossKills: 0, dockedStationId: station.id },
  });

  assert.equal(canExtractAtStation(state), false);
  assert.equal(extractAtDockedStation(state, NOOP_AUDIO), false);

  // Wave 5 unlocks extraction
  state.waveCount = 5;
  assert.equal(canExtractAtStation(state), true);

  // Invincible / usedInvincible blocks extraction
  state.player.usedInvincible = true;
  assert.equal(canExtractAtStation(state), false);
  assert.equal(extractAtDockedStation(state, NOOP_AUDIO), false);

  // Boss kill unlocks extraction when wave < 5
  state.player.usedInvincible = false;
  state.waveCount = 1;
  state.player.bossKills = 1;
  assert.equal(canExtractAtStation(state), true);

  assert.equal(extractAtDockedStation(state, NOOP_AUDIO), true);
  assert.equal(state.player.runEndReason, 'extracted');
  assert.equal(state.player.gameOver, true);
  assert.equal(state.shopOpen, false);
  assert.equal(state.player.dockedStationId, null);
});
