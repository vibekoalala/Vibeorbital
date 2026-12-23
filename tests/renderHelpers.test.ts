import assert from 'node:assert/strict';
import test from 'node:test';
import { computeEdgeChevronPose } from '../src/render/tacticalOverlayRenderer.ts';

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
