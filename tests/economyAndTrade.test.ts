import assert from 'node:assert/strict';
import test from 'node:test';

import { createStepContext } from '../src/core/context';
import { getCargoCapacity } from '../src/game/catalog';
import { acceptContract, stepContracts } from '../src/game/contracts';
import { dockAtNearestStation } from '../src/game/gameWorld';
import { getHyperdriveJumpCost } from '../src/game/hyperdrive';
import { buyCommodity, sellCommodity } from '../src/game/trade';
import type { Contract } from '../src/game/types';
import type { PhysicsConfig } from '../src/simulation/physics';
import {
  createNoopSound,
  createTestBody,
  createTestState,
  createTestStation,
} from './helpers/fixtures';

const PHYSICS: PhysicsConfig = { G: 1000, softening: 1.2 };
const noopSound = createNoopSound();

test('buyCommodity respects debris cost, station stock, and player cargo capacity; sellCommodity pays sellPrice and updates stock', () => {
  const state = createTestState({ player: { debris: 100 } });
  const station = createTestStation({ id: 'st-market' });
  station.market.iridium = {
    buyPrice: 20,
    sellPrice: 18,
    stock: 8,
    maxStock: 10,
    priceRatio: 1.0,
  };
  station.market.quantum = {
    buyPrice: 15,
    sellPrice: 14,
    stock: 20,
    maxStock: 20,
    priceRatio: 1.0,
  };

  // Requested 10, stock is 8, money allows 5 -> buys 5 for 100 ◆
  const boughtIridium = buyCommodity(state, station, 'iridium', 10, noopSound);
  assert.equal(boughtIridium, 5);
  assert.equal(state.player.debris, 0);
  assert.equal(station.market.iridium.stock, 3);
  assert.equal(state.player.cargo.iridium, 5);

  // Give plenty of money, but cap by free cargo space (capacity 12 - 5 used = 7 free)
  state.player.debris = 1000;
  const capacity = getCargoCapacity(state.player);
  assert.equal(capacity, 12);
  const boughtQuantum = buyCommodity(state, station, 'quantum', 15, noopSound);
  assert.equal(boughtQuantum, 7);
  assert.equal(state.player.cargo.quantum, 7);
  assert.equal(station.market.quantum.stock, 13);
  assert.equal(state.player.debris, 1000 - 7 * 15);

  // Sell 3 iridium (pays 3 * 18 = 54, increments stock from 3 to 6, decrements cargo to 2)
  const debrisBeforeSell = state.player.debris;
  const soldIridium = sellCommodity(state, station, 'iridium', 3, noopSound);
  assert.equal(soldIridium, 3);
  assert.equal(state.player.cargo.iridium, 2);
  assert.equal(station.market.iridium.stock, 6);
  assert.equal(state.player.debris, debrisBeforeSell + 3 * 18);

  // Selling more than owned clamps to owned amount (2)
  const soldRemaining = sellCommodity(state, station, 'iridium', 99, noopSound);
  assert.equal(soldRemaining, 2);
  assert.equal(state.player.cargo.iridium, 0);
  assert.equal(station.market.iridium.stock, 8);
});

