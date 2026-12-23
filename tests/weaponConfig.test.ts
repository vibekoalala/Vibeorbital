import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getDamageMultiplier,
  getFireRateMultiplier,
  getMuzzleSpeedMultiplier,
  WEAPON_BALANCE as CATALOG_WEAPON_BALANCE,
  WEAPON_ORDER as CATALOG_WEAPON_ORDER,
  WEAPONS as CATALOG_WEAPONS,
} from '../src/game/catalog';
import { createPlayerShip } from '../src/game/ship';
import { WEAPON_BALANCE, WEAPON_ORDER, WEAPONS } from '../src/game/weaponConfig';
import { MAX_PROJECTILES } from '../src/game/weapons';

test('weaponConfig exposes complete and valid weapon specs', () => {
  assert.equal(WEAPON_ORDER.length, Object.keys(WEAPONS).length);

  for (const id of WEAPON_ORDER) {
    const spec = WEAPONS[id];
    assert.ok(spec, `Missing weapon spec for ${id}`);
    assert.equal(spec.id, id);
    assert.ok(spec.damage > 0, `${id} damage must be positive`);
    assert.ok(spec.fireRate > 0, `${id} fireRate must be positive`);
    assert.ok(spec.muzzleSpeed > 0, `${id} muzzleSpeed must be positive`);
    assert.ok(spec.count >= 1, `${id} count must be >= 1`);
    assert.ok(spec.radius > 0, `${id} radius must be positive`);
    assert.ok(spec.maxAge > 0, `${id} maxAge must be positive`);
    assert.ok(spec.pierce >= 1, `${id} pierce must be >= 1`);
    assert.ok(spec.splashRadius >= 0, `${id} splashRadius must be >= 0`);
  }
});

test('catalog and weapons modules share weaponConfig as single source of truth', () => {
  assert.equal(CATALOG_WEAPONS, WEAPONS);
  assert.equal(CATALOG_WEAPON_ORDER, WEAPON_ORDER);
  assert.equal(CATALOG_WEAPON_BALANCE, WEAPON_BALANCE);
  assert.equal(MAX_PROJECTILES, WEAPON_BALANCE.projectiles.maxActive);
});

test('weapon upgrade multipliers use WEAPON_BALANCE.upgrades parameters', () => {
  const player = createPlayerShip(null, null, [], { G: 1, softening: 1 });
  player.upgrades.overclock = 2;
  player.upgrades.caliber = 3;

  const expectedFireRate =
    (1 + 2 * WEAPON_BALANCE.upgrades.overclockFireRatePerLevel) * player.bonuses.fireRateMul;
  const expectedDamage =
    (1 + 3 * WEAPON_BALANCE.upgrades.caliberDamagePerLevel) * player.bonuses.damageMul;
  const expectedMuzzleSpeed = 1 + 3 * WEAPON_BALANCE.upgrades.caliberMuzzleSpeedPerLevel;

  assert.equal(getFireRateMultiplier(player), expectedFireRate);
  assert.equal(getDamageMultiplier(player), expectedDamage);
  assert.equal(getMuzzleSpeedMultiplier(player), expectedMuzzleSpeed);
});

test('WEAPON_BALANCE homing, splash and vortex thresholds remain coherent', () => {
  assert.ok(WEAPON_BALANCE.homing.retainRange >= WEAPON_BALANCE.homing.acquireRange);
  assert.ok(WEAPON_BALANCE.homing.maxTimeToGo > WEAPON_BALANCE.homing.minTimeToGo);
  assert.ok(WEAPON_BALANCE.homing.responseTau > 0);
  assert.ok(WEAPON_BALANCE.splash.edgeFalloff >= 0 && WEAPON_BALANCE.splash.edgeFalloff <= 1);
  assert.ok(
    WEAPON_BALANCE.splash.singularityEdgeFalloff >= 0 &&
      WEAPON_BALANCE.splash.singularityEdgeFalloff <= 1,
  );
  assert.ok(WEAPON_BALANCE.vortex.consumeEnemyProjectileRadius > 0);
  assert.ok(WEAPON_BALANCE.vortex.enemyPullForce > 0);
  assert.ok(WEAPON_BALANCE.vortex.enemyVelocityDamping > 0);
  assert.ok(WEAPON_BALANCE.vortex.centerDamageRateMul > WEAPON_BALANCE.vortex.edgeDamageRateMul);
  assert.ok(WEAPON_BALANCE.vortex.edgeDamageRateMul > 0);
});
