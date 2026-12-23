import assert from 'node:assert/strict';
import test from 'node:test';
import { InputController } from '../src/app/inputController.ts';
import { stepEnemies } from '../src/game/enemies.ts';
import { createEnemy } from '../src/game/enemyFactory.ts';
import { GUARDIAN_LAZY_SPAWN_RADIUS, stepLazyGuardianSpawning } from '../src/game/enemySpawning.ts';
import { stepPlayerShip } from '../src/game/ship.ts';
import { normalizeMemoryUsedMb, PerfMonitor } from '../src/perf/perfMonitor.ts';
import { createStepContext } from '../src/core/context.ts';
import { createTestBody, createTestState } from './helpers/fixtures.ts';

function createFakeWindow(): Window {
  const listeners = new Map<string, Set<EventListenerOrEventListenerObject>>();
  return {
    addEventListener(type: string, listener: EventListenerOrEventListenerObject) {
      let set = listeners.get(type);
      if (!set) {
        set = new Set();
        listeners.set(type, set);
      }
      set.add(listener);
    },
    removeEventListener(type: string, listener: EventListenerOrEventListenerObject) {
      listeners.get(type)?.delete(listener);
    },
  } as unknown as Window;
}

function createNoopInputCallbacks() {
  return {
    onTogglePerf() {},
    onToggleMute() {},
    onToggleInvincible() {},
    onWarpDash() {},
    onEmpNova() {},
    onDockOrUndock() {},
    onEscape() {},
    onTogglePause() {},
    onRecenterCamera() {},
    onToggleGalaxyView() {},
    onPickPerkIndex() {},
    onSelectWeaponIndex() {},
    isHomeScreen: () => false,
    isPerkDraftOpen: () => false,
  };
}

test('normalizeMemoryUsedMb and PerfMonitor return null for missing, zero, or invalid RAM (Firefox mobile)', () => {
  assert.equal(normalizeMemoryUsedMb(null), null);
  assert.equal(normalizeMemoryUsedMb(undefined), null);
  assert.equal(normalizeMemoryUsedMb(0), null);
  assert.equal(normalizeMemoryUsedMb(-12.5), null);
  assert.equal(normalizeMemoryUsedMb(Number.NaN), null);
  assert.equal(normalizeMemoryUsedMb(Number.POSITIVE_INFINITY), null);
  assert.equal(normalizeMemoryUsedMb(42.5), 42.5);

  const monitor = new PerfMonitor(10);
  monitor.recordFrame({
    deltaMs: 16.6,
    workMs: 4.2,
    simMs: 1.1,
    predictionMs: 0.4,
    renderMs: 2.3,
    hudMs: 0.4,
    substeps: 2,
    substepsClamped: false,
    entities: { bodies: 10, enemies: 2, projectiles: 3, debris: 5, asteroids: 1 },
  });

  assert.equal(monitor.getSnapshot(0).memoryUsedMb, null);
  assert.equal(monitor.getSnapshot(-1).memoryUsedMb, null);
  assert.equal(monitor.getSnapshot(null).memoryUsedMb, null);
  assert.equal(monitor.getSnapshot(84.2).memoryUsedMb, 84.2);
});

test('InputController merges touch analog thrust, aim angle, auto-fire, and clears cleanly', () => {
  const win = createFakeWindow();
  const input = new InputController(createNoopInputCallbacks(), win);

  input.syncControls({
    disabled: false,
    firing: false,
    aimWorldX: 100,
    aimWorldY: 200,
    touch: {
      active: true,
      moveWorldX: 0.6,
      moveWorldY: -0.8,
      aimDirX: 0,
      aimDirY: 1,
      firing: true,
      boost: true,
      brake: false,
    },
  });

  assert.equal(input.controls.moveWorldX, 0.6);
  assert.equal(input.controls.moveWorldY, -0.8);
  assert.equal(input.controls.firing, true);
  assert.equal(input.controls.boost, true);
  assert.equal(input.controls.brake, false);
  assert.ok(typeof input.controls.aimAngle === 'number');
  assert.ok(Math.abs(input.controls.aimAngle - Math.PI / 2) < 1e-6);

  input.clearAllInputs();
  assert.equal(input.controls.moveWorldX, 0);
  assert.equal(input.controls.moveWorldY, 0);
  assert.equal(input.controls.aimAngle, null);
  assert.equal(input.controls.firing, false);
  assert.equal(input.controls.boost, false);

  input.dispose();
});

