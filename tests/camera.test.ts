import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CameraState,
  DEFAULT_FLIGHT_ZOOM,
  MAX_ZOOM,
  MIN_ZOOM,
} from '../src/render/cameraState.ts';
import { createSeededRng } from './helpers/fixtures.ts';

function assertClose(actual: number, expected: number, eps = 1e-6): void {
  assert.ok(
    Math.abs(actual - expected) <= eps,
    `Expected ${actual} to be within ${eps} of ${expected}`,
  );
}

test('CameraState world/screen transforms round-trip with and without active shake', () => {
  const cam = new CameraState(createSeededRng(42));
  cam.x = 1_250;
  cam.y = -840;
  cam.zoom = 1.35;

  const screenW = 1280;
  const screenH = 720;
  const worldPt = { x: 1_610.5, y: -520.25 };

  // Without shake
  const sp = cam.worldToScreen(worldPt.x, worldPt.y, screenW, screenH);
  const scratch = { x: 0, y: 0 };
  const spInto = cam.worldToScreenInto(worldPt.x, worldPt.y, screenW, screenH, scratch);
  assert.equal(spInto, scratch);
  assertClose(sp.x, spInto.x);
  assertClose(sp.y, spInto.y);

  const back = cam.screenToWorld(sp.x, sp.y, screenW, screenH);
  assertClose(back.x, worldPt.x);
  assertClose(back.y, worldPt.y);

  // With active shake
  cam.addShake(15);
  cam.update(0.016, { x: cam.x, y: cam.y });
  assert.ok(cam.shakeOffsetX !== 0 || cam.shakeOffsetY !== 0);

  const spShake = cam.worldToScreen(worldPt.x, worldPt.y, screenW, screenH);
  const spIntoShake = cam.worldToScreenInto(worldPt.x, worldPt.y, screenW, screenH, scratch);
  assertClose(spShake.x, spIntoShake.x);
  assertClose(spShake.y, spIntoShake.y);

  const backShake = cam.screenToWorld(spShake.x, spShake.y, screenW, screenH);
  assertClose(backShake.x, worldPt.x);
  assertClose(backShake.y, worldPt.y);

  // applyToContainer matches worldToScreen origin offset
  let scaleX = 0;
  let posX = 0;
  let posY = 0;
  cam.applyToContainer(
    {
      scale: {
        set(x: number) {
          scaleX = x;
        },
      },
      position: {
        set(x: number, y?: number) {
          posX = x;
          posY = y ?? 0;
        },
      },
    },
    screenW,
    screenH,
  );
  assertClose(scaleX, cam.zoom);
  const originScreen = cam.worldToScreen(0, 0, screenW, screenH);
  assertClose(posX, originScreen.x);
  assertClose(posY, originScreen.y);
});

test('CameraState zoomAtScreenPoint preserves world point under cursor and clamps zoom bounds', () => {
  const cam = new CameraState();
  cam.x = 400;
  cam.y = -300;
  cam.zoom = 1.0;

  const screenW = 1280;
  const screenH = 720;
  const cursorX = 960;
  const cursorY = 180;

  const before = cam.screenToWorld(cursorX, cursorY, screenW, screenH);
  cam.zoomAtScreenPoint(cursorX, cursorY, 1.8, screenW, screenH);
  const after = cam.screenToWorld(cursorX, cursorY, screenW, screenH);
  assertClose(cam.zoom, 1.8);
  assertClose(after.x, before.x);
  assertClose(after.y, before.y);

  // Clamp at MAX_ZOOM
  cam.zoomAtScreenPoint(cursorX, cursorY, 100, screenW, screenH);
  assert.equal(cam.zoom, MAX_ZOOM);

  // Clamp at MIN_ZOOM
  cam.zoomAtScreenPoint(cursorX, cursorY, 0.0001, screenW, screenH);
  assert.equal(cam.zoom, MIN_ZOOM);
});

test('CameraState update performs exponential follow lerp and snaps on large jump (> 400)', () => {
  const cam = new CameraState();
  cam.x = 0;
  cam.y = 0;
  cam.followShip = true;

  // Small offset -> exponential lerp, does not overshoot or snap instantly
  const targetSmall = { x: 100, y: -50 };
  const dt = 0.05;
  const expectedLerp = 1 - Math.exp(-dt * 18);
  cam.update(dt, targetSmall);
  assertClose(cam.x, targetSmall.x * expectedLerp);
  assertClose(cam.y, targetSmall.y * expectedLerp);
  assert.ok(cam.x > 0 && cam.x < targetSmall.x);

  // Large ship teleport (> 400 distance) -> immediate snap
  const targetFar = { x: 2_000, y: -1_500 };
  cam.update(dt, targetFar);
  assert.equal(cam.x, targetFar.x);
  assert.equal(cam.y, targetFar.y);

  // When followShip is false, camera position stays put
  cam.panByScreenDelta(50, -25);
  assert.equal(cam.followShip, false);
  const pannedX = cam.x;
  const pannedY = cam.y;
  cam.update(dt, { x: 9_999, y: 9_999 });
  assert.equal(cam.x, pannedX);
  assert.equal(cam.y, pannedY);
});

