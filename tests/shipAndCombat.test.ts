import assert from 'node:assert/strict';
import test from 'node:test';

import { NOOP_AUDIO } from '../src/core/audio';
import { createStepContext } from '../src/core/context';
import { tryTriggerWarpDash } from '../src/game/abilities';
import { getDamageMultiplier, getFireRateMultiplier, WEAPONS } from '../src/game/catalog';
import { createEnemy } from '../src/game/enemyFactory';
import { PERK_BALANCE } from '../src/game/rogueliteConfig';
import {
  applyDamageToPlayer,
  computePlayerDamageSplit,
  SOLAR_BOUNCE_ESCAPE_RATIO,
  SOLAR_BOUNCE_MIN_RADIAL_RATIO,
  SOLAR_IMPACT_DAMAGE_PER_SPEED,
  SOLAR_IMPACT_MAX_DAMAGE,
  SOLAR_IMPACT_MIN_DAMAGE,
  stepPlayerShip,
} from '../src/game/ship';
import type { PlayerControlsState, Projectile } from '../src/game/types';
import { WEAPON_BALANCE } from '../src/game/weaponConfig';
import {
  computeSingularityVortexDps,
  stepProjectiles,
  tryFirePlayerWeapon,
} from '../src/game/weapons';
import { createTrailBuffer } from '../src/simulation/body';
import type { PhysicsConfig } from '../src/simulation/physics';
import { createTestBody, createTestState } from './helpers/fixtures';
import type { Asteroid } from '../src/game/types';

function makeAsteroid(id: string, x: number, y: number, radius = 12, hp = 50): Asteroid {
  return {
    id,
    position: { x, y },
    prevPosition: { x, y },
    velocity: { x: 0, y: 0 },
    radius,
    hp,
    maxHp: hp,
    rotation: 0,
    rotSpeed: 0,
    vertices: [1, 1, 1, 1, 1, 1],
    rich: false,
    debrisValue: 5,
    color: 0xaaaaaa,
  };
}

const PHYSICS: PhysicsConfig = { G: 1000, softening: 1.2 };
const DT = 1 / 60;

function makeProjectile(overrides: Partial<Projectile> = {}): Projectile {
  const pos = overrides.position ? { ...overrides.position } : { x: 0, y: 0 };
  const prevPos = overrides.prevPosition ? { ...overrides.prevPosition } : { ...pos };
  const vel = overrides.velocity ? { ...overrides.velocity } : { x: 0, y: 0 };
  return {
    id: overrides.id ?? 'p-1',
    owner: overrides.owner ?? 'player',
    weaponId: overrides.weaponId ?? 'pulse_cannon',
    radius: overrides.radius ?? 3,
    damage: overrides.damage ?? 10,
    gravityScale: overrides.gravityScale ?? 0,
    age: overrides.age ?? 0,
    maxAge: overrides.maxAge ?? 2,
    color: overrides.color ?? 0x56cfe1,
    pierceLeft: overrides.pierceLeft ?? 1,
    splashRadius: overrides.splashRadius ?? 0,
    homingTurnRate: overrides.homingTurnRate ?? 0,
    vortexPullRadius: overrides.vortexPullRadius ?? 0,
    bouncesLeft: overrides.bouncesLeft ?? 0,
    hitEnemyIds: overrides.hitEnemyIds ?? new Set<string>(),
    trail: overrides.trail ?? createTrailBuffer(8),
    ...overrides,
    position: pos,
    prevPosition: prevPos,
    velocity: vel,
  };
}

// ---------------------------------------------------------------------------
// computePlayerDamageSplit & applyDamageToPlayer
// ---------------------------------------------------------------------------

test('computePlayerDamageSplit splits shield and hull damage and applies armor_plating reduction', () => {
  const unarmored = computePlayerDamageSplit(50, 30, 0);
  assert.equal(unarmored.effectiveDamage, 50);
  assert.equal(unarmored.shieldLoss, 30);
  assert.equal(unarmored.hullLoss, 20);
  assert.equal(unarmored.shieldBroke, true);

  const absorbedOnly = computePlayerDamageSplit(20, 30, 0);
  assert.equal(absorbedOnly.shieldLoss, 20);
  assert.equal(absorbedOnly.hullLoss, 0);
  assert.equal(absorbedOnly.shieldBroke, false);

  const armored = computePlayerDamageSplit(100, 50, 2);
  const expectedEff = 100 * Math.pow(1 - PERK_BALANCE.armorPlatingDamageReductionPerStack, 2);
  assert.ok(Math.abs(armored.effectiveDamage - expectedEff) < 1e-9);
  assert.equal(armored.shieldLoss, 50);
  assert.ok(Math.abs(armored.hullLoss - (expectedEff - 50)) < 1e-9);
  assert.equal(armored.shieldBroke, true);
});