test('stepPlayerShip applies absolute world-space thrust and aimAngle when provided', () => {
  const state = createTestState();
  const ctx = createStepContext({ G: 1, softening: 1 });
  const player = state.player;
  player.position = { x: 0, y: 0 };
  player.prevPosition = { x: 0, y: 0 };
  player.velocity = { x: 0, y: 0 };
  player.angle = Math.PI / 2; // facing +Y

  stepPlayerShip(
    state,
    {
      up: false,
      down: false,
      left: false,
      right: false,
      boost: false,
      brake: false,
      firing: false,
      aimWorldX: 0,
      aimWorldY: 0,
      moveWorldX: 1, // push +X regardless of ship facing +Y
      moveWorldY: 0,
      aimAngle: -Math.PI / 4,
    },
    [],
    [],
    1 / 60,
    1 / 60,
    ctx,
  );

  assert.ok(player.velocity.x > 0, `Expected positive X velocity, got ${player.velocity.x}`);
  assert.ok(Math.abs(player.velocity.y) < 1e-6, `Expected ~0 Y velocity, got ${player.velocity.y}`);
  assert.ok(Math.abs(player.angle - (-Math.PI / 4)) < 1e-6);
});

test('stepEnemies uses O(1) orbital fast-path for distant unalerted guardians', () => {
  const state = createTestState();
  state.player.position = { x: 0, y: 0 };

  const anchor = createTestBody({
    id: 'sun-far',
    type: 'sun',
    mass: 100_000,
    radius: 60,
    position: { x: 5_000, y: 0 },
    velocity: { x: 0, y: 0 },
  });
  const guardian = createEnemy('en-far', 'interceptor', 'guardian', 5_200, 0, 0, 0);
  guardian.anchorBodyId = anchor.id;
  guardian.orbitRadius = 200;
  guardian.orbitAngle = 0;
  guardian.orbitSpin = 1;
  guardian.alerted = false;
  state.enemies.push(guardian);

  const ctx = createStepContext({ G: 1, softening: 1 });
  stepEnemies(state, [anchor], 1 / 60, 1 / 60, ctx);

  assert.ok(guardian.orbitAngle > 0, 'Expected orbitAngle to advance');
  const distFromAnchor = Math.hypot(
    guardian.position.x - anchor.position.x,
    guardian.position.y - anchor.position.y,
  );
  assert.ok(Math.abs(distFromAnchor - 200) < 1e-3, `Expected exact orbit radius 200, got ${distFromAnchor}`);
  assert.equal(guardian.aiTick, undefined, 'Fast-path guardian should skip full AI cache');
});

test('stepEnemies computes AI steering on first tick and reuses cache on intermediate substeps', () => {
  const state = createTestState();
  state.player.position = { x: 0, y: 0 };

  const enemy = createEnemy('en-near', 'interceptor', 'pursuer', 250, 0, 0, 0);
  enemy.alerted = true;
  state.enemies.push(enemy);

  const ctx = createStepContext({ G: 1, softening: 1 });
  stepEnemies(state, [], 1 / 120, 1 / 120, ctx);

  assert.ok(typeof enemy.aiTick === 'number' && enemy.aiTick > 0, 'Expected aiTick to be initialized');
  assert.ok(typeof enemy.aiSteerX === 'number' && enemy.aiSteerX < 0, 'Expected steering toward player (-X)');
  const cachedX = enemy.aiSteerX;
  const tickBefore = enemy.aiTick;

  // On next substep, enemy should decrement aiTick and reuse cached steering
  stepEnemies(state, [], 1 / 120, 1 / 120, ctx);
  assert.equal(enemy.aiTick, tickBefore - 1);
  assert.equal(enemy.aiSteerX, cachedX);
});

test('stepLazyGuardianSpawning populates systems once only when the player approaches', () => {
  const state = createTestState();
  const physics = { G: 1, softening: 1 };
  const sun = createTestBody({
    id: 'sun-lazy',
    type: 'sun',
    systemName: 'Kepler-99',
    mass: 200_000,
    radius: 70,
    position: { x: 10_000, y: 0 },
  });

  // Far away: system must remain unpopulated
  state.player.position = { x: 0, y: 0 };
  stepLazyGuardianSpawning(state, [sun], physics);
  assert.equal(state.populatedGuardianSystems.has('Kepler-99'), false);
  assert.equal(state.enemies.length, 0);

  // Move within spawn radius: system is marked populated exactly once
  state.player.position = { x: 10_000 - (GUARDIAN_LAZY_SPAWN_RADIUS - 100), y: 0 };
  stepLazyGuardianSpawning(state, [sun], physics);
  assert.equal(state.populatedGuardianSystems.has('Kepler-99'), true);
  const countAfterFirst = state.enemies.length;

  // Subsequent calls do not re-run spawning or duplicate enemies
  stepLazyGuardianSpawning(state, [sun], physics);
  assert.equal(state.enemies.length, countAfterFirst);
});