test('acceptContract activates a delivery contract and docking at target completes it with reward, score, and XP', () => {
  const state = createTestState({
    player: { debris: 50, score: 0, xp: 0 },
    discoveredSystems: new Set(['Alpha-1', 'Beta-2']),
  });
  const origin = createTestStation({ id: 'st-origin', systemName: 'Alpha-1', discovered: true });
  const dest = createTestStation({
    id: 'st-dest',
    systemName: 'Beta-2',
    discovered: true,
    position: { x: 500, y: 0 },
  });

  const contract: Contract = {
    id: 'ct-deliv',
    type: 'delivery',
    title: 'Courrier Beta',
    description: 'Livraison',
    reward: 180,
    originStationId: origin.id,
    targetStationId: dest.id,
    targetStationName: dest.name,
    targetSystemName: 'Beta-2',
    scanProgress: 0,
    scanRequired: 0,
    completed: false,
  };
  origin.contracts = [contract];
  state.stations = [origin, dest];

  assert.equal(acceptContract(state, contract, [], PHYSICS, noopSound), true);
  assert.ok(state.activeContract);
  assert.equal(state.activeContract.id, 'ct-deliv');
  assert.equal(origin.contracts.length, 0);

  // Docking at destination completes the delivery contract
  state.dockingStatus = {
    station: dest,
    distance: 5,
    relSpeed: 2,
    maxDistance: 54,
    maxRelSpeed: 58,
    distanceOk: true,
    speedOk: true,
    canDock: true,
  };
  assert.equal(dockAtNearestStation(state, [], [], noopSound), true);

  assert.equal(state.activeContract, null);
  assert.equal(state.player.contractsCompleted, 1);
  assert.equal(state.player.debris, 50 + 180);
  assert.equal(state.player.score, 450);
  assert.equal(state.player.xp, 90);
});

test('stepContracts advances stellar_scan progress near target star, completes at threshold, and cancels if body disappears', () => {
  const star = createTestBody({
    id: 'sun-scan',
    name: 'Vega',
    type: 'sun',
    radius: 30,
    position: { x: 200, y: 0 },
  });
  const ctx = createStepContext(PHYSICS, noopSound);

  // Case 1: scan advances inside scan radius and completes once scanRequired is reached
  const state = createTestState({
    player: { debris: 0, score: 0, xp: 0, position: { x: 250, y: 0 } },
    activeContract: {
      id: 'ct-scan-1',
      type: 'stellar_scan',
      title: 'Analyse : Vega',
      description: 'Scan',
      reward: 240,
      originStationId: 'st-1',
      targetBodyId: star.id,
      targetBodyName: star.name,
      targetSystemName: 'Vega',
      scanProgress: 0,
      scanRequired: 3.5,
      completed: false,
    },
  });

  stepContracts(state, [star], 1.5, ctx);
  assert.ok(state.activeContract);
  assert.equal(state.activeContract.scanProgress, 1.5);

  // Moving outside scan radius (30 * 5.8 + 75 = 249) pauses progress
  state.player.position.x = 600;
  stepContracts(state, [star], 1.0, ctx);
  assert.equal(state.activeContract.scanProgress, 1.5);

  // Returning inside scan radius finishes the scan
  state.player.position.x = 250;
  stepContracts(state, [star], 2.5, ctx);
  assert.equal(state.activeContract, null);
  assert.equal(state.player.contractsCompleted, 1);
  assert.equal(state.player.debris, 240);
  assert.equal(state.player.score, 450);
  assert.equal(state.player.xp, 90);

  // Case 2: target body destroyed/missing cancels the stellar_scan contract
  const stateLost = createTestState({
    activeContract: {
      id: 'ct-scan-2',
      type: 'stellar_scan',
      title: 'Analyse : Vega',
      description: 'Scan',
      reward: 240,
      originStationId: 'st-1',
      targetBodyId: 'missing-star',
      targetBodyName: 'Vega',
      targetSystemName: 'Vega',
      scanProgress: 1.0,
      scanRequired: 3.5,
      completed: false,
    },
  });
  stepContracts(stateLost, [star], 0.5, ctx);
  assert.equal(stateLost.activeContract, null);
  assert.equal(stateLost.player.contractsCompleted, 0);
});

test('getHyperdriveJumpCost returns 15 for reactor < 3 and 0 for reactor >= 3', () => {
  const state = createTestState();

  state.player.upgrades.reactor = 0;
  assert.equal(getHyperdriveJumpCost(state), 15);

  state.player.upgrades.reactor = 2;
  assert.equal(getHyperdriveJumpCost(state), 15);

  state.player.upgrades.reactor = 3;
  assert.equal(getHyperdriveJumpCost(state), 0);

  state.player.upgrades.reactor = 5;
  assert.equal(getHyperdriveJumpCost(state), 0);
});