test('applyDamageToPlayer respects invincibility and damageCooldown', () => {
  const invState = createTestState({
    player: { invincible: true, shield: 80, hull: 100 },
  });
  const ctxInv = createStepContext(PHYSICS, NOOP_AUDIO, []);

  applyDamageToPlayer(invState, 60, 0, 0, ctxInv);
  assert.equal(invState.player.shield, 80);
  assert.equal(invState.player.hull, 100);
  assert.equal(ctxInv.effects[0].kind, 'shield_hit');

  const cdState = createTestState({
    player: { damageCooldown: 0.15, shield: 80, hull: 100 },
  });
  const ctxCd = createStepContext(PHYSICS, NOOP_AUDIO, []);
  applyDamageToPlayer(cdState, 60, 0, 0, ctxCd);
  assert.equal(cdState.player.shield, 80);
  assert.equal(cdState.player.hull, 100);
  assert.equal(ctxCd.effects.length, 0);
});

test('applyDamageToPlayer handles armor_plating, shield-to-hull overflow, and triggers Game Over at 0 hull', () => {
  const state = createTestState({
    player: {
      shield: 20,
      hull: 50,
      perks: { armor_plating: 1 },
    },
  });
  const ctx = createStepContext(PHYSICS, NOOP_AUDIO, []);

  // Raw 100 with 1 armor_plating stack -> 80 effective -> 20 shield + 60 hull -> hull hits 0
  applyDamageToPlayer(state, 100, 5, 5, ctx);

  assert.equal(state.player.shield, 0);
  assert.equal(state.player.hull, 0);
  assert.equal(state.player.gameOver, true);
  assert.equal(state.player.runEndReason, 'destroyed');
  assert.ok(ctx.effects.some((e) => e.kind === 'hit'));
  assert.ok(ctx.effects.some((e) => e.kind === 'enemy_explode'));
});

test('computePlayerDamageSplit supports shieldGating to block overflow into hull when shield > 0', () => {
  const gatedBreak = computePlayerDamageSplit(36, 5, 0, true);
  assert.equal(gatedBreak.shieldLoss, 5);
  assert.equal(gatedBreak.hullLoss, 0);
  assert.equal(gatedBreak.shieldBroke, true);

  const gatedNoShield = computePlayerDamageSplit(36, 0, 0, true);
  assert.equal(gatedNoShield.shieldLoss, 0);
  assert.equal(gatedNoShield.hullLoss, 36);
  assert.equal(gatedNoShield.shieldBroke, false);

  const ungatedBreak = computePlayerDamageSplit(36, 5, 0, false);
  assert.equal(ungatedBreak.shieldLoss, 5);
  assert.equal(ungatedBreak.hullLoss, 31);
  assert.equal(ungatedBreak.shieldBroke, true);
});

