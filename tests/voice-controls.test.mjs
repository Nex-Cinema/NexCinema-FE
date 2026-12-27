import { test } from 'node:test';
import assert from 'node:assert/strict';
import { voiceControl } from '../src/services/voice/commands.js';

const choices = [{ showtimeId: 's1' }, { showtimeId: 's2' }, { showtimeId: 's3' }];

test('an explicit mute keeps the local call available for manual resumption', () => {
  for (const text of ['Tắt mic.', 'Tắt micro giúp mình', 'Stop microphone']) {
    assert.deepEqual(voiceControl(text, choices), { type: 'mute' });
  }
});

test('voice stops recording without affecting the booking', () => {
  for (const text of ['Gác máy nhé', 'Cúp máy giúp mình', 'Hãy dừng cuộc gọi', 'Dừng nghe', 'M mình muốn kết thúc cuộc gọi', 'Mình muốn thiết thúc cuộc gọi.', 'Stop listening']) {
    assert.deepEqual(voiceControl(text, choices), { type: 'stop' });
  }
});

test('an explicit command opens only the visible suggestion or an available ordinal', () => {
  assert.equal(voiceControl('Cho mình xem sơ đồ ghế.', choices).offer, choices[0]);
  assert.equal(voiceControl('Mở sơ đồ chỗ ngồi nhé.', choices, 's3').offer, choices[2]);
  assert.equal(voiceControl('Mở sơ đồ ghế suất thứ hai.', choices, 's3').offer, choices[1]);
  assert.equal(voiceControl('Xem sơ đồ ghế của phương án số 3', choices).offer, choices[2]);
  assert.equal(voiceControl('Nex ơi mở sơ đồ ghế', [], 's1').type, 'missing');
  assert.equal(voiceControl('Show seat map', choices, 'gone').type, 'missing');
  assert.equal(voiceControl('Mở sơ đồ ghế suất thứ ba', choices.slice(0,2)).type, 'missing');
});

test('local speech opens the same review without any hold or payment action', () => {
  assert.deepEqual(voiceControl('Chốt suất này cho mình nhé.', choices), { type: 'prepare', choice: 'selected' });
  assert.deepEqual(voiceControl('chúc suất này cho bình nhé.', choices), { type: 'prepare', choice: 'selected' });
  assert.deepEqual(voiceControl('chốt suất này cho bình nhé.', choices), { type: 'prepare', choice: 'selected' });
  assert.deepEqual(voiceControl('lấy xuất thứ hai nhé.', choices), { type: 'prepare', choice: 'second' });
  assert.deepEqual(voiceControl('Lấy suất thứ hai.', choices), { type: 'prepare', choice: 'second' });
  for (const text of ['Đừng chốt suất này', 'Chốt suất này được không?', 'Chốt suất này rồi thanh toán']) {
    assert.equal(voiceControl(text, choices), null);
  }
});

test('negations, compound requests and payment commands cannot open checkout', () => {
  for (const text of ['Đừng mở sơ đồ ghế', 'Chưa cần xem sơ đồ ghế.', 'Tất cả phim', 'Giữ ghế và thanh toán',
    'Mở sơ đồ ghế rồi chốt vé', 'Có thể xem sơ đồ ghế không?', 'Tôi muốn mua vé', 'Đặt luôn đi', 'Bỏ điều kiện giờ']) {
    assert.equal(voiceControl(text, choices), null);
  }
});
test('local preview commands are anchored, read-only and distinguish the 3D view from purchases', () => {
  assert.deepEqual(voiceControl('Cho mình xem thử từ ghế D 3 nhé.',choices),{ type:'view',action:'preview',labels:['D3'] });
  assert.deepEqual(voiceControl('So sánh góc nhìn A3 và D3',choices),{ type:'view',action:'preview',labels:['A3','D3'] });
  assert.equal(voiceControl('Xem sang phải.',choices).action,'view_right');
  assert.equal(voiceControl('Tắt đèn',choices).action,'lights_off');
  assert.equal(voiceControl('Về 2D',choices).action,'show');
  for(const text of ['Đừng xem từ D3', 'Đặt D4 đi', 'Chọn ghế này', 'Cho xem từ D3 rồi đặt đi', 'Xem từ ghế D3 hay D4']) {
    assert.equal(voiceControl(text,choices),null,text);
  }
});
