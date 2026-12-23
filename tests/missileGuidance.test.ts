import test from 'node:test';
import assert from 'node:assert/strict';

import { createTrailBuffer, type CelestialBody } from '../src/simulation/body';
import { computeGravitationalAccelerationInto, type PhysicsConfig } from '../src/simulation/physics';
import { WEAPONS } from '../src/game/catalog';
import { createDefaultShipRunBonuses } from '../src/game/roguelite';
import type { Enemy, GameState, PlayerShip, Projectile } from '../src/game/types';
import { steerHomingProjectile, stepProjectiles } from '../src/game/weapons';
import type { SoundEngine } from '../src/audio/soundEngine';

const PHYSICS: PhysicsConfig = { G: 1000, softening: 1.2 };
const DT = 1 / 120;

const noopSound = {
  playShoot() {},
  playHit() {},
  playExplosion() {},
  playPickup() {},
  playBuy() {},
  playDock() {},
  playWarp() {},
  playEmp() {},
  playSlingshot() {},
  playLevelUp() {},
  playAlert() {},
} as unknown as SoundEngine;

function makeEnemy(overrides: Partial<Enemy> = {}): Enemy {
  const pos = overrides.position ?? { x: 0, y: 0 };
  return {
    id: overrides.id ?? 'en-1',
    type: 'interceptor',
    role: 'pursuer',
    anchorBodyId: null,
    orbitRadius: 0,
    orbitAngle: 0,
    orbitSpin: 1,
    position: { x: pos.x, y: pos.y },
    prevPosition: { x: pos.x, y: pos.y },
    velocity: overrides.velocity ? { ...overrides.velocity } : { x: 0, y: 0 },
    angle: 0,
    radius: overrides.radius ?? 10,
    hp: overrides.hp ?? 10,
    maxHp: overrides.maxHp ?? 10,
    thrust: 260,
    maxRelSpeed: 240,
    debrisValue: 5,
    debrisCount: 1,
    color: 0xff595e,
    fireCooldown: 1,
    hitFlashTimer: 0,
    stunTimer: 0,
    sniperChargeTimer: 0,
    sniperAimAngle: 0,
    minionSpawnCooldown: 0,
    slowTimer: 0,
    sensorClarity: 1,
    alerted: true,
    alertRadius: 400,
    evadeBodyId: null,
    evadeSide: 1,
    isEvading: false,
    ...overrides,
  };
}

function makeMissile(overrides: Partial<Projectile> = {}): Projectile {
  const spec = WEAPONS.seeker_swarm;
  const pos = overrides.position ?? { x: 0, y: 0 };
  const trail = createTrailBuffer(28);
  return {
    id: overrides.id ?? 'p-1',
    owner: 'player',
    weaponId: 'seeker_swarm',
    position: { x: pos.x, y: pos.y },
    prevPosition: { x: pos.x, y: pos.y },
    velocity: overrides.velocity ? { ...overrides.velocity } : { x: spec.muzzleSpeed, y: 0 },
    radius: spec.radius,
    damage: spec.damage,
    gravityScale: overrides.gravityScale ?? spec.gravityScale,
    age: 0,
    maxAge: overrides.maxAge ?? spec.maxAge,
    color: spec.color,
    pierceLeft: overrides.pierceLeft ?? spec.pierce,
    splashRadius: 0,
    homingTurnRate: overrides.homingTurnRate ?? (spec.homingTurnRate ?? 4.6),
    homingSpeed: overrides.homingSpeed ?? spec.muzzleSpeed,
    homingTargetId: null,
    vortexPullRadius: 0,
    bouncesLeft: 0,
    hitEnemyIds: new Set(),
    trail,
    ...overrides,
  };
}