test('stepPlayerShip sun collision applies sub-escape bounce, speed-scaled damage, and solar shield gating', () => {
  const idleControls: PlayerControlsState = {
    up: false,
    down: false,
    left: false,
    right: false,
    boost: false,
    brake: false,
    firing: false,
    aimWorldX: 100,
    aimWorldY: 0,
  };

  const sun = createTestBody({
    id: 'sun-1',
    type: 'sun',
    mass: 20_000,
    radius: 25,
    position: { x: 0, y: 0 },
    velocity: { x: 0, y: 0 },
  });
  const minDist = sun.radius + 5;
  const escapeSpeed = Math.sqrt((2 * PHYSICS.G * sun.mass) / minDist);

  // 1) Grazing hit with tiny remaining shield -> shield breaks to 0, hull stays intact, radial bounce >= SOLAR_BOUNCE_ESCAPE_RATIO * escapeSpeed
  const grazeState = createTestState({
    player: {
      position: { x: minDist - 1, y: 0 },
      velocity: { x: -120, y: 0 },
      shield: 4,
      hull: 100,
    },
  });
  stepPlayerShip(grazeState, idleControls, [sun], [], DT, DT, createStepContext(PHYSICS, NOOP_AUDIO, []));
  assert.equal(grazeState.player.shield, 0);
  assert.equal(grazeState.player.hull, 100);
  assert.ok(grazeState.player.velocity.x >= escapeSpeed * SOLAR_BOUNCE_ESCAPE_RATIO - 25);
  assert.ok(grazeState.player.velocity.x < escapeSpeed);

  // 2) Unshielded grazing hit (shield broken / in regen delay, negligible physDt) -> SOLAR_IMPACT_MIN_DAMAGE
  const grazeUnshielded = createTestState({
    player: {
      position: { x: minDist - 1, y: 0 },
      velocity: { x: -100, y: 0 },
      shield: 0,
      shieldRegenDelayTimer: 2.8,
      hull: 100,
    },
  });
  stepPlayerShip(
    grazeUnshielded,
    idleControls,
    [sun],
    [],
    DT,
    1e-6,
    createStepContext(PHYSICS, NOOP_AUDIO, []),
  );
  assert.equal(grazeUnshielded.player.hull, 100 - SOLAR_IMPACT_MIN_DAMAGE);

  // 3) Hard headfirst dive unshielded -> higher speed-scaled damage capped at SOLAR_IMPACT_MAX_DAMAGE
  const diveState = createTestState({
    player: {
      position: { x: minDist - 1, y: 0 },
      velocity: { x: -1200, y: 0 },
      shield: 0,
      shieldRegenDelayTimer: 2.8,
      hull: 100,
    },
  });
  stepPlayerShip(
    diveState,
    idleControls,
    [sun],
    [],
    DT,
    1e-6,
    createStepContext(PHYSICS, NOOP_AUDIO, []),
  );
  assert.ok(
    Math.abs(
      diveState.player.hull -
        (100 - Math.min(SOLAR_IMPACT_MAX_DAMAGE, Math.max(SOLAR_IMPACT_MIN_DAMAGE, 1200 * SOLAR_IMPACT_DAMAGE_PER_SPEED))),
    ) < 1e-4,
  );
  assert.ok(diveState.player.hull < grazeUnshielded.player.hull);

  // 4) Tangential orbital graze -> radial kick is budgeted so total post-bounce speed stays sub-escape
  const vtOrbital = escapeSpeed * 0.707;
  const tangentialState = createTestState({
    player: {
      position: { x: minDist - 1, y: 0 },
      velocity: { x: -80, y: vtOrbital },
      shield: 20,
      hull: 100,
    },
  });
  stepPlayerShip(
    tangentialState,
    idleControls,
    [sun],
    [],
    DT,
    1e-6,
    createStepContext(PHYSICS, NOOP_AUDIO, []),
  );
  const postSpeed = Math.hypot(tangentialState.player.velocity.x, tangentialState.player.velocity.y);
  assert.ok(
    postSpeed <= escapeSpeed * SOLAR_BOUNCE_ESCAPE_RATIO + 1,
    `expected tangential bounce speed ${postSpeed} <= ${escapeSpeed * SOLAR_BOUNCE_ESCAPE_RATIO}`,
  );
  assert.ok(
    tangentialState.player.velocity.x >= escapeSpeed * SOLAR_BOUNCE_MIN_RADIAL_RATIO,
    'expected positive radial nudge to clear surface',
  );
  assert.ok(
    tangentialState.player.velocity.x < escapeSpeed * SOLAR_BOUNCE_ESCAPE_RATIO * 0.8,
    'expected smaller radial kick than a head-on impact',
  );
});

test('stepPlayerShip planet collision still overflows shield damage into hull', () => {
  const idleControls: PlayerControlsState = {
    up: false,
    down: false,
    left: false,
    right: false,
    boost: false,
    brake: false,
    firing: false,
    aimWorldX: 100,
    aimWorldY: 0,
  };
  const planet = createTestBody({
    id: 'pl-1',
    type: 'planet',
    mass: 40,
    radius: 10,
    position: { x: 0, y: 0 },
    velocity: { x: 0, y: 0 },
  });
  const state = createTestState({
    player: {
      position: { x: 14, y: 0 },
      velocity: { x: -200, y: 0 },
      shield: 3,
      hull: 100,
    },
  });
  stepPlayerShip(state, idleControls, [planet], [], DT, DT, createStepContext(PHYSICS, NOOP_AUDIO, []));
  assert.equal(state.player.shield, 0);
  assert.ok(state.player.hull < 100);
});

