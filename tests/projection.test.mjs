import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { projectionFor, projectionSource, sampleProjection } from '../src/utils/projection.js';
import { videoProjection } from '../src/components/Seats/theatre/videoProjection.js';

test('only public HTTPS media or local trailer files reach the projector', () => {
  for (const path of [
    '/trailers/film-01.mp4',
    '/trailers/film.WEBM',
    'https://media.example.org/a/p.mp4?v=1',
  ]) {
    assert.equal(projectionSource(' ' + path + ' '), path);
  }
  for (const path of [
    undefined,
    {},
    12,
    '',
    '/api/movie.mp4',
    '//media.example.org/clip.mp4',
    '/trailers/../x.mp4',
    '/trailers/%2e%2e%2Fx.mp4',
    'http://example.org/clip.mp4',
    'data:video/mp4;base64,',
    'javascript:example.mp4',
    'https://www.youtube.com/embed/clip.mp4',
    'https://youtu.be/example',
    'https://a:b@media.example.org/clip.mp4',
    'https://media.example.org/watch?q=.webm',
    'https://media.example.org/a.mp4#chapter',
    'https://cdn.example.org/' + 'a'.repeat(2048) + '.mp4',
  ])
    assert.equal(projectionSource(path), '');
});

test('the current screening is authoritative, including an explicit removal of a trailer', () => {
  const catalogue = { MaPhim: 'a', Trailer: 'https://youtu.be/YoHD9XEInc0', Trailer3D: '/trailers/a.mp4' };
  assert.equal(projectionFor({ MaPhim: 'a' }, catalogue).source, catalogue.Trailer3D);
  assert.equal(projectionFor({ MaPhim: 'a', Trailer3D: null }, catalogue).source, '');
  assert.equal(projectionFor({ MaPhim: 'b' }, catalogue).source, '');
  assert.equal(projectionFor({ MaPhim: 'b' }, catalogue).trailer, undefined);
  const film = { MaPhim: 'b', Trailer: 'https://youtu.be/SEUXfv87Wpk', Trailer3D: '/trailers/b.webm' };
  assert.deepEqual(projectionFor(film, catalogue), { source: film.Trailer3D, trailer: film.Trailer });
  assert.equal(projectionFor({ Trailer: '/trailers/legacy.mp4' }).source, '/trailers/legacy.mp4');
});

function projector() {
  const original = {};
  const panel = { material: original };
  const lights = { film: { value: false }, zones: { value: null }, bounce: { value: true } };
  let frames = 0,
    redraws = 0,
    target = 'old';
  const driver = videoProjection(panel, { aspectRatio: 2 }, lights, () => redraws++);
  const renderer = {
    getRenderTarget: () => target,
    setRenderTarget: value => {
      target = value;
    },
    render() {
      frames++;
    },
  };
  return {
    panel,
    original,
    lights,
    driver,
    renderer,
    update: () => driver.update(renderer),
    frames: () => frames,
    redraws: () => redraws,
  };
}

function movie() {
  let id = 0;
  const callbacks = new Map();
  return Object.assign(new EventTarget(), {
    readyState: 4,
    videoWidth: 1280,
    videoHeight: 720,
    currentTime: 0,
    paused: false,
    callbacks,
    requestVideoFrameCallback(fn) {
      callbacks.set(++id, fn);
      return id;
    },
    cancelVideoFrameCallback(handle) {
      callbacks.delete(handle);
    },
    pause() {
      this.paused = true;
    },
    next(time) {
      this.currentTime = time;
      for (const [key, fn] of [...callbacks]) {
        callbacks.delete(key);
        fn(0, { mediaTime: time });
      }
    },
  });
}

test('one light pass per video frame, correct aspect and history reset, no lingering decoder hooks', () => {
  const p = projector();
  const first = movie(),
    second = movie();
  p.driver.attach(first);
  p.update();
  const uniforms = p.panel.material.uniforms;
  assert.deepEqual(uniforms.fit.value.toArray(), [1.125, 1]);
  const frame = p.lights.zones.value;
  assert.equal(frame.image.width, 4);
  assert.equal(frame.image.height, 2);
  assert.equal(p.renderer.getRenderTarget(), 'old');
  assert.equal(p.lights.film.value, true);
  p.update();
  assert.equal(p.frames(), 1);
  first.next(1 / 24);
  p.update();
  assert.notEqual(p.lights.zones.value, frame);
  assert.equal(uniforms.previous.value, frame);
  assert.ok(uniforms.blend.value > 0 && uniforms.blend.value < 1);
  first.dispatchEvent(new Event('seeked'));
  p.update();
  assert.equal(uniforms.blend.value, 1);
  p.driver.setBounce(false);
  p.update();
  first.next(4);
  p.update();
  assert.equal(p.frames(), 3);
  assert.equal(p.lights.bounce.value, false);
  p.driver.setBounce(true);
  p.update();
  assert.equal(p.frames(), 4);
  assert.equal(uniforms.blend.value, 1);
  p.driver.attach(second);
  assert.equal(first.callbacks.size, 0);
  assert.equal(first.paused, true);
  p.update();
  second.dispatchEvent(new Event('error'));
  assert.equal(p.panel.material, p.original);
  assert.equal(p.lights.film.value, false);
  assert.equal(p.lights.zones.value, null);
  p.driver.dispose();
  assert.equal(second.callbacks.size, 0);
  const idle = p.redraws();
  second.next(9);
  second.dispatchEvent(new Event('seeked'));
  assert.equal(p.redraws(), idle);
});

test('the fallback clock advances only while playing and restores the active render target on error', () => {
  const p = projector();
  const clip = movie();
  delete clip.requestVideoFrameCallback;
  p.driver.attach(clip);
  p.update();
  clip.currentTime = 0.04;
  p.update();
  assert.equal(p.frames(), 2);
  clip.pause();
  clip.dispatchEvent(new Event('pause'));
  p.update();
  const before = p.redraws();
  p.update();
  assert.equal(p.redraws(), before);
  clip.dispatchEvent(new Event('seeked'));
  p.renderer.render = () => {
    throw new Error('render failed');
  };
  assert.throws(p.update, /render failed/);
  assert.equal(p.renderer.getRenderTarget(), 'old');
  p.driver.dispose();
});

test('the reserved seed URL uses the labeled demo and keeps its own YouTube trailer', () => {
  const trailer = 'https://youtu.be/SEUXfv87Wpk';
  assert.equal(sampleProjection, '/trailers/nex-orbit.mp4');
  assert.deepEqual(projectionFor({ Trailer3D: sampleProjection, Trailer: trailer }), { source: '', trailer });
});

test('the silent local demo is a fast-start MP4', async () => {
  const file = await readFile(new URL('../public' + sampleProjection, import.meta.url));
  assert.equal(file.toString('ascii', 4, 8), 'ftyp');
  assert.ok(file.indexOf('moov') > 0 && file.indexOf('moov') < file.indexOf('mdat'));
  assert.equal(file.indexOf('soun'), -1);
});
