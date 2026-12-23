import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeEnemySensorResolveRate,
  configureSpawnedEnemy,
  createEnemy,
  ELITE_AFFIXES as ENEMIES_ELITE_AFFIXES,
  ENEMY_BALANCE as ENEMIES_BALANCE,
  ENEMY_ORDER as ENEMIES_ORDER,
  ENEMY_SPECS as ENEMIES_SPECS,
  SNIPER_CHARGE_DURATION as ENEMIES_SNIPER_CHARGE_DURATION,
  updateEnemySensorClarity,
} from '../src/game/enemies';
import {
  ELITE_AFFIXES,
  ENEMY_BALANCE,
  ENEMY_ORDER,
  ENEMY_SPECS,
  SNIPER_CHARGE_DURATION,
} from '../src/game/enemyConfig';
import { MINIMAP_LOCAL_RANGE } from '../src/ui/minimap';

test('enemyConfig exposes complete and valid enemy class specs', () => {
  assert.equal(ENEMY_ORDER.length, Object.keys(ENEMY_SPECS).length);

  for (const type of ENEMY_ORDER) {
    const spec = ENEMY_SPECS[type];
    assert.ok(spec, `Missing enemy spec for ${type}`);
    assert.equal(spec.type, type);
    assert.ok(spec.radius > 0, `${type} radius must be positive`);
    assert.ok(spec.hp > 0, `${type} hp must be positive`);
    assert.ok(spec.thrust > 0, `${type} thrust must be positive`);
    assert.ok(spec.maxRelSpeed > 0, `${type} maxRelSpeed must be positive`);
    assert.ok(spec.standOffDistance > 0, `${type} standOffDistance must be positive`);
    assert.ok(spec.ramDamage > 0, `${type} ramDamage must be positive`);
    assert.ok(spec.debrisValue > 0, `${type} debrisValue must be positive`);
    assert.ok(spec.debrisCount >= 1, `${type} debrisCount must be >= 1`);
    assert.ok(spec.xpValue > 0, `${type} xpValue must be positive`);
    assert.ok(spec.scoreValue > 0, `${type} scoreValue must be positive`);

    if (spec.burstCount > 0) {
      assert.ok(spec.fireCooldown > 0, `${type} fireCooldown must be positive`);
      assert.ok(spec.fireRange > 0, `${type} fireRange must be positive`);
      assert.ok(spec.boltSpeed > 0, `${type} boltSpeed must be positive`);
      assert.ok(spec.boltDamage > 0, `${type} boltDamage must be positive`);
      assert.ok(spec.boltRadius > 0, `${type} boltRadius must be positive`);
    }
  }
});

test('enemies module re-exports enemyConfig as single source of truth', () => {
  assert.equal(ENEMIES_SPECS, ENEMY_SPECS);
  assert.equal(ENEMIES_ORDER, ENEMY_ORDER);
  assert.equal(ENEMIES_BALANCE, ENEMY_BALANCE);
  assert.equal(ENEMIES_ELITE_AFFIXES, ELITE_AFFIXES);
  assert.equal(ENEMIES_SNIPER_CHARGE_DURATION, SNIPER_CHARGE_DURATION);
  assert.equal(SNIPER_CHARGE_DURATION, ENEMY_BALANCE.combat.sniperChargeDuration);
});

test('configureSpawnedEnemy applies ENEMY_BALANCE elite multipliers', () => {
  const base = createEnemy('e-1', 'interceptor', 'pursuer', 0, 0, 0, 0);
  const baseHp = base.hp;
  const baseRadius = base.radius;

  configureSpawnedEnemy(base, 'standard', 1, true);

  assert.ok(base.eliteAffix && ELITE_AFFIXES.includes(base.eliteAffix));
  assert.equal(base.hp, Math.max(1, Math.round(baseHp * ENEMY_BALANCE.elites.hpMul * 10) / 10));
  assert.equal(base.radius, baseRadius * ENEMY_BALANCE.elites.radiusMul);
});

