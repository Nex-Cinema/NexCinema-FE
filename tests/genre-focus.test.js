import test from 'node:test';
import assert from 'node:assert/strict';
import { genreFocus, focusedReply } from '../src/services/voice/genreFocus.js';

const topic = { engaged: true, tickets: true, genres: 'Hành động' };
test('clear genre corrections contain just the new category and bounded refinements', () => {
  for (const line of ['PHIM HOẠT HÌNH', 'ờ, phim hoạt hình', 'hoạt hình cơ mà',
    'Không, phim hoạt hình!', 'Không phải Endgame, phim hoạt hình cơ.', 'Đổi sang phim hoạt hình thay vì Avengers Endgame',
    'Tôi đã bảo phim hoạt hình mà', 'Không muốn xem Endgame, mình muốn phim hoạt hình', 'Phim hoạt hình chứ không phải phim hành động']) {
    assert.deepEqual(genreFocus(line, topic), { genre: 'Hoạt hình', tickets: true, query: 'Phim hoạt hình' }, line);
  }
  const family = genreFocus('Tìm phim hoạt hình cho gia đình vào ngày mai.', topic);
  assert.equal(family.query, 'Phim hoạt hình cho gia đình ngày mai');
  assert.equal(genreFocus('Phim kinh dị tối mai', topic).query, 'Phim kinh dị tối mai');
  assert.equal(genreFocus('Phim hành động chứ không phải hoạt hình', { ...topic, genres: 'Hoạt hình' }).genre, 'Hành động');
});
test('do not override a genuine question, a refusal, dialogue with a title, or a sensitive action', () => {
  for (const line of ['Có phải phim hoạt hình không?', 'Endgame có phải hoạt hình không?', 'Phim này giống hoạt hình không?',
    'Hoạt hình khác hành động thế nào?', 'Mình không thích hoạt hình', 'Không phải hoạt hình', 'Không phải phim hoạt hình', 'Không muốn xem phim hoạt hình',
    'Mình thích nhạc phim hoạt hình lắm', 'Phim hoạt hình Inside Out 2', 'Phim hoạt hình hay phim kinh dị',
    'Đặt vé phim hoạt hình', 'Có phim hoạt hình gì hay?', 'Chốt phim hoạt hình', 'Giữ ghế rồi tìm phim hoạt hình',
    'phim hành động', 'tạm biệt, phim hoạt hình', 'Mình muốn xem phim giống phim hoạt hình']) {
    assert.equal(genreFocus(line, topic), undefined, line);
  }
  assert.equal(genreFocus('Phim hoạt hình', { ...topic, locked: true }), undefined);
  assert.equal(genreFocus('Phim hoạt hình', { engaged: false }), undefined);
});
test('unverified or wrong-category data never becomes a spoken recommendation', () => {
  const focus = genreFocus('Hoạt hình', topic);
  for (const result of [undefined, { offers: [{ movie: { title: 'Endgame', genres: 'Hành động' }, seats: [] }] }]) {
    const payload = JSON.stringify(focusedReply(focus, result, 'key').input);
    assert.doesNotMatch(payload, /Endgame/);
    assert.match(payload, /unavailable/);
  }
});
