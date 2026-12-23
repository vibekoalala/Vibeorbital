import assert from 'node:assert/strict';
import test from 'node:test';

import {
  getCargoCapacity,
  getDockTolerances,
  getMagnetRadius,
  getMaxHull,
  getMaxShield,
  getShipBrakeAccel,
  getShipThrust,
  getUpgradeCost,
  getWeaponPrice,
  UPGRADES,
  WEAPONS,
} from '../src/game/catalog';
import {
  buyMetaUpgrade,
  createDefaultMetaProfile,
  getMetaUpgradeCost,
  loadMetaProfile,
  refundMetaUpgrades,
  saveMetaProfile,
  unlockOrSelectShip,
  type StorageLike,
} from '../src/game/metaProfile';
import { PERK_BALANCE, SHIP_CLASSES } from '../src/game/rogueliteConfig';
import { createTestState } from './helpers/fixtures';

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => {
      store.set(key, value);
    },
  };
}

// ---------------------------------------------------------------------------
// metaProfile.ts
// ---------------------------------------------------------------------------

test('loadMetaProfile handles missing data, corrupt JSON, out-of-range values, and valid loads', () => {
  const empty = loadMetaProfile(createMemoryStorage());
  assert.deepEqual(empty, createDefaultMetaProfile());

  const corrupt = loadMetaProfile(createMemoryStorage({ vibeorbital_meta_v1: '{bad-json' }));
  assert.deepEqual(corrupt, createDefaultMetaProfile());

  const outOfRange = loadMetaProfile(
    createMemoryStorage({
      vibeorbital_meta_v1: JSON.stringify({
        quantumShards: -50,
        totalShardsEarned: 120,
        unlockedShips: ['phantom', 'invalid_ship'],
        selectedShip: 'archon', // not in unlockedShips -> falls back to vanguard
        selectedDifficulty: 'nonexistent',
        metaUpgrades: {
          meta_hull: 99, // clamped to maxLevel 5
          meta_energy: -3, // clamped to 0
        },
        bestScore: 1500.8,
        muted: true,
      }),
    }),
  );
  assert.equal(outOfRange.quantumShards, 0);
  assert.equal(outOfRange.totalShardsEarned, 120);
  assert.deepEqual(outOfRange.unlockedShips, ['vanguard', 'phantom']);
  assert.equal(outOfRange.selectedShip, 'vanguard');
  assert.equal(outOfRange.selectedDifficulty, 'standard');
  assert.equal(outOfRange.metaUpgrades.meta_hull, 5);
  assert.equal(outOfRange.metaUpgrades.meta_energy, 0);
  assert.equal(outOfRange.bestScore, 1500);
  assert.equal(outOfRange.muted, true);

  const storage = createMemoryStorage();
  const saved = createDefaultMetaProfile();
  saved.quantumShards = 240;
  saved.unlockedShips = ['vanguard', 'bastion'];
  saved.selectedShip = 'bastion';
  saved.selectedDifficulty = 'unstable';
  saved.metaUpgrades.meta_weapon = 3;
  saveMetaProfile(saved, storage);

  const reloaded = loadMetaProfile(storage);
  assert.deepEqual(reloaded, saved);
});

test('buyMetaUpgrade and refundMetaUpgrades provide exact 100% shard refund', () => {
  const storage = createMemoryStorage();
  const profile = createDefaultMetaProfile();
  profile.quantumShards = 200;

  const costHull0 = getMetaUpgradeCost('meta_hull', 0);
  const costHull1 = getMetaUpgradeCost('meta_hull', 1);
  const costWeapon0 = getMetaUpgradeCost('meta_weapon', 0);

  assert.equal(buyMetaUpgrade(profile, 'meta_hull', storage), true);
  assert.equal(buyMetaUpgrade(profile, 'meta_hull', storage), true);
  assert.equal(buyMetaUpgrade(profile, 'meta_weapon', storage), true);

  const totalSpent = costHull0 + costHull1 + costWeapon0;
  assert.equal(profile.quantumShards, 200 - totalSpent);
  assert.equal(profile.metaUpgrades.meta_hull, 2);
  assert.equal(profile.metaUpgrades.meta_weapon, 1);

  const refunded = refundMetaUpgrades(profile, storage);
  assert.equal(refunded, totalSpent);
  assert.equal(profile.quantumShards, 200);
  assert.equal(profile.metaUpgrades.meta_hull, 0);
  assert.equal(profile.metaUpgrades.meta_weapon, 0);
  assert.equal(loadMetaProfile(storage).quantumShards, 200);
});