// ---------------------------------------------------------------------------
// tryTriggerWarpDash + warp_shock
// ---------------------------------------------------------------------------

test('tryTriggerWarpDash with warp_shock damages and stuns nearby enemies at destination', () => {
  const state = createTestState({
    player: {
      position: { x: 0, y: 0 },
      energy: 100,
      upgrades: {
        thrusters: 0,
        stabilizer: 0,
        overclock: 0,
        caliber: 0,
        magnet: 0,
        shields: 0,
        reactor: 0,
        drones: 0,
        warp_drive: 1,
        emp_nova: 0,
        trajectory_computer: 0,
      },
      perks: { warp_shock: 2 },
    },
  });
  const nearTarget = createEnemy('near-1', 'gunship', 'pursuer', 220, 0, 0, 0);
  nearTarget.hp = 50;
  nearTarget.maxHp = 50;
  const farTarget = createEnemy('far-1', 'gunship', 'pursuer', 600, 0, 0, 0);
  farTarget.hp = 50;
  farTarget.maxHp = 50;
  state.enemies = [nearTarget, farTarget];

  const ctx = createStepContext(PHYSICS, NOOP_AUDIO, []);
  const triggered = tryTriggerWarpDash(state, 200, 0, [], ctx);

  assert.equal(triggered, true);
  assert.equal(state.player.position.x, 200);
  const expectedDamage =
    PERK_BALANCE.warpShockBaseDamage * 2 * getDamageMultiplier(state.player);
  assert.equal(nearTarget.hp, 50 - expectedDamage);
  assert.equal(nearTarget.stunTimer, PERK_BALANCE.warpShockStunDuration);
  assert.equal(farTarget.hp, 50);
  assert.equal(farTarget.stunTimer, 0);
  assert.ok(ctx.effects.some((e) => e.kind === 'emp_nova'));
});

// ---------------------------------------------------------------------------
// tryFirePlayerWeapon
// ---------------------------------------------------------------------------

test('tryFirePlayerWeapon respects cooldown and multishot projectile count and damage scaling', () => {
  const state = createTestState({
    player: {
      equippedWeapon: 'pulse_cannon',
      perks: { multishot: 2 },
    },
  });
  const ctx = createStepContext(PHYSICS, NOOP_AUDIO, [], () => 0.5);

  tryFirePlayerWeapon(state, true, ctx);
  assert.equal(state.projectiles.length, 3);
  assert.ok(state.player.fireCooldown > 0);

  const expectedDmg =
    WEAPONS.pulse_cannon.damage *
    getDamageMultiplier(state.player) *
    Math.pow(WEAPON_BALANCE.modifiers.multishotDamagePerStack, 2);
  for (const p of state.projectiles) {
    assert.ok(Math.abs(p.damage - expectedDmg) < 1e-9);
  }

  // Firing while on cooldown produces no additional projectiles
  tryFirePlayerWeapon(state, true, ctx);
  assert.equal(state.projectiles.length, 3);
});

test('tryFirePlayerWeapon applies deterministic crit_lens when rng returns 0', () => {
  const state = createTestState({
    player: {
      equippedWeapon: 'pulse_cannon',
      perks: { crit_lens: 1 },
    },
  });
  const ctxCrit = createStepContext(PHYSICS, NOOP_AUDIO, [], () => 0);

  tryFirePlayerWeapon(state, true, ctxCrit);
  assert.equal(state.projectiles.length, 1);
  assert.equal(state.projectiles[0].isCrit, true);
  assert.equal(
    state.projectiles[0].damage,
    WEAPONS.pulse_cannon.damage * WEAPON_BALANCE.modifiers.critDamageMul,
  );
  assert.equal(state.projectiles[0].color, WEAPON_BALANCE.modifiers.critColor);

  const nonCritState = createTestState({
    player: {
      equippedWeapon: 'pulse_cannon',
      perks: { crit_lens: 1 },
    },
  });
  const ctxNoCrit = createStepContext(PHYSICS, NOOP_AUDIO, [], () => 0.99);
  tryFirePlayerWeapon(nonCritState, true, ctxNoCrit);
  assert.equal(nonCritState.projectiles[0].isCrit, false);
  assert.equal(nonCritState.projectiles[0].damage, WEAPONS.pulse_cannon.damage);
});