function makeMinimalState(projectiles: Projectile[], enemies: Enemy[]): GameState {
  const player: PlayerShip = {
    position: { x: 0, y: 0 },
    prevPosition: { x: 0, y: 0 },
    velocity: { x: 0, y: 0 },
    angle: 0,
    radius: 10,
    invincible: false,
    usedInvincible: false,
    runEndReason: 'none',
    shipClass: 'vanguard',
    bonuses: createDefaultShipRunBonuses('vanguard'),
    gameOver: false,
    survivalTimeSec: 0,
    eliteKills: 0,
    bossKills: 0,
    xp: 0,
    xpToNextLevel: 100,
    level: 1,
    pendingPerkChoices: [],
    pendingPerkDrafts: 0,
    perks: {},
    reactiveEmpCooldown: 0,
    hull: 100,
    maxHull: 100,
    shield: 80,
    maxShield: 80,
    shieldRegenDelayTimer: 0,
    energy: 100,
    maxEnergy: 100,
    damageCooldown: 0,
    warpCooldown: 0,
    warpMaxCooldown: 5,
    empCooldown: 0,
    empMaxCooldown: 10,
    overdriveTimer: 0,
    wormholeCooldown: 0,
    solarScoopActive: false,
    cargo: { iridium: 0, he3: 0, quantum: 0, relic: 0 },
    drones: [],
    score: 0,
    comboCount: 0,
    comboTimer: 0,
    maxCombo: 0,
    slingshotCount: 0,
    contractsCompleted: 0,
    debris: 0,
    totalDebrisCollected: 0,
    totalKills: 0,
    ownedWeapons: ['pulse_cannon', 'seeker_swarm'],
    equippedWeapon: 'seeker_swarm',
    upgrades: {
      thrusters: 0,
      stabilizer: 0,
      overclock: 0,
      caliber: 0,
      magnet: 0,
      shields: 0,
      reactor: 0,
      drones: 0,
      warp_drive: 0,
      emp_nova: 0,
      trajectory_computer: 0,
    },
    fireCooldown: 0,
    shieldFlashTimer: 0,
    thrustDir: { x: 0, y: 0 },
    localThrust: { x: 0, y: 0 },
    isBoosting: false,
    isBraking: false,
    dockedStationId: null,
    trail: createTrailBuffer(16),
  };

  return {
    player,
    stations: [],
    enemies,
    asteroids: [],
    wormholes: [],
    powerups: [],
    projectiles,
    debris: [],
    dockingStatus: null,
    shopOpen: false,
    difficulty: 'standard',
    threatLevel: 1,
    perkModalOpen: false,
    nextEventTimer: 60,
    solarStormTimer: 0,
    activeContract: null,
    discoveredSystems: new Set(),
    totalSystemsCount: 1,
    slingshotCooldownByBody: new Map(),
    floatingTexts: [],
    nextFloatingTextId: 1,
    customWaypoint: null,
    pendingShake: 0,
    orbitalStatusLabel: 'Test',
    orbitalLabelElapsed: 0,
    alerts: [],
    nextWaveTimer: 60,
    waveCount: 1,
    nextAlertId: 1,
    nextEntityId: 100,
  };
}

function simulateUntilHit(
  missile: Projectile,
  enemy: Enemy,
  bodies: CelestialBody[],
  maxSeconds: number,
  onStep?: (t: number) => void,
): { hit: boolean; timeSec: number; minDistance: number } {
  const initialHp = enemy.hp;
  const state = makeMinimalState([missile], [enemy]);
  const effects: never[] = [];
  const enemyGrav = { x: 0, y: 0 };
  const steps = Math.ceil(maxSeconds / DT);
  let minDistance = Infinity;

  for (let s = 0; s < steps; s++) {
    // Advance enemy ballistically under gravity (like in-game coasting/orbiting enemy).
    enemy.prevPosition.x = enemy.position.x;
    enemy.prevPosition.y = enemy.position.y;
    if (bodies.length > 0) {
      computeGravitationalAccelerationInto(
        enemy.position.x,
        enemy.position.y,
        bodies,
        PHYSICS,
        enemyGrav,
      );
      enemy.velocity.x += enemyGrav.x * DT;
      enemy.velocity.y += enemyGrav.y * DT;
    }
    enemy.position.x += enemy.velocity.x * DT;
    enemy.position.y += enemy.velocity.y * DT;

    stepProjectiles(state, bodies, DT, PHYSICS, effects, noopSound);

    const dist = Math.hypot(
      enemy.position.x - missile.position.x,
      enemy.position.y - missile.position.y,
    );
    if (dist < minDistance) minDistance = dist;

    if (onStep) onStep((s + 1) * DT);

    if (enemy.hp < initialHp) {
      return { hit: true, timeSec: (s + 1) * DT, minDistance };
    }
    if (state.projectiles.length === 0) {
      return { hit: false, timeSec: (s + 1) * DT, minDistance };
    }
  }

  return { hit: false, timeSec: maxSeconds, minDistance };
}

