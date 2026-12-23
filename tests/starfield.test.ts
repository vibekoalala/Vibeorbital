import assert from 'node:assert/strict';
import test from 'node:test';
import { StarfieldController, computeZoomFactors } from '../src/render/starfield.ts';

test('computeZoomFactors hides mid parallax and dust when zoomed out and enables them when zoomed in', () => {
  const galaxy = computeZoomFactors(0.02);
  assert.equal(galaxy.midAlpha, 0);
  assert.equal(galaxy.dustAlpha, 0);

  const far = computeZoomFactors(0.14);
  assert.equal(far.midAlpha, 0);
  assert.equal(far.dustAlpha, 0);

  const mid = computeZoomFactors(0.4);
  assert.ok(mid.midAlpha > 0 && mid.midAlpha < 1);
  assert.ok(mid.dustAlpha > 0 && mid.dustAlpha < 1);

  const flight = computeZoomFactors(0.85);
  assert.equal(flight.midAlpha, 1);
  assert.equal(flight.dustAlpha, 1);
});

test('parallax displacement scales with zoom so zoomed-out motion is nearly static', () => {
  const sfZoomedOut = new StarfieldController(10, 5, 5, () => 0.5);
  sfZoomedOut.update(0, 0, 0.02, 1 / 60);
  sfZoomedOut.update(1000, 0, 0.02, 1 / 60);

  const sfZoomedIn = new StarfieldController(10, 5, 5, () => 0.5);
  sfZoomedIn.update(0, 0, 1.0, 1 / 60);
  sfZoomedIn.update(1000, 0, 1.0, 1 / 60);

  assert.ok(Math.abs(sfZoomedOut.offsetX - 20) < 1e-6);
  assert.ok(Math.abs(sfZoomedIn.offsetX - 1000) < 1e-6);
  assert.ok(sfZoomedOut.offsetX < sfZoomedIn.offsetX * 0.05);
});

test('changing zoom while camera position is stationary does not shift starfield offset', () => {
  const sf = new StarfieldController(10, 5, 5, () => 0.5);
  sf.update(25000, -12000, 0.85, 1 / 60);
  sf.update(25000, -12000, 0.02, 1 / 60);
  sf.update(25000, -12000, 2.5, 1 / 60);

  assert.equal(sf.offsetX, 0);
  assert.equal(sf.offsetY, 0);
});

test('getParticleScreenPos wraps seamlessly within viewport bounds', () => {
  const sf = new StarfieldController(5, 5, 5, () => 0.25);
  sf.update(0, 0, 1.0, 1 / 60);
  sf.update(50000, -35000, 1.0, 1 / 60);

  for (const p of sf.particles) {
    const pos = sf.getParticleScreenPos(p, 1280, 720);
    assert.ok(pos.x >= 0 && pos.x < 1280, `x out of bounds: ${pos.x}`);
    assert.ok(pos.y >= 0 && pos.y < 720, `y out of bounds: ${pos.y}`);
  }
});