test('tryFirePlayerWeapon scales fire rate with overdrive and solar_mastery', () => {
  const baseState = createTestState({ player: { equippedWeapon: 'pulse_cannon' } });
  const boostedState = createTestState({
    player: {
      equippedWeapon: 'pulse_cannon',
      overdriveTimer: 5,
      solarScoopActive: true,
      perks: { solar_mastery: 2 },
    },
  });
  const ctx = createStepContext(PHYSICS, NOOP_AUDIO, [], () => 0.5);

  tryFirePlayerWeapon(baseState, true, ctx);
  tryFirePlayerWeapon(boostedState, true, ctx);

  const baseRate = WEAPONS.pulse_cannon.fireRate * getFireRateMultiplier(baseState.player);
  const expectedBoostedMul =
    WEAPON_BALANCE.modifiers.overdriveFireRateMul *
    (1 + 2 * WEAPON_BALANCE.modifiers.solarMasteryFireRatePerStack);

  assert.ok(Math.abs(baseState.player.fireCooldown - 1 / baseRate) < 1e-9);
  assert.ok(
    Math.abs(boostedState.player.fireCooldown - 1 / (baseRate * expectedBoostedMul)) < 1e-9,
  );
});

// ---------------------------------------------------------------------------
// stepProjectiles: ricochet, grav_mortar splash, singularity_cannon, cryo_rounds
// ---------------------------------------------------------------------------

test('stepProjectiles destroys ricochet projectiles on planets instead of bouncing', () => {
  const planet = createTestBody({
    id: 'pl-1',
    type: 'planet',
    radius: 20,
    mass: 0,
    position: { x: 50, y: 0 },
  });
  const proj = makeProjectile({
    position: { x: 25, y: 0 },
    velocity: { x: 600, y: 0 },
    radius: 2,
    damage: 10,
    bouncesLeft: 1,
  });
  const state = createTestState({ projectiles: [proj] });
  const ctx = createStepContext({ G: 0, softening: 1 }, NOOP_AUDIO, []);

  stepProjectiles(state, [planet], DT, ctx);

  assert.equal(state.projectiles.length, 0);
  assert.ok(ctx.effects.some((e) => e.kind === 'bullet_impact'));
});

test('stepProjectiles ricochets randomly on enemy and asteroid hits with reduced damage', () => {
  const enemy = createEnemy('e-1', 'dreadnought', 'pursuer', 20, 0, 0, 0);
  enemy.hp = 50;
  enemy.maxHp = 50;

  // rng() === 0.25 => angle = PI / 2 (+Y direction)
  const proj = makeProjectile({
    position: { x: 10, y: 0 },
    velocity: { x: 900, y: 0 },
    radius: 3,
    damage: 10,
    pierceLeft: 1,
    bouncesLeft: 2,
  });
  const state = createTestState({ enemies: [enemy], projectiles: [proj] });
  const ctx = createStepContext({ G: 0, softening: 1 }, NOOP_AUDIO, [], () => 0.25);

  stepProjectiles(state, [], DT, ctx);

  assert.equal(state.projectiles.length, 1);
  assert.equal(proj.bouncesLeft, 1);
  assert.equal(proj.pierceLeft, 1);
  assert.equal(proj.damage, 10 * WEAPON_BALANCE.modifiers.ricochetDamageMul);
  assert.ok(Math.abs(proj.velocity.x) < 1e-6);
  assert.ok(Math.abs(proj.velocity.y - 900) < 1e-6);

  // Next bounce off an asteroid (rng() === 0.5 => angle = PI, -X direction)
  const asteroid = makeAsteroid('a-1', proj.position.x, proj.position.y + 10);
  state.asteroids.push(asteroid);
  const ctx2 = createStepContext({ G: 0, softening: 1 }, NOOP_AUDIO, [], () => 0.5);

  stepProjectiles(state, [], DT, ctx2);

  assert.equal(state.projectiles.length, 1);
  assert.equal(proj.bouncesLeft, 0);
  assert.equal(
    proj.damage,
    10 * WEAPON_BALANCE.modifiers.ricochetDamageMul * WEAPON_BALANCE.modifiers.ricochetDamageMul,
  );
  assert.ok(Math.abs(proj.velocity.x + 900) < 1e-6);
  assert.ok(Math.abs(proj.velocity.y) < 1e-6);
});

