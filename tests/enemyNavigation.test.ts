import assert from 'node:assert/strict';
import test from 'node:test';

import { createStepContext } from '../src/core/context';
import {
  createEnemy,
  ENEMY_BALANCE,
  ENEMY_SPECS,
  SNIPER_CHARGE_DURATION,
  stepEnemies,
} from '../src/game/enemies';
import {
  computeBodyAvoidanceAccel,
  computeBoidSeparation,
  computeLosDetourDirection,
  computeProjectileDodge,
  hasClearLineOfFire,
} from '../src/game/enemyNavigation';
import type { Projectile } from '../src/game/types';
import { createTrailBuffer } from '../src/simulation/body';
import type { PhysicsConfig } from '../src/simulation/physics';
import { createNoopSound, createTestBody, createTestState } from './helpers/fixtures';

const PHYSICS: PhysicsConfig = { G: 1000, softening: 1.2 };
const DT = 1 / 120;
const noopSound = createNoopSound();

test('hasClearLineOfFire returns false when a planet blocks the segment and true when clear', () => {
  const blocker = createTestBody({
    id: 'pl-block',
    type: 'planet',
    radius: 20,
    position: { x: 100, y: 0 },
  });

  assert.equal(hasClearLineOfFire(0, 0, 200, 0, [blocker]), false);
  assert.equal(hasClearLineOfFire(0, 60, 200, 60, [blocker]), true);
  // Body behind the target does not block the segment
  assert.equal(hasClearLineOfFire(0, 0, 60, 0, [blocker]), true);
});

test('computeLosDetourDirection routes tangentially around a blocking body and preserves side hysteresis', () => {
  const planet = createTestBody({
    id: 'pl-mid',
    type: 'planet',
    radius: 25,
    position: { x: 150, y: 5 },
  });
  const enemy = createEnemy('e-detour', 'interceptor', 'pursuer', 0, 0, 0, 0);

  const res1 = computeLosDetourDirection(enemy, 1, 0, 350, [planet]);
  assert.equal(res1.active, true);
  assert.equal(res1.blockingBody?.id, planet.id);
  assert.equal(enemy.evadeBodyId, planet.id);
  const committedSide = enemy.evadeSide;
  assert.ok(committedSide === 1 || committedSide === -1);
  // Detour direction must have a significant lateral component perpendicular to (1, 0)
  assert.ok(Math.abs(res1.dirY) > 0.2, `Expected tangential Y component, got ${res1.dirY}`);
  const mag = Math.hypot(res1.dirX, res1.dirY);
  assert.ok(Math.abs(mag - 1) < 1e-4);

  // Even if planet shifts slightly to the other side of the line, committed evadeSide is preserved
  planet.position.y = -5;
  const res2 = computeLosDetourDirection(enemy, 1, 0, 350, [planet]);
  assert.equal(res2.active, true);
  assert.equal(enemy.evadeSide, committedSide);
});

test('computeBodyAvoidanceAccel accelerates away from head-on impending planet collision and resists close gravity well', () => {
  const planet = createTestBody({
    id: 'pl-hazard',
    type: 'planet',
    mass: 150,
    radius: 24,
    position: { x: 140, y: 0 },
  });

  // Head-on dive toward planet (Layer B CPA prediction)
  const divingEnemy = createEnemy('e-dive', 'interceptor', 'pursuer', 0, 0, 120, 0);
  const cpaRes = computeBodyAvoidanceAccel(
    divingEnemy,
    [planet],
    PHYSICS,
    divingEnemy.thrust,
    DT,
    false,
    null,
  );
  assert.ok(cpaRes.strongestThreat > 0);
  assert.equal(cpaRes.closestThreatBodyId, planet.id);
  assert.ok(cpaRes.accX < 0, `Expected braking push away from planet (-X), got ${cpaRes.accX}`);

  // Deep inside safe clearance / gravity well moving inward (Layer C hard clearance)
  const trappedEnemy = createEnemy('e-trap', 'gunship', 'pursuer', 110, 0, 40, 0);
  const wellRes = computeBodyAvoidanceAccel(
    trappedEnemy,
    [planet],
    PHYSICS,
    trappedEnemy.thrust,
    DT,
    false,
    null,
  );
  assert.ok(wellRes.strongestThreat >= 1.0);
  assert.ok(wellRes.accX < -trappedEnemy.thrust, 'Expected strong outward gravity-well escape accel');
});

