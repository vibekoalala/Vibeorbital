import assert from 'node:assert/strict';
import test from 'node:test';
import type { Graphics } from 'pixi.js';
import { SHIP_CLASSES, SHIP_CLASS_ORDER, SHIP_SKIN_ORDER } from '../src/game/rogueliteConfig';
import type { Projectile } from '../src/game/types';
import {
  applySpaghettificationOffset,
  computeSpaghettification,
  createSpaghettificationState,
} from '../src/render/blackHoleVisual.ts';
import {
  drawPlayerHull,
  drawPlayerThrusters,
  getPlayerSkinPalette,
} from '../src/render/playerShipRenderer.ts';
import { computeEdgeChevronPose } from '../src/render/tacticalOverlayRenderer.ts';
import { TrajectoryRenderer } from '../src/render/trajectoryRenderer.ts';
import type { TrajectoryPrediction } from '../src/simulation/prediction';
import { createTrailBuffer } from '../src/simulation/body';
import { createTestBody, createTestState } from './helpers/fixtures';

test('computeEdgeChevronPose returns null when target is inside padded viewport bounds', () => {
  assert.equal(computeEdgeChevronPose(640, 360, 1280, 720, 26), null);
  assert.equal(computeEdgeChevronPose(26, 26, 1280, 720, 26), null);
  assert.equal(computeEdgeChevronPose(1280 - 26, 720 - 26, 1280, 720, 26), null);
});

test('computeEdgeChevronPose clamps to right, left, top, and bottom edges with correct angles', () => {
  const w = 1280;
  const h = 720;
  const margin = 26;

  const right = computeEdgeChevronPose(2000, h * 0.5, w, h, margin);
  assert.ok(right);
  assert.ok(Math.abs(right.x - (w - margin)) < 1e-6);
  assert.ok(Math.abs(right.y - h * 0.5) < 1e-6);
  assert.ok(Math.abs(right.angle - 0) < 1e-6);

  const left = computeEdgeChevronPose(-500, h * 0.5, w, h, margin);
  assert.ok(left);
  assert.ok(Math.abs(left.x - margin) < 1e-6);
  assert.ok(Math.abs(left.y - h * 0.5) < 1e-6);
  assert.ok(Math.abs(Math.abs(left.angle) - Math.PI) < 1e-6);

  const top = computeEdgeChevronPose(w * 0.5, -400, w, h, margin);
  assert.ok(top);
  assert.ok(Math.abs(top.x - w * 0.5) < 1e-6);
  assert.ok(Math.abs(top.y - margin) < 1e-6);
  assert.ok(Math.abs(top.angle + Math.PI * 0.5) < 1e-6);

  const bottom = computeEdgeChevronPose(w * 0.5, 1500, w, h, margin);
  assert.ok(bottom);
  assert.ok(Math.abs(bottom.x - w * 0.5) < 1e-6);
  assert.ok(Math.abs(bottom.y - (h - margin)) < 1e-6);
  assert.ok(Math.abs(bottom.angle - Math.PI * 0.5) < 1e-6);
});

test('computeEdgeChevronPose clamps diagonal off-screen targets along ray from viewport center', () => {
  const w = 1000;
  const h = 800;
  const margin = 20;
  const tx = 1700;
  const ty = 1000;
  const pose = computeEdgeChevronPose(tx, ty, w, h, margin);
  assert.ok(pose);
  assert.ok(pose.x >= margin - 1e-6 && pose.x <= w - margin + 1e-6);
  assert.ok(pose.y >= margin - 1e-6 && pose.y <= h - margin + 1e-6);
  // Expect clamped onto the right edge (dx = 1200, maxX = 480 -> s = 0.4; dy = 600 -> y = 400 + 240 = 640)
  assert.ok(Math.abs(pose.x - (w - margin)) < 1e-6);
  assert.ok(Math.abs(pose.y - 640) < 1e-6);
  assert.ok(Math.abs(pose.angle - Math.atan2(ty - h * 0.5, tx - w * 0.5)) < 1e-6);
});

