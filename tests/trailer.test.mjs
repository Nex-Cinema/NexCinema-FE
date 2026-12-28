import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getYoutubeEmbedUrl, theatreEmbedUrl, youtubeId } from '../src/utils/video.js';

test('movie detail and home can accept standard, shortened and embedded trailer URLs', () => {
  const id = 'Ab01-Cde_F9';
  const player = `https://www.youtube-nocookie.com/embed/${id}?autoplay=1`;
  for (const url of [
    `https://www.youtube.com/watch?list=playlist&v=${id}&t=30s`,
    `https://youtu.be/${id}?feature=shared`,
    `https://m.youtube.com/shorts/${id}`, player,
  ]) {
    assert.equal(youtubeId(url), id);
    assert.equal(getYoutubeEmbedUrl(url), player);
    assert.equal(getYoutubeEmbedUrl(url, false), `https://www.youtube.com/embed/${id}?autoplay=1`);
  }
});

test('placeholders, lookalike hosts and malformed video IDs do not open an empty player', () => {
  for (const raw of [0, null, '', 'https://example.com', 'https://fakeyoutube.com/watch?v=YoHD9XEInc0',
    'https://example.com/?q=https://youtu.be/YoHD9XEInc0', 'https://youtube.com/watch?v=YoHD9XEInc0X',
    'https://youtu.be/short', 'https://youtu.be/YoHD9XEInc!', 'javascript://youtube.com/watch?v=YoHD9XEInc0']) {
    assert.equal(getYoutubeEmbedUrl(raw), '');
    assert.equal(getYoutubeEmbedUrl(raw, false), '');
  }
});

test('the auditorium loads the official inline player with autoplay, hiding the timeline and deferring sound in calls', () => {
  const origin = 'https://cinema.example';
  const trailer = 'https://youtu.be/irVNGjRFZGk?autoplay=1&origin=https://other.example';
  const url = new URL(theatreEmbedUrl(trailer, origin));
  assert.equal(url.origin + url.pathname, 'https://www.youtube.com/embed/irVNGjRFZGk');
  assert.deepEqual(Object.fromEntries(url.searchParams), { enablejsapi: '1', playsinline: '1', controls: '0', autoplay: '1', origin });
  assert.equal(new URL(theatreEmbedUrl(trailer, origin, false, true)).searchParams.get('autoplay'), '0');
  assert.equal(new URL(theatreEmbedUrl(trailer, origin, true)).hostname, 'www.youtube-nocookie.com');
  assert.equal(theatreEmbedUrl('https://cinema.example/embed/irVNGjRFZGk', origin), '');
});