test('computeProjectileDodge triggers a lateral dodge direction perpendicular to an incoming player projectile', () => {
  const enemy = createEnemy('e-dodge', 'swarmer', 'pursuer', 120, 0, 0, 0);
  enemy.alerted = true;
  enemy.dodgeCooldown = 0;
  enemy.dodgeTimer = 0;

  const incoming: Projectile = {
    id: 'p-in',
    owner: 'player',
    position: { x: 0, y: 2 },
    prevPosition: { x: 0, y: 2 },
    velocity: { x: 500, y: 0 },
    radius: 3,
    damage: 1,
    gravityScale: 1,
    age: 0,
    maxAge: 2,
    color: 0xffffff,
    pierceLeft: 1,
    splashRadius: 0,
    homingTurnRate: 0,
    vortexPullRadius: 0,
    bouncesLeft: 0,
    hitEnemyIds: new Set(),
    trail: createTrailBuffer(4),
  };

  // Trigger tick: rng() = 0 ensures dodge roll succeeds
  computeProjectileDodge(enemy, [incoming], enemy.thrust, DT, () => 0);

  assert.ok((enemy.dodgeTimer ?? 0) > 0, 'Expected dodgeTimer to be activated');
  assert.ok((enemy.dodgeCooldown ?? 0) > 0, 'Expected dodgeCooldown to be set');
  // Projectile moves along +X, so perpendicular dodge direction should be along +/-Y
  assert.ok(Math.abs(enemy.dodgeDirX ?? 1) < 1e-6);
  assert.ok(Math.abs(Math.abs(enemy.dodgeDirY ?? 0) - 1) < 1e-6);

  // Subsequent tick applies lateral dodge acceleration
  const accel = computeProjectileDodge(enemy, [incoming], enemy.thrust, DT, () => 0);
  assert.equal(accel.x, 0);
  assert.ok(
    Math.abs(Math.abs(accel.y) - enemy.thrust * ENEMY_BALANCE.dodge.thrustMul) < 1e-6,
    `Expected lateral dodge accel ${enemy.thrust * ENEMY_BALANCE.dodge.thrustMul}, got ${accel.y}`,
  );
});

test('computeBoidSeparation pushes overlapping enemies apart', () => {
  const e0 = createEnemy('e-0', 'swarmer', 'pursuer', 10, 0, 0, 0);
  const e1 = createEnemy('e-1', 'swarmer', 'pursuer', 16, 0, 0, 0);
  const enemies = [e0, e1];

  const sep0 = computeBoidSeparation(e0, 0, enemies, enemies.length);
  const sep1 = computeBoidSeparation(e1, 1, enemies, enemies.length);

  assert.ok(sep0.x < 0, `Expected e0 pushed left (-X), got ${sep0.x}`);
  assert.ok(sep1.x > 0, `Expected e1 pushed right (+X), got ${sep1.x}`);
  assert.equal(sep0.y, 0);
  assert.equal(sep1.y, 0);
});

test('stepEnemies sniper charges laser and fires a high-speed sniper projectile once charge completes', () => {
  const state = createTestState();
  const sniper = createEnemy('sn-1', 'sniper', 'pursuer', 400, 0, 0, 0);
  sniper.alerted = true;
  sniper.fireCooldown = 0;
  state.enemies = [sniper];

  let sniperWarnCount = 0;
  const sound = {
    ...noopSound,
    playSniperWarn: () => {
      sniperWarnCount++;
    },
  };
  const ctx = createStepContext(PHYSICS, sound, [], () => 0.5);

  // First tick starts sniper charge and plays warning
  stepEnemies(state, [], 0.05, 0.05, ctx);
  assert.equal(sniperWarnCount, 1);
  assert.equal(sniper.sniperChargeTimer, SNIPER_CHARGE_DURATION);
  assert.equal(state.projectiles.length, 0);

  // Advance through remaining charge duration
  stepEnemies(state, [], SNIPER_CHARGE_DURATION + 0.01, 0.01, ctx);
  assert.ok(sniper.sniperChargeTimer <= 0);
  assert.equal(state.projectiles.length, 1);
  const bolt = state.projectiles[0];
  assert.equal(bolt.owner, 'enemy');
  assert.equal(bolt.damage, ENEMY_SPECS.sniper.boltDamage);
  const speed = Math.hypot(bolt.velocity.x - sniper.velocity.x, bolt.velocity.y - sniper.velocity.y);
  assert.ok(
    Math.abs(speed - ENEMY_SPECS.sniper.boltSpeed) < 1e-3,
    `Expected sniper boltSpeed ${ENEMY_SPECS.sniper.boltSpeed}, got ${speed}`,
  );
});
