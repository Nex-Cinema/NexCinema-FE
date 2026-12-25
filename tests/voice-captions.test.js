import { test } from 'node:test';
import assert from 'node:assert/strict';
import { captionPage, callCaptions } from '../src/services/voice/captions.js';
import { possibleEcho, recognize } from '../src/services/voice/recognition.js';
import { activeCaption } from '../src/services/voice/presentation.js';

test('long text arriving ahead of playback stays in short readable pages', () => {
  const text = 'Ngày mai có hai phim hoạt hình cho cả nhà. Bạn thích một chuyến phiêu lưu hay một câu chuyện về gia đình?';
  assert.equal(captionPage(text, 0), 'Ngày mai có hai');
  assert(!captionPage(text, 1300).includes('phiêu lưu'));
  assert(!captionPage(text, 3400).includes('Ngày mai'));
  assert.match(captionPage(text, Infinity), /gia đình\?$/);
});

test('only the active audio item is shown and a cancelled answer never becomes a chat reply', t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const pages = [], messages = [];
  const cc = callCaptions(page => pages.push(page), (...item) => messages.push(item));
  cc.message('a', { id: 'line', type: 'message' });
  cc.append('a', { item_id: 'line', transcript: 'Rạp có nhé.' });
  t.mock.timers.tick(90);
  assert.equal(pages.length, 0);
  assert(cc.start('a'));
  cc.append('a', { item_id: 'other', transcript: 'Lời sai.' });
  cc.append('a', { item_id: 'line', delta: 'Lời lặp.' });
  t.mock.timers.tick(90);
  assert.equal(pages.at(-1), 'Rạp có nhé.');
  assert(cc.stop('a', false));
  cc.append('a', { item_id: 'line', transcript: 'Không được phát lại.' });
  assert.equal(cc.start('a'), false);
  t.mock.timers.tick(1000);
  assert.deepEqual(messages, []);
  assert.equal(pages.at(-1), '');
});

test('the current call never substitutes an old chat message for missing subtitles', () => {
  for (const status of ['reconnecting','starting','speaking','searching','thinking','listening']) {
    const text = activeCaption({ status, cloudCall: true }, 'Câu cũ.');
    assert.notEqual(text, 'Câu cũ.');
  }
  const line = { state: 'heard', text: 'Tôi vừa nói.' };
  assert.equal(activeCaption({ status: 'speaking', cloudCall: true, line, partial: 'Nex nói.' }), 'Nex nói.');
  assert.equal(activeCaption({ status: 'speaking', cloudCall: true, line }), '…');
  assert.equal(activeCaption({ status: 'listening', cloudCall: false }, 'Đang thử.'), 'Đang thử.');
});

test('short or negated interjections are not blocked as echoes of the remote speaker', () => {
  const playback = 'Bạn muốn hai vé cho phim hoạt hình phải không?';
  assert(!possibleEcho('Phim hoạt hình.', playback));
  assert(!possibleEcho('Không, hai vé cho phim hoạt hình.', playback));
  assert(possibleEcho('HAI VÉ cho phim hoạt hình!', playback));
  assert(!possibleEcho('Hai vé cho phim hoạt hình!', ''));
  assert.equal(recognize({ transcript: '  ' }, 2000), undefined);
  assert.equal(recognize({ transcript: '...?' }, 2000), undefined);
  assert.deepEqual(recognize({ transcript: '  Ừ. ' }, 80), { text: 'Ừ.', uncertain: false });
});