test('CameraState frameGalaxy, toggleGalaxyView, recenterOnShip, and snapToShip transitions', () => {
  const cam = new CameraState();
  const shipPos = { x: 12_500, y: -6_400 };
  const screenW = 1200;
  const screenH = 900;

  cam.snapToShip(shipPos, true);
  assert.equal(cam.x, shipPos.x);
  assert.equal(cam.y, shipPos.y);
  assert.equal(cam.zoom, DEFAULT_FLIGHT_ZOOM);
  assert.equal(cam.followShip, true);
  assert.equal(cam.isInGalaxyView(), false);

  cam.zoom = 1.4;
  cam.frameGalaxy(screenW, screenH);
  assert.equal(cam.x, 0);
  assert.equal(cam.y, 0);
  assert.equal(cam.followShip, false);
  assert.equal(cam.isInGalaxyView(), true);
  assertClose(cam.zoom, Math.min(screenW, screenH) / 60_000);

  // Recenter restores saved flight zoom and ship position
  cam.recenterOnShip(shipPos);
  assert.equal(cam.x, shipPos.x);
  assert.equal(cam.y, shipPos.y);
  assert.equal(cam.followShip, true);
  assert.equal(cam.isInGalaxyView(), false);
  assertClose(cam.zoom, 1.4);

  // toggleGalaxyView switches into galaxy view and back again
  cam.toggleGalaxyView(screenW, screenH, shipPos);
  assert.equal(cam.isInGalaxyView(), true);
  assert.equal(cam.x, 0);
  cam.toggleGalaxyView(screenW, screenH, shipPos);
  assert.equal(cam.isInGalaxyView(), false);
  assert.equal(cam.x, shipPos.x);
  assert.equal(cam.y, shipPos.y);
  assertClose(cam.zoom, 1.4);
});

test('CameraState zoomByFactor clamps zoom bounds, clears galaxy view, and ignores invalid factors', () => {
  const cam = new CameraState();
  cam.frameGalaxy(1200, 900);
  assert.equal(cam.isInGalaxyView(), true);
  cam.zoom = 1.0;

  cam.zoomByFactor(1.5);
  assertClose(cam.zoom, 1.5);
  assert.equal(cam.isInGalaxyView(), false);

  cam.zoomByFactor(0.5);
  assertClose(cam.zoom, 0.75);

  // Clamp bounds
  cam.zoomByFactor(100);
  assert.equal(cam.zoom, MAX_ZOOM);

  cam.zoomByFactor(0.0001);
  assert.equal(cam.zoom, MIN_ZOOM);

  // Invalid factors are no-ops
  cam.zoom = 1.2;
  cam.zoomByFactor(0);
  assertClose(cam.zoom, 1.2);
  cam.zoomByFactor(-2);
  assertClose(cam.zoom, 1.2);
  cam.zoomByFactor(Number.NaN);
  assertClose(cam.zoom, 1.2);
  cam.zoomByFactor(Number.POSITIVE_INFINITY);
  assertClose(cam.zoom, 1.2);
});

test('CameraState addShake and update produce deterministic shake offsets and exponential decay', () => {
  const camA = new CameraState(createSeededRng(777));
  const camB = new CameraState(createSeededRng(777));

  camA.addShake(12);
  camB.addShake(12);
  // Clamps max shake intensity at 28
  camA.addShake(100);
  camB.addShake(100);
  assert.equal(camA.shakeIntensity, 28);

  camA.update(0.02);
  camB.update(0.02);
  assert.equal(camA.shakeOffsetX, camB.shakeOffsetX);
  assert.equal(camA.shakeOffsetY, camB.shakeOffsetY);
  assert.ok(camA.shakeIntensity < 28);

  // Advance until shake fully decays below 0.1 threshold
  for (let i = 0; i < 60; i++) {
    camA.update(0.05);
  }
  assert.equal(camA.shakeIntensity, 0);
  assert.equal(camA.shakeOffsetX, 0);
  assert.equal(camA.shakeOffsetY, 0);
});