test('computeSpaghettification ramps up near central black holes and singularity projectiles', () => {
  const bh = createTestBody({
    id: 'bh-0',
    type: 'black_hole',
    radius: 88,
    position: { x: 0, y: 0 },
  });
  const singProj: Projectile = {
    id: 'sing-1',
    owner: 'player',
    weaponId: 'singularity_cannon',
    position: { x: 1000, y: 0 },
    prevPosition: { x: 1000, y: 0 },
    velocity: { x: 0, y: 0 },
    radius: 5.5,
    damage: 8.5,
    gravityScale: 0.45,
    age: 0.5,
    maxAge: 3.5,
    color: 0x9d4edd,
    pierceLeft: 99,
    splashRadius: 95,
    homingTurnRate: 0,
    vortexPullRadius: 155,
    bouncesLeft: 0,
    hitEnemyIds: new Set(),
    trail: createTrailBuffer(4),
  };

  const out = createSpaghettificationState();

  // Far from any black hole -> no spaghettification
  computeSpaghettification(500, 500, [bh], [singProj], 1, out, true);
  assert.equal(out.strength, 0);
  assert.equal(out.stretch, 1);
  assert.equal(out.squeeze, 1);

  // Near central black hole -> stretched radially toward (0,0) and squeezed perpendicularly
  computeSpaghettification(140, 0, [bh], [], 1, out, true);
  assert.ok(out.strength > 0.5);
  assert.ok(out.stretch > 2.0);
  assert.ok(out.squeeze < 0.6);
  assert.ok(Math.abs(out.dirX + 1) < 1e-6);
  assert.ok(Math.abs(out.dirY) < 1e-6);

  // Near singularity projectile -> stronger closer to center
  computeSpaghettification(1080, 0, [bh], [singProj], 1, out, true);
  const outerStrength = out.strength;
  computeSpaghettification(1020, 0, [bh], [singProj], 1, out, true);
  const innerStrength = out.strength;
  assert.ok(outerStrength > 0);
  assert.ok(innerStrength > outerStrength);

  // Player mode (includeProjectiles = false) ignores singularity projectiles
  computeSpaghettification(1020, 0, [bh], [singProj], 1, out, false);
  assert.equal(out.strength, 0);
});

test('applySpaghettificationOffset stretches along pull axis and compresses perpendicularly', () => {
  const spag = createSpaghettificationState();
  spag.strength = 1;
  spag.dirX = 1;
  spag.dirY = 0;
  spag.stretch = 3.0;
  spag.squeeze = 0.4;

  const out = { x: 0, y: 0 };
  applySpaghettificationOffset(10, 5, spag, out);
  assert.ok(Math.abs(out.x - 30) < 1e-6);
  assert.ok(Math.abs(out.y - 2) < 1e-6);

  // Identity when strength = 0
  spag.strength = 0;
  applySpaghettificationOffset(10, 5, spag, out);
  assert.equal(out.x, 10);
  assert.equal(out.y, 5);
});

test('drawPlayerHull and drawPlayerThrusters render all 5 skins across all 4 ship classes cleanly', () => {
  function createMockGraphics() {
    let draws = 0;
    let nonFinite = 0;
    const check = (...vals: number[]) => {
      for (const v of vals) {
        if (!Number.isFinite(v)) nonFinite++;
      }
    };
    const g = {
      moveTo(x: number, y: number) {
        check(x, y);
        return g;
      },
      lineTo(x: number, y: number) {
        check(x, y);
        return g;
      },
      closePath() {
        return g;
      },
      circle(x: number, y: number, r: number) {
        check(x, y, r);
        return g;
      },
      fill() {
        draws++;
        return g;
      },
      stroke() {
        draws++;
        return g;
      },
      getStats: () => ({ draws, nonFinite }),
    };
    return g;
  }

  const spag = createSpaghettificationState();
  spag.strength = 0.65;
  spag.dirX = 0.6;
  spag.dirY = 0.8;
  spag.stretch = 2.4;
  spag.squeeze = 0.5;

  for (const skinId of SHIP_SKIN_ORDER) {
    for (const shipClass of SHIP_CLASS_ORDER) {
      const spec = SHIP_CLASSES[shipClass];
      const pal = getPlayerSkinPalette(shipClass, spec.hullColor, spec.accentColor);
      assert.equal(pal.hull, spec.hullColor);
      assert.equal(pal.accent, spec.accentColor);

      const mock = createMockGraphics();
      const g = mock as unknown as Graphics;

      drawPlayerHull(
        g,
        120,
        -45,
        Math.cos(0.7),
        Math.sin(0.7),
        12,
        1.2,
        shipClass,
        skinId,
        spec.hullColor,
        spec.accentColor,
        2.5,
        true,
        spag,
      );

      const state = createTestState({
        player: {
          shipClass,
          shipSkin: skinId,
          localThrust: { x: 1, y: 0.8 },
          isBoosting: true,
        },
      });
      drawPlayerThrusters(g, 120, -45, Math.cos(0.7), Math.sin(0.7), 12, state.player, 2.5);

      // Also test reverse thrust
      state.player.localThrust.x = -1;
      drawPlayerThrusters(g, 120, -45, Math.cos(0.7), Math.sin(0.7), 12, state.player, 2.5);

      const stats = mock.getStats();
      assert.ok(stats.draws > 0, `Expected draw calls for ${skinId}/${shipClass}`);
      assert.equal(stats.nonFinite, 0, `Unexpected non-finite coord for ${skinId}/${shipClass}`);
    }
  }
});