test('stepProjectiles ricochets only after the last pierce', () => {
  const e1 = createEnemy('e-1', 'swarmer', 'pursuer', 20, 0, 0, 0);
  e1.hp = 50;
  e1.maxHp = 50;
  const e2 = createEnemy('e-2', 'swarmer', 'pursuer', 65, 0, 0, 0);
  e2.hp = 50;
  e2.maxHp = 50;

  const proj = makeProjectile({
    position: { x: 10, y: 0 },
    velocity: { x: 1800, y: 0 }, // 30 u per DT step
    radius: 3,
    damage: 10,
    pierceLeft: 2,
    bouncesLeft: 1,
  });
  const state = createTestState({ enemies: [e1, e2], projectiles: [proj] });
  const ctx = createStepContext({ G: 0, softening: 1 }, NOOP_AUDIO, [], () => 0.25);

  // Step 1: 10 -> 40, hits e-1 at 20 (pierceLeft 2 -> 1), continues straight without bouncing
  stepProjectiles(state, [], DT, ctx);
  assert.equal(state.projectiles.length, 1);
  assert.equal(proj.pierceLeft, 1);
  assert.equal(proj.bouncesLeft, 1);
  assert.equal(proj.velocity.x, 1800);

  // Step 2: 40 -> 70, hits e-2 at 65 (pierceLeft 1 -> 0), triggers ricochet after final pierce
  stepProjectiles(state, [], DT, ctx);
  assert.equal(state.projectiles.length, 1);
  assert.equal(proj.bouncesLeft, 0);
  assert.equal(proj.pierceLeft, 1);
  assert.ok(Math.abs(proj.velocity.y - 1800) < 1e-6);
});

test('stepProjectiles aims targeted_ricochet at the closest unhit enemy or asteroid', () => {
  const hitEnemy = createEnemy('e-hit', 'dreadnought', 'pursuer', 20, 0, 0, 0);
  hitEnemy.hp = 50;
  const farEnemy = createEnemy('e-far', 'dreadnought', 'pursuer', 25, 300, 0, 0);
  farEnemy.hp = 50;
  const closeAsteroid = makeAsteroid('a-close', 25, -120);

  const proj = makeProjectile({
    position: { x: 10, y: 0 },
    velocity: { x: 900, y: 0 },
    radius: 3,
    damage: 10,
    pierceLeft: 1,
    bouncesLeft: 1,
  });
  const state = createTestState({
    enemies: [hitEnemy, farEnemy],
    asteroids: [closeAsteroid],
    projectiles: [proj],
    player: { perks: { ricochet: 1, targeted_ricochet: 1 } },
  });
  const ctx = createStepContext({ G: 0, softening: 1 }, NOOP_AUDIO, [], () => 0);

  stepProjectiles(state, [], DT, ctx);

  assert.equal(state.projectiles.length, 1);
  assert.equal(proj.bouncesLeft, 0);
  // Should aim toward closeAsteroid at (25, -120) rather than farEnemy at (25, 300) or rng=0 (+X)
  assert.ok(proj.velocity.y < -850, `Expected upward aim toward asteroid, got vy=${proj.velocity.y}`);

  // When no unhit target is within ricochetTargetRange, falls back to random direction
  const outOfRangeEnemy = createEnemy(
    'e-oob',
    'dreadnought',
    'pursuer',
    25,
    WEAPON_BALANCE.modifiers.ricochetTargetRange + 200,
    0,
    0,
  );
  outOfRangeEnemy.hp = 50;
  const proj2 = makeProjectile({
    id: 'p-2',
    position: { x: 10, y: 0 },
    velocity: { x: 900, y: 0 },
    radius: 3,
    damage: 10,
    pierceLeft: 1,
    bouncesLeft: 1,
  });
  const hit2 = createEnemy('e-hit2', 'dreadnought', 'pursuer', 20, 0, 0, 0);
  hit2.hp = 50;
  const state2 = createTestState({
    enemies: [hit2, outOfRangeEnemy],
    projectiles: [proj2],
    player: { perks: { ricochet: 1, targeted_ricochet: 1 } },
  });
  const ctx2 = createStepContext({ G: 0, softening: 1 }, NOOP_AUDIO, [], () => 0.5);

  stepProjectiles(state2, [], DT, ctx2);

  assert.ok(Math.abs(proj2.velocity.x + 900) < 1e-6);
  assert.ok(Math.abs(proj2.velocity.y) < 1e-6);
});

