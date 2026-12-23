import assert from 'node:assert/strict';
import test from 'node:test';
import { InputController } from '../src/app/inputController.ts';
import { stepPlayerShip } from '../src/game/ship.ts';
import { normalizeMemoryUsedMb, PerfMonitor } from '../src/perf/perfMonitor.ts';
import { createStepContext } from '../src/core/context.ts';
import { createTestState } from './helpers/fixtures.ts';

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
    onToggleMinimap() {},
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