test('TrajectoryRenderer.drawPrediction draws planetary orbital rings without planetary prediction arcs', () => {
  const circles: Array<{ x: number; y: number; r: number }> = [];
  const lineStrokes: Array<{ color: number; alpha: number }> = [];
  const g = {
    clear() {
      circles.length = 0;
      lineStrokes.length = 0;
      return g;
    },
    circle(x: number, y: number, r: number) {
      circles.push({ x, y, r });
      return g;
    },
    moveTo() {
      return g;
    },
    lineTo() {
      return g;
    },
    stroke(style: { color: number; alpha: number }) {
      lineStrokes.push(style);
      return g;
    },
    fill() {
      return g;
    },
  };

  const planetColor = 0xffaa66;
  const prediction: TrajectoryPrediction = {
    points: [
      { x: 0, y: 0, t: 0 },
      { x: 100, y: 0, t: 1 },
    ],
    timeTicks: [],
    collision: null,
    systemRelative: {
      referenceBodyId: 'sun-1',
      referenceBodyName: 'Sol',
      referenceBodyType: 'sun',
      referenceOrigin: { x: 500, y: 200 },
      influenceRadius: 1500,
      points: [
        { x: 0, y: 0, t: 0 },
        { x: 80, y: 20, t: 1 },
      ],
      timeTicks: [],
      collisionPoint: null,
      periapsis: null,
      apoapsis: null,
      bodyPaths: [
        {
          bodyId: 'planet-1',
          bodyName: 'Sol I',
          bodyType: 'planet',
          color: planetColor,
          orbitRadius: 240,
        },
      ],
    },
  };

  const renderer = new TrajectoryRenderer();
  renderer.drawPrediction(g as unknown as Graphics, prediction, 1.0, 0);

  // Expect SOI circle (r=1500) + planet orbital ring (r=240), and no ghost endpoint circle.
  assert.deepEqual(
    circles.map((c) => c.r),
    [1500, 240],
  );
  // Expect only 1 stroke using the planet color (the faint orbital ring, no predicted arc).
  const planetStrokes = lineStrokes.filter((s) => s.color === planetColor);
  assert.equal(planetStrokes.length, 1);
  assert.equal(planetStrokes[0].alpha, 0.16);
});

test('TrajectoryRenderer.drawPrediction draws transparent radial lines and intersection dots for periapsis and apoapsis', () => {
  const circles: Array<{ x: number; y: number; r: number }> = [];
  const lineSegments: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
  const strokes: Array<{ color: number; alpha: number }> = [];
  const fills: Array<{ color: number; alpha: number }> = [];
  let cursor = { x: 0, y: 0 };

  const g = {
    clear() {
      circles.length = 0;
      lineSegments.length = 0;
      strokes.length = 0;
      fills.length = 0;
      return g;
    },
    circle(x: number, y: number, r: number) {
      circles.push({ x, y, r });
      return g;
    },
    moveTo(x: number, y: number) {
      cursor = { x, y };
      return g;
    },
    lineTo(x: number, y: number) {
      lineSegments.push({ x1: cursor.x, y1: cursor.y, x2: x, y2: y });
      cursor = { x, y };
      return g;
    },
    stroke(style: { color: number; alpha: number }) {
      strokes.push(style);
      return g;
    },
    fill(style: { color: number; alpha: number }) {
      fills.push(style);
      return g;
    },
  };

  const prediction: TrajectoryPrediction = {
    points: [
      { x: 0, y: 0, t: 0 },
      { x: 100, y: 0, t: 1 },
    ],
    timeTicks: [],
    collision: null,
    systemRelative: {
      referenceBodyId: 'sun-1',
      referenceBodyName: 'Sol',
      referenceBodyType: 'sun',
      referenceOrigin: { x: 500, y: 200 },
      influenceRadius: 1500,
      points: [
        { x: 300, y: 200, t: 0 },
        { x: 800, y: 200, t: 1 },
      ],
      timeTicks: [],
      collisionPoint: null,
      periapsis: { x: 300, y: 200, t: 0.2, distance: 200 },
      apoapsis: { x: 800, y: 200, t: 0.8, distance: 300 },
      bodyPaths: [],
    },
  };

  const renderer = new TrajectoryRenderer();
  renderer.drawPrediction(g as unknown as Graphics, prediction, 1.0, 0);

  // Check radial line segments from the star origin to periapsis and apoapsis.
  assert.ok(
    lineSegments.some((s) => s.x1 === 500 && s.y1 === 200 && s.x2 === 300 && s.y2 === 200),
    'Expected radial guide line from star to periapsis',
  );
  assert.ok(
    lineSegments.some((s) => s.x1 === 500 && s.y1 === 200 && s.x2 === 800 && s.y2 === 200),
    'Expected radial guide line from star to apoapsis',
  );

  // Check transparent intersection dots at both apsides (fill + subtle outer ring).
  const periCircles = circles.filter((c) => c.x === 300 && c.y === 200);
  const apoCircles = circles.filter((c) => c.x === 800 && c.y === 200);
  assert.equal(periCircles.length, 2);
  assert.equal(apoCircles.length, 2);

  // Ensure both dots and lines use translucent alpha values (< 0.5).
  assert.equal(fills.length, 2);
  assert.ok(fills.every((f) => f.alpha > 0 && f.alpha < 0.5));
  assert.ok(
    strokes.some((s) => s.color === 0xffc87a && s.alpha > 0 && s.alpha < 0.5),
    'Expected translucent periapsis stroke',
  );
  assert.ok(
    strokes.some((s) => s.color === 0x7fd8ff && s.alpha > 0 && s.alpha < 0.5),
    'Expected translucent apoapsis stroke',
  );
});