test('ENEMY_BALANCE limits, aggro and dodge thresholds remain coherent', () => {
  assert.ok(ENEMY_BALANCE.limits.maxTotalEnemies >= ENEMY_BALANCE.limits.maxActivePursuers);
  assert.ok(
    ENEMY_BALANCE.limits.pursuerDespawnDist > ENEMY_BALANCE.limits.disengagedPursuerDespawnDist,
  );
  assert.ok(ENEMY_BALANCE.aggro.pursuerForceDisengageDist > ENEMY_BALANCE.aggro.pursuerFleePlayerDist);
  assert.ok(ENEMY_BALANCE.dodge.maxTimeToImpact > ENEMY_BALANCE.dodge.minTimeToImpact);
  assert.ok(
    ENEMY_BALANCE.scaling.cryoSlowSpeedMul > 0 && ENEMY_BALANCE.scaling.cryoSlowSpeedMul < 1,
  );
});

test('swarmer fires light low-ROF, low-damage shots compared to interceptor', () => {
  const swarmer = ENEMY_SPECS.swarmer;
  const interceptor = ENEMY_SPECS.interceptor;
  assert.ok(swarmer.burstCount >= 1);
  assert.ok(swarmer.boltDamage > 0 && swarmer.boltDamage < interceptor.boltDamage);
  assert.ok(swarmer.fireCooldown > interceptor.fireCooldown);
  assert.ok(swarmer.fireRange > 0);
});

test('sensor detection ranges are coherent with weapons, spawning and local minimap', () => {
  const det = ENEMY_BALANCE.detection;
  const maxEnemyFireRange = Math.max(...ENEMY_ORDER.map((t) => ENEMY_SPECS[t].fireRange));

  assert.ok(det.sharpDistance > maxEnemyFireRange, 'sharpDistance must exceed all enemy weapon ranges');
  assert.ok(det.sharpDistance > MINIMAP_LOCAL_RANGE, 'sharpDistance must exceed local minimap radar range');
  assert.ok(
    det.sharpDistance < ENEMY_BALANCE.spawning.squadSpawnDistMin,
    'squads must spawn outside sharpDistance as blurry radar signatures',
  );
  assert.ok(det.farDistance > det.sharpDistance);
  assert.ok(det.maxScanDistance >= det.farDistance);
  assert.ok(det.nearResolveRate > det.farResolveRate && det.farResolveRate > 0);
  assert.ok(det.hullRevealThreshold > 0 && det.hullRevealThreshold < det.detailRevealThreshold);
  assert.ok(det.detailRevealThreshold < 1);
});

test('enemy sensorClarity starts at 0, resolves faster up close, and eventually resolves at long range', () => {
  const det = ENEMY_BALANCE.detection;
  const nearEnemy = createEnemy('e-near', 'interceptor', 'pursuer', 0, 0, 0, 0);
  const farEnemy = createEnemy('e-far', 'interceptor', 'pursuer', 0, 0, 0, 0);
  const outOfRangeEnemy = createEnemy('e-out', 'interceptor', 'guardian', 0, 0, 0, 0);

  assert.equal(nearEnemy.sensorClarity, 0);

  const nearRate = computeEnemySensorResolveRate(det.sharpDistance * 0.8);
  const midRate = computeEnemySensorResolveRate((det.sharpDistance + det.farDistance) * 0.5);
  const farRate = computeEnemySensorResolveRate(det.farDistance);
  const outRate = computeEnemySensorResolveRate(det.maxScanDistance + 100);

  assert.ok(nearRate > midRate && midRate > farRate && farRate > 0);
  assert.equal(outRate, 0);

  updateEnemySensorClarity(nearEnemy, det.sharpDistance, 0.3);
  updateEnemySensorClarity(farEnemy, det.farDistance, 0.3);
  updateEnemySensorClarity(outOfRangeEnemy, det.maxScanDistance + 500, 5.0);

  assert.ok(nearEnemy.sensorClarity > farEnemy.sensorClarity);
  assert.ok(farEnemy.sensorClarity > 0);
  assert.equal(outOfRangeEnemy.sensorClarity, 0);

  // Even far away, the enemy eventually reaches full clarity (clamped at 1).
  updateEnemySensorClarity(farEnemy, det.farDistance, 20);
  assert.equal(farEnemy.sensorClarity, 1);
});