test('unlockOrSelectShip deducts shards on unlock, rejects insufficient shards, and selects unlocked ships for free', () => {
  const storage = createMemoryStorage();
  const profile = createDefaultMetaProfile();
  profile.quantumShards = 60;

  // archon costs 130 -> rejected
  assert.equal(unlockOrSelectShip(profile, 'archon', storage), false);
  assert.equal(profile.quantumShards, 60);
  assert.equal(profile.selectedShip, 'vanguard');

  // bastion costs 55 -> unlocked
  assert.equal(unlockOrSelectShip(profile, 'bastion', storage), true);
  assert.equal(profile.quantumShards, 60 - SHIP_CLASSES.bastion.unlockCost);
  assert.ok(profile.unlockedShips.includes('bastion'));
  assert.equal(profile.selectedShip, 'bastion');

  // re-selecting vanguard then bastion costs 0
  const shardsAfterUnlock = profile.quantumShards;
  assert.equal(unlockOrSelectShip(profile, 'vanguard', storage), true);
  assert.equal(unlockOrSelectShip(profile, 'bastion', storage), true);
  assert.equal(profile.quantumShards, shardsAfterUnlock);
  assert.equal(profile.selectedShip, 'bastion');
});

// ---------------------------------------------------------------------------
// catalog.ts getters
// ---------------------------------------------------------------------------

test('catalog getters compute costs, prices, flight stats, tolerances, magnet, hull, shield, and cargo', () => {
  const rawCost = UPGRADES.thrusters.baseCost * Math.pow(1.65, 2) * 0.85;
  assert.equal(getUpgradeCost('thrusters', 2, 0.85), Math.max(5, Math.round(rawCost / 5) * 5));
  assert.equal(getWeaponPrice('pulse_cannon', 0.85), 0);
  assert.equal(
    getWeaponPrice('rail_lance', 0.85),
    Math.max(5, Math.round((WEAPONS.rail_lance.price * 0.85) / 5) * 5),
  );

  const state = createTestState({
    player: {
      upgrades: {
        thrusters: 2,
        stabilizer: 3,
        overclock: 0,
        caliber: 0,
        magnet: 2,
        shields: 2,
        reactor: 0,
        drones: 0,
        warp_drive: 0,
        emp_nova: 0,
        trajectory_computer: 0,
      },
      perks: {
        armor_plating: 2,
        hyper_magnet: 1,
      },
    },
  });
  const p = state.player;

  assert.equal(getShipThrust(p), 280 * (1 + 2 * 0.22) * p.bonuses.thrustMul);
  assert.equal(getShipBrakeAccel(p), 360 * (1 + 3 * 0.3) * p.bonuses.thrustMul);

  const tol = getDockTolerances(p);
  assert.equal(tol.maxDistance, 54 * (1 + 3 * 0.18));
  assert.equal(tol.maxRelSpeed, 58 * (1 + 3 * 0.18));

  assert.equal(
    getMagnetRadius(p),
    95 *
      (1 + 2 * 0.45) *
      p.bonuses.magnetMul *
      (1 + PERK_BALANCE.hyperMagnetRadiusPerStack),
  );

  assert.equal(
    getMaxHull(p),
    Math.round((100 + 2 * 25) * p.bonuses.hullMul + 2 * PERK_BALANCE.armorPlatingHullBonus),
  );
  assert.equal(getMaxShield(p), Math.round((80 + 2 * 28) * p.bonuses.shieldMul));
  assert.equal(getCargoCapacity(p), 12 + 3 * 4);
});