test('stepProjectiles applies grav_mortar splash damage to nearby enemies', () => {
  const primary = createEnemy('e-1', 'dreadnought', 'pursuer', 20, 0, 0, 0);
  primary.hp = 50;
  primary.maxHp = 50;
  const bystander = createEnemy('e-2', 'dreadnought', 'pursuer', 50, 0, 0, 0);
  bystander.hp = 50;
  bystander.maxHp = 50;
  const farEnemy = createEnemy('e-3', 'dreadnought', 'pursuer', 200, 0, 0, 0);
  farEnemy.hp = 50;
  farEnemy.maxHp = 50;

  const mortar = makeProjectile({
    weaponId: 'grav_mortar',
    position: { x: 10, y: 0 },
    velocity: { x: 900, y: 0 },
    radius: 4.5,
    damage: 5,
    splashRadius: 60,
    pierceLeft: 1,
  });
  const state = createTestState({
    projectiles: [mortar],
    enemies: [primary, bystander, farEnemy],
  });
  const ctx = createStepContext({ G: 0, softening: 1 }, NOOP_AUDIO, []);

  stepProjectiles(state, [], DT, ctx);

  assert.equal(primary.hp, 45);
  assert.ok(bystander.hp < 50, 'Bystander within splashRadius should take splash damage');
  assert.equal(farEnemy.hp, 50);
  assert.equal(state.projectiles.length, 0);
});

test('stepProjectiles pulls enemies/debris/enemy bolts into singularity_cannon and implodes at maxAge', () => {
  const enemy = createEnemy('e-pull', 'dreadnought', 'pursuer', 160, 0, 0, 0);
  enemy.hp = 100;
  enemy.maxHp = 100;
  const enemyBolt = makeProjectile({
    id: 'ep-1',
    owner: 'enemy',
    position: { x: 140, y: 0 },
    velocity: { x: 0, y: 0 },
  });
  const orb = makeProjectile({
    id: 'sing-1',
    weaponId: 'singularity_cannon',
    position: { x: 100, y: 0 },
    velocity: { x: 0, y: 0 },
    damage: 10,
    splashRadius: 95,
    vortexPullRadius: 155,
    age: 0,
    maxAge: 0.05,
  });
  const state = createTestState({
    projectiles: [orb, enemyBolt],
    enemies: [enemy],
    debris: [
      {
        id: 'db-1',
        position: { x: 150, y: 0 },
        prevPosition: { x: 150, y: 0 },
        velocity: { x: 0, y: 0 },
        value: 5,
        radius: 3,
        age: 0,
        maxAge: 45,
        rotation: 0,
        rotSpeed: 0,
        magnetized: false,
        color: 0xffd166,
      },
    ],
  });
  const ctx = createStepContext({ G: 0, softening: 1 }, NOOP_AUDIO, []);

  // Step 1: vortex pulls enemy, debris, and enemy bolt toward x=100 and deals continuous tidal damage
  stepProjectiles(state, [], 0.02, ctx);
  assert.ok(enemy.velocity.x < 0, 'Vortex should pull enemy toward orb');
  assert.ok(enemy.hp < 100, 'Vortex should deal continuous tidal damage while pulling');
  assert.ok(state.debris[0].velocity.x < 0, 'Vortex should pull debris toward orb');
  assert.ok(enemyBolt.velocity.x < 0, 'Vortex should pull enemy projectile toward orb');

  // Step 2: age >= maxAge triggers singularity implosion splash damage
  const hpBeforeImplosion = enemy.hp;
  stepProjectiles(state, [], 0.04, ctx);
  const expectedImplosionDmg = 10 * WEAPON_BALANCE.splash.singularityImplosionDamageMul;
  assert.ok(enemy.hp < hpBeforeImplosion, 'Implosion should damage nearby enemy');
  assert.ok(hpBeforeImplosion - enemy.hp <= expectedImplosionDmg + 0.01);
  assert.ok(ctx.effects.some((e) => e.kind === 'singularity'));
});

