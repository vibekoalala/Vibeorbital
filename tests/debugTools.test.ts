import assert from 'node:assert/strict';
import test from 'node:test';

import { NOOP_AUDIO } from '../src/core/audio';
import {
  debugAddDebris,
  debugClearEnemies,
  debugDockNearest,
  debugHealAll,
  debugMaxUpgrades,
  debugSpawnEnemies,
  debugTeleport,
  findNearestStation,
} from '../src/game/debugTools';
import { createTestBody, createTestState, createTestStation } from './helpers/fixtures';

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
