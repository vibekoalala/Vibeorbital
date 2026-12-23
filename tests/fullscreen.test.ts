import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isFullscreenActive,
  isFullscreenSupported,
  toggleFullscreen,
  type FullscreenDocumentLike,
} from '../src/ui/fullscreen.ts';

test('isFullscreenSupported returns false when document or API is missing', () => {
  assert.equal(isFullscreenSupported(undefined), false);
  assert.equal(isFullscreenSupported({}), false);
  assert.equal(
    isFullscreenSupported({ fullscreenEnabled: false, documentElement: { requestFullscreen() {} } }),
    false,
  );
  assert.equal(
    isFullscreenSupported({ fullscreenEnabled: true, documentElement: {} }),
    false,
  );
});

test('isFullscreenSupported handles standard and webkit prefixes', () => {
  assert.equal(
    isFullscreenSupported({
      fullscreenEnabled: true,
      documentElement: { requestFullscreen() {} },
    }),
    true,
  );
  assert.equal(
    isFullscreenSupported({
      webkitFullscreenEnabled: true,
      documentElement: { webkitRequestFullscreen() {} },
    }),
    true,
  );
});

test('isFullscreenActive reflects fullscreenElement and webkitFullscreenElement', () => {
  assert.equal(isFullscreenActive(undefined), false);
  assert.equal(isFullscreenActive({ fullscreenElement: null }), false);
  assert.equal(isFullscreenActive({ fullscreenElement: {} as Element }), true);
  assert.equal(isFullscreenActive({ webkitFullscreenElement: {} as Element }), true);
});

test('toggleFullscreen enters fullscreen, attempts landscape lock, and exits cleanly', async () => {
  let lockedOrientation: string | null = null;
  let exitCalled = false;
  const doc: FullscreenDocumentLike = {
    fullscreenEnabled: true,
    fullscreenElement: null,
    documentElement: {
      async requestFullscreen() {
        doc.fullscreenElement = {} as Element;
      },
    },
    async exitFullscreen() {
      exitCalled = true;
      doc.fullscreenElement = null;
    },
  };

  const entered = await toggleFullscreen(doc, {
    async lock(o: string) {
      lockedOrientation = o;
    },
  });
  assert.equal(entered, true);
  assert.equal(lockedOrientation, 'landscape');

  const exited = await toggleFullscreen(doc);
  assert.equal(exited, false);
  assert.equal(exitCalled, true);
});

test('toggleFullscreen returns false safely when unsupported or rejected', async () => {
  assert.equal(await toggleFullscreen({}), false);

  const rejectedDoc: FullscreenDocumentLike = {
    fullscreenEnabled: true,
    fullscreenElement: null,
    documentElement: {
      async requestFullscreen() {
        throw new Error('Blocked');
      },
    },
  };
  assert.equal(await toggleFullscreen(rejectedDoc), false);
});
