import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openInput } from '../src/services/voice/microphone.js';

function setup(t, acquisition) {
  const controller = new AbortController();
  const tracks = [];
  const getUserMedia = t.mock.fn(async ({ audio }) => {
    const id = audio.deviceId?.exact || 'default';
    await acquisition?.(id);
    const track = { enabled: true, label: id, stop: t.mock.fn(), readyState: 'live' };
    tracks.push(track);
    return { getAudioTracks: () => [track], getTracks: () => [track] };
  });
  for (const [name, value] of Object.entries({ window: { isSecureContext: true }, navigator: { mediaDevices: { getUserMedia } } })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, name, previous);
      else delete globalThis[name];
    });
  }
  t.after(() => controller.abort());
  return { controller, tracks, getUserMedia };
}

test('a replacement inherits mute changes while both inputs are open', async t => {
  const { controller, tracks, getUserMedia } = setup(t);
  const onLost = t.mock.fn();
  const input = await openInput(controller.signal, '', onLost);
  assert.equal(getUserMedia.mock.calls[0].arguments[0].audio.deviceId, undefined);
  const pending = Promise.withResolvers();
  const ready = Promise.withResolvers();
  input.setMuted(true);
  input.useSink(next => {
    assert.equal(next.getAudioTracks()[0].enabled, false);
    ready.resolve();
    return pending.promise;
  });
  const swap = input.switchTo('headset');
  await ready.promise;
  assert.deepEqual(getUserMedia.mock.calls[1].arguments[0].audio.deviceId, { exact: 'headset' });
  assert.equal(tracks[0].stop.mock.callCount(), 0);
  input.setMuted(false);
  assert(tracks.every(track => track.enabled));
  input.setMuted(true);
  await assert.rejects(input.switchTo('other'), /Đang đổi mic/);
  pending.resolve();
  assert.equal(await swap, 'headset');
  assert(!input.stream.getAudioTracks()[0].enabled);
  assert.equal(tracks[0].stop.mock.callCount(), 1);
  assert.equal(tracks[0].onended, null);
  tracks[1].onended();
  assert.equal(onLost.mock.callCount(), 1);
  controller.abort();
  assert(tracks.every(track => track.stop.mock.callCount() === 1));
});

test('failure to attach the new mic keeps the old one connected', async t => {
  const { controller, tracks } = setup(t);
  const input = await openInput(controller.signal, 'usb', () => assert.fail());
  input.useSink(async () => { throw new Error('switch failed'); });
  await assert.rejects(input.switchTo('headset'), /switch failed/);
  assert.equal(input.stream.getAudioTracks()[0], tracks[0]);
  assert.equal(tracks[0].stop.mock.callCount(), 0);
  assert.equal(tracks[1].stop.mock.callCount(), 1);
});

test('ending a call during an input permission prompt releases even a late grant', async t => {
  const consent = Promise.withResolvers();
  const { controller, tracks } = setup(t, id => id === 'second' ? consent.promise : undefined);
  const input = await openInput(controller.signal, 'first', () => assert.fail());
  input.useSink(() => assert.fail('a late stream cannot reach the sender'));
  const switchMic = input.switchTo('second');
  controller.abort();
  consent.resolve();
  await assert.rejects(switchMic, { name: 'AbortError' });
  assert.equal(tracks.length, 2);
  assert(tracks.every(track => track.stop.mock.callCount() === 1));
});

test('hangup during sender replacement immediately closes both streams', async t => {
  const { controller, tracks } = setup(t);
  const input = await openInput(controller.signal, '', () => assert.fail());
  const swap = Promise.withResolvers();
  const ready = Promise.withResolvers();
  input.useSink(() => { ready.resolve(); return swap.promise; });
  const switchMic = input.switchTo('usb');
  await ready.promise;
  controller.abort();
  assert(tracks.every(track => track.stop.mock.callCount() === 1));
  swap.resolve();
  await assert.rejects(switchMic, { name: 'AbortError' });
  await assert.rejects(input.switchTo('another'), { name: 'AbortError' });
  assert.equal(tracks.length, 2);
});
test('a disabled echo canceller gets one same-device retry, with the real setting verified', async t => {
  const { controller, tracks, getUserMedia } = setup(t);
  const { captureMicrophone, echoSetting } = await import('../src/services/voice/microphone.js');
  const applyConstraints = t.mock.fn(async () => { throw new DOMException('Unavailable'); });
  const track = { getSettings: () => ({ echoCancellation: false }),
    getConstraints: () => ({ deviceId: { exact: 'usb' } }), applyConstraints, stop() {} };
  getUserMedia.mock.mockImplementationOnce(async ({ audio }) => {
    assert.equal(audio.echoCancellation, true);
    return { getAudioTracks: () => [track], getTracks: () => [track] };
  });
  await captureMicrophone(controller.signal, 'usb');
  assert.deepEqual(applyConstraints.mock.calls[0].arguments[0], {
    deviceId: { exact: 'usb' }, echoCancellation: { exact: true },
  });
  assert.equal(echoSetting(track), 'off');
  for (const value of [true, 'all', 'remote-only']) {
    assert.equal(echoSetting({ getSettings: () => ({ echoCancellation: value }) }), 'on');
  }
  assert.equal(echoSetting(tracks[0]), 'unknown');
});