test('computeSingularityVortexDps and vortex pull scale strongly toward the center', () => {
  const pullR = 155;
  const centerDps = computeSingularityVortexDps(8.5, 5, pullR);
  const midDps = computeSingularityVortexDps(8.5, 75, pullR);
  const edgeDps = computeSingularityVortexDps(8.5, 145, pullR);
  const outsideDps = computeSingularityVortexDps(8.5, 160, pullR);

  assert.equal(outsideDps, 0);
  assert.ok(edgeDps > 0, 'Outer edge inside vortex should still deal light damage');
  assert.ok(midDps > edgeDps, 'Mid-range DPS should exceed outer edge DPS');
  assert.ok(centerDps > midDps * 2, 'Center DPS should be much higher than mid-range DPS');

  const innerEnemy = createEnemy('e-inner', 'dreadnought', 'pursuer', 125, 0, 120, 0);
  innerEnemy.hp = 100;
  innerEnemy.maxHp = 100;
  const outerEnemy = createEnemy('e-outer', 'dreadnought', 'pursuer', 240, 0, 120, 0);
  outerEnemy.hp = 100;
  outerEnemy.maxHp = 100;

  const orb = makeProjectile({
    id: 'sing-2',
    weaponId: 'singularity_cannon',
    position: { x: 100, y: 0 },
    velocity: { x: 0, y: 0 },
    damage: 8.5,
    splashRadius: 95,
    vortexPullRadius: 155,
    age: 0,
    maxAge: 3.5,
  });

  const state = createTestState({
    projectiles: [orb],
    enemies: [innerEnemy, outerEnemy],
    asteroids: [
      {
        id: 'ast-vortex',
        position: { x: 160, y: 0 },
        prevPosition: { x: 160, y: 0 },
        velocity: { x: 0, y: 0 },
        radius: 10,
        hp: 30,
        maxHp: 30,
        rotation: 0,
        rotSpeed: 0,
        vertices: [1, 1, 1, 1, 1, 1, 1],
        rich: true,
        debrisValue: 20,
        color: 0x4ea8de,
      },
    ],
  });
  const ctx = createStepContext({ G: 0, softening: 1 }, NOOP_AUDIO, []);

  stepProjectiles(state, [], 0.1, ctx);

  const innerDmg = 100 - innerEnemy.hp;
  const outerDmg = 100 - outerEnemy.hp;
  assert.ok(innerDmg > outerDmg * 5, `Expected inner damage (${innerDmg}) >> outer damage (${outerDmg})`);
  assert.ok(
    innerEnemy.velocity.x < outerEnemy.velocity.x,
    'Inner enemy should experience stronger inward pull & velocity capture than outer enemy',
  );

  // Asteroid is pulled toward the singularity center, takes continuous damage, and does not spam hit VFX
  assert.ok(state.asteroids[0].velocity.x < 0, 'Vortex should pull asteroid toward orb');
  assert.ok(state.asteroids[0].hp < 30, 'Vortex should damage asteroid continuously');
  assert.equal(
    ctx.effects.filter((fx) => fx.kind === 'hit').length,
    0,
    'Continuous vortex damage on asteroids should not spam hit ring VFX',
  );
});

test('stepProjectiles applies cryo_rounds slowTimer on hit', () => {
  const enemy = createEnemy('e-cryo', 'gunship', 'pursuer', 20, 0, 0, 0);
  enemy.hp = 50;
  enemy.maxHp = 50;
  const proj = makeProjectile({
    position: { x: 10, y: 0 },
    velocity: { x: 800, y: 0 },
    damage: 4,
  });
  const state = createTestState({
    player: { perks: { cryo_rounds: 2 } },
    projectiles: [proj],
    enemies: [enemy],
  });
  const ctx = createStepContext({ G: 0, softening: 1 }, NOOP_AUDIO, []);

  stepProjectiles(state, [], DT, ctx);

  const expectedSlow =
    WEAPON_BALANCE.modifiers.cryoBaseDuration +
    2 * WEAPON_BALANCE.modifiers.cryoDurationPerStack;
  assert.equal(enemy.slowTimer, expectedSlow);
});
