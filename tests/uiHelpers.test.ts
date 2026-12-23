import assert from 'node:assert/strict';
import test from 'node:test';
import { createEnemy } from '../src/game/enemyFactory.ts';
import type { Contract } from '../src/game/types.ts';
import {
  renderLevelPips,
  resolveContractTargetPosition,
  toHexColor,
} from '../src/ui/dom.ts';
import { createTestBody, createTestState, createTestStation } from './helpers/fixtures.ts';

function makeBaseContract(overrides: Partial<Contract>): Contract {
  return {
    id: 'contract-1',
    type: 'bounty',
    title: 'Contrat test',
    description: 'Description',
    reward: 100,
    originStationId: 'st-origin',
    scanProgress: 0,
    scanRequired: 0,
    completed: false,
    ...overrides,
  };
}

test('toHexColor formats 24-bit numbers with leading # and zero padding', () => {
  assert.equal(toHexColor(0x000000), '#000000');
  assert.equal(toHexColor(0x00ff08), '#00ff08');
  assert.equal(toHexColor(0x56cfe1), '#56cfe1');
  assert.equal(toHexColor(0xffffff), '#ffffff');
  assert.equal(toHexColor(0x1abcdef), '#abcdef');
});

test('renderLevelPips generates expected container, pip classes, and filled count', () => {
  assert.equal(
    renderLevelPips(0, 3),
    '<span class="level-pips"><span class="level-pip"></span><span class="level-pip"></span><span class="level-pip"></span></span>',
  );
  assert.equal(
    renderLevelPips(2, 4, 'level-pips', 'level-pip', 'div'),
    '<div class="level-pips"><span class="level-pip filled"></span><span class="level-pip filled"></span><span class="level-pip"></span><span class="level-pip"></span></div>',
  );
  assert.equal(
    renderLevelPips(5, 2, 'custom-pips', 'custom-pip'),
    '<span class="custom-pips"><span class="custom-pip filled"></span><span class="custom-pip filled"></span></span>',
  );
  assert.equal(renderLevelPips(1, 0), '<span class="level-pips"></span>');
});

test('resolveContractTargetPosition resolves delivery station coordinates', () => {
  const station = createTestStation({ id: 'st-target', position: { x: 1200, y: -450 } });
  const state = createTestState({ stations: [station] });
  const contract = makeBaseContract({
    type: 'delivery',
    targetStationId: 'st-target',
  });

  assert.deepEqual(resolveContractTargetPosition(contract, state, []), { x: 1200, y: -450 });
});

test('resolveContractTargetPosition resolves bounty live enemy or falls back to targetBodyId', () => {
  const body = createTestBody({ id: 'planet-7', position: { x: 3000, y: 4000 } });
  const enemy = createEnemy('boss-1', 'boss', 'pursuer', 3250, 4120, 0, 0, 'planet-7');

  const contractWithLiveEnemy = makeBaseContract({
    type: 'bounty',
    targetEnemyId: 'boss-1',
    targetBodyId: 'planet-7',
  });
  const stateLive = createTestState({ enemies: [enemy] });
  assert.deepEqual(resolveContractTargetPosition(contractWithLiveEnemy, stateLive, [body]), {
    x: 3250,
    y: 4120,
  });

  const contractUnaccepted = makeBaseContract({
    type: 'bounty',
    targetBodyId: 'planet-7',
  });
  const stateNoEnemy = createTestState({ enemies: [] });
  assert.deepEqual(resolveContractTargetPosition(contractUnaccepted, stateNoEnemy, [body]), {
    x: 3000,
    y: 4000,
  });
});

test('resolveContractTargetPosition resolves stellar_scan body and returns null when missing', () => {
  const sun = createTestBody({ id: 'sun-3', type: 'sun', position: { x: -8000, y: 2200 } });
  const state = createTestState();

  const scanContract = makeBaseContract({
    type: 'stellar_scan',
    targetBodyId: 'sun-3',
  });
  assert.deepEqual(resolveContractTargetPosition(scanContract, state, [sun]), {
    x: -8000,
    y: 2200,
  });

  const missingContract = makeBaseContract({
    type: 'delivery',
    targetStationId: 'st-unknown',
  });
  assert.equal(resolveContractTargetPosition(missingContract, state, [sun]), null);
});
