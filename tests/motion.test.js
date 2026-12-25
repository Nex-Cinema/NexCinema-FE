import { test } from 'node:test';
import assert from 'node:assert/strict';
import { changeSurface } from '../src/utils/viewMotion.js';

function browser(t, reduced = false) {
  const pending = [];
  const root = { dataset: {} };
  const doc = {
    documentElement: root,
    startViewTransition(update) {
      const done = Promise.withResolvers();
      const ready = Promise.withResolvers();
      const skipTransition = t.mock.fn(() => ready.reject(new Error('skipped')));
      pending.push({ update, done, ready, skipTransition });
      return { ready: ready.promise, finished: done.promise, skipTransition };
    },
  };
  for (const [key, value] of Object.entries({ document: doc, window: { matchMedia: () => ({ matches: reduced }) } })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, key, previous);
      else delete globalThis[key];
    });
  }
  return { pending, root, doc };
}

test('closing the assistant cancels a pending dial even if the skipped transition runs later', async t => {
  const { pending, root } = browser(t);
  const updates = [];
  changeSurface('dial', () => updates.push('mic'));
  changeSurface('dismiss', () => updates.push('closed'));
  assert.equal(pending[0].skipTransition.mock.callCount(), 1);
  pending[0].update();
  pending[0].done.resolve();
  await pending[0].done.promise;
  assert.equal(root.dataset.nexMotion, 'dismiss');
  pending[1].update();
  pending[1].done.resolve();
  await pending[1].done.promise;
  assert.deepEqual(updates, ['closed']);
  assert.equal(root.dataset.nexMotion, undefined);
});

test('a second tap cannot supersede hangup or leave a stale call on screen', async t => {
  const { pending, root } = browser(t);
  const updates = [];
  changeSurface('hangup', () => updates.push('ended'));
  changeSurface('minimize', () => updates.push('minimized'));
  assert.equal(pending.length, 1);
  pending[0].skipTransition();
  pending[0].update();
  pending[0].done.resolve();
  await pending[0].done.promise;
  assert.deepEqual(updates, ['ended']);
  assert.equal(root.dataset.nexMotion, undefined);
});

test('reduced motion commits without capturing a frame', t => {
  const { pending } = browser(t, true);
  const apply = t.mock.fn();
  changeSurface('expand', apply);
  assert.equal(pending.length, 0);
  assert.equal(apply.mock.callCount(), 1);
});

test('missing and failing snapshot APIs preserve the action', t => {
  const { doc, root } = browser(t);
  const apply = t.mock.fn();
  doc.startViewTransition = () => { throw new Error('unsupported'); };
  changeSurface('dial', apply);
  delete doc.startViewTransition;
  changeSurface('minimize', apply);
  assert.equal(apply.mock.callCount(), 2);
  assert.equal(root.dataset.nexMotion, undefined);
});