test('missile fired backwards at enemy behind player in fast orbit hits directly without tail-chasing', () => {
  // Player orbiting right at +320 u/s, fires backwards (-x) with muzzleSpeed 390 -> world vx = -70.
  // Enemy is behind player at (-160, 25), chasing right at +340 u/s.
  const enemy = makeEnemy({
    position: { x: -160, y: 25 },
    velocity: { x: 340, y: 0 },
  });
  const missile = makeMissile({
    position: { x: -15, y: 0 },
    velocity: { x: 320 - 390, y: 40 }, // Slight lateral spread as in 3-missile swarm
  });

  let wentBehindEnemy = false;
  const result = simulateUntilHit(missile, enemy, [], 2.0, () => {
    if (missile.position.x < enemy.position.x - enemy.radius - 10) {
      wentBehindEnemy = true;
    }
  });

  assert.equal(result.hit, true, `Expected direct hit, minDistance=${result.minDistance.toFixed(1)}`);
  assert.ok(result.timeSec < 0.7, `Expected fast hit (<0.7s), took ${result.timeSec.toFixed(2)}s`);
  assert.equal(wentBehindEnemy, false, 'Missile should hit directly without looping behind the enemy');
});

test('missile fired forward while enemy is behind reverses directly onto intercept course', () => {
  // Player orbiting at +220 u/s fires forward (+390 -> world vx = +610), enemy is behind at (-180, 15).
  const enemy = makeEnemy({
    position: { x: -180, y: 15 },
    velocity: { x: 220, y: 0 },
  });
  const missile = makeMissile({
    position: { x: 15, y: 0 },
    velocity: { x: 610, y: 0 },
  });

  let wentBehindEnemy = false;
  const result = simulateUntilHit(missile, enemy, [], 2.5, () => {
    if (missile.position.x < enemy.position.x - enemy.radius - 12) {
      wentBehindEnemy = true;
    }
  });

  assert.equal(result.hit, true, `Expected intercept hit, minDistance=${result.minDistance.toFixed(1)}`);
  assert.ok(result.timeSec < 1.35, `Expected brisk reversal & intercept (<1.35s), took ${result.timeSec.toFixed(2)}s`);
  assert.equal(wentBehindEnemy, false, 'Missile should intercept head-on rather than looping behind enemy');
});

test('missile leads a fast lateral-moving enemy instead of chasing its tail', () => {
  // Enemy starts below the missile (y = -60) but moves fast upward (+260 u/s).
  // Pure pursuit would dive downward toward y = -60; true intercept leads upward (vy > 0).
  const enemy = makeEnemy({
    position: { x: 220, y: -60 },
    velocity: { x: 0, y: 260 },
  });
  const missile = makeMissile({
    position: { x: 0, y: 0 },
    velocity: { x: 390, y: 0 },
  });

  let minVy = Infinity;
  let maxUpwardVy = -Infinity;
  const result = simulateUntilHit(missile, enemy, [], 2.0, (t) => {
    if (t <= 0.3) {
      if (missile.velocity.y < minVy) minVy = missile.velocity.y;
      if (missile.velocity.y > maxUpwardVy) maxUpwardVy = missile.velocity.y;
    }
  });

  assert.equal(result.hit, true, `Expected lateral intercept, minDistance=${result.minDistance.toFixed(1)}`);
  assert.ok(result.timeSec < 0.75, `Expected clean intercept (<0.75s), took ${result.timeSec.toFixed(2)}s`);
  assert.ok(
    minVy >= -1,
    `Expected missile NOT to dive downward toward enemy's old position, got minVy=${minVy.toFixed(1)}`,
  );
  assert.ok(
    maxUpwardVy > 100,
    `Expected missile to lead upward motion of enemy, got maxUpwardVy=${maxUpwardVy.toFixed(1)}`,
  );
});

test('missile compensates for gravity and intercepts enemy falling in strong gravity field', () => {
  const sun: CelestialBody = {
    id: 'sun-1',
    name: 'Test Sun',
    type: 'sun',
    position: { x: 0, y: -260 },
    prevPosition: { x: 0, y: -260 },
    velocity: { x: 0, y: 0 },
    acceleration: { x: 0, y: 0 },
    mass: 22_000,
    radius: 26,
    color: 0xffe484,
    trail: createTrailBuffer(4),
    mergeCount: 0,
    createdAt: 0,
  };

  // Enemy moving tangentially above the sun, curving strongly downward under full gravity (1.0x).
  // Missile has gravityScale = 0.7x, so differential gravity is significant.
  const enemy = makeEnemy({
    position: { x: 190, y: 40 },
    velocity: { x: 180, y: 40 },
  });
  const missile = makeMissile({
    position: { x: -40, y: 60 },
    velocity: { x: 260, y: 120 },
    gravityScale: 0.7,
  });

  // Verify steerHomingProjectile pulls velocity downward more when gravity is present vs zero-gravity.
  const missileNoGrav = makeMissile({
    position: { x: -40, y: 60 },
    velocity: { x: 260, y: 120 },
    gravityScale: 0.7,
  });
  const missileWithGrav = makeMissile({
    position: { x: -40, y: 60 },
    velocity: { x: 260, y: 120 },
    gravityScale: 0.7,
  });
  const gScratch = { x: 0, y: 0 };
  computeGravitationalAccelerationInto(
    missileWithGrav.position.x,
    missileWithGrav.position.y,
    [sun],
    PHYSICS,
    gScratch,
  );
  steerHomingProjectile(missileNoGrav, enemy, 0, 0, [], PHYSICS, 0.05);
  steerHomingProjectile(
    missileWithGrav,
    enemy,
    gScratch.x * missileWithGrav.gravityScale,
    gScratch.y * missileWithGrav.gravityScale,
    [sun],
    PHYSICS,
    0.05,
  );
  assert.ok(
    missileWithGrav.velocity.y < missileNoGrav.velocity.y,
    'Gravity-aware guidance should lead further downward toward the sun to match enemy gravitational fall',
  );

  const result = simulateUntilHit(missile, enemy, [sun], 2.5);
  assert.equal(result.hit, true, `Expected gravity-compensated intercept, minDistance=${result.minDistance.toFixed(1)}`);
  assert.ok(result.timeSec < 1.2, `Expected timely gravity intercept (<1.2s), took ${result.timeSec.toFixed(2)}s`);
});

test('missile preserves fast head-on closing speed instead of braking', () => {
  const enemy = makeEnemy({
    position: { x: 180, y: 0 },
    velocity: { x: -200, y: 0 },
  });
  const missile = makeMissile({
    position: { x: 0, y: 0 },
    velocity: { x: 450, y: 0 }, // 650 u/s head-on closing speed
  });

  steerHomingProjectile(missile, enemy, 0, 0, [], PHYSICS, 0.05);
  assert.ok(
    missile.velocity.x >= 445,
    `Expected missile not to brake on head-on approach, got vx=${missile.velocity.x.toFixed(1)}`,
  );
});

test('piercing missile ignores already-hit enemy and retargets next enemy', () => {
  const enemyA = makeEnemy({
    id: 'en-a',
    position: { x: 40, y: 0 },
    velocity: { x: 0, y: 0 },
    hp: 20,
  });
  const enemyB = makeEnemy({
    id: 'en-b',
    position: { x: 180, y: 80 },
    velocity: { x: 0, y: 0 },
    hp: 20,
  });
  const missile = makeMissile({
    position: { x: 0, y: 0 },
    velocity: { x: 390, y: 0 },
    pierceLeft: 2,
  });

  const state = makeMinimalState([missile], [enemyA, enemyB]);
  const effects: never[] = [];
  for (let s = 0; s < 180; s++) {
    stepProjectiles(state, [], DT, PHYSICS, effects, noopSound);
    if (enemyB.hp < 20) break;
  }

  assert.ok(enemyA.hp < 20, 'Expected missile to hit first enemy');
  assert.ok(enemyB.hp < 20, 'Expected piercing missile to retarget and hit second enemy');
});
