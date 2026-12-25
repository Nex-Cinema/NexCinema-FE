const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const assert = require('node:assert/strict');

const phrases = {
  action: 'Đặt hai vé xem phim hành động sau bảy giờ tối.',
  double: 'Mình muốn ghế đôi.',
  map: 'Cho mình xem sơ đồ ghế.',
  prepare: 'Chốt suất này.',
  stop: 'Mình muốn kết thúc cuộc gọi.',
};

module.exports = async function sample(key) {
  assert(Object.hasOwn(phrases, key));
  if (process.env.NEX_DYNAMIC_TEST_VOICE !== '1') return readFileSync(join(__dirname, key + '.wav'));
  const port = Number(process.env.NEX_LOCAL_AI_PORT || 5049);
  assert(Number.isInteger(port) && port > 0 && port <= 65535);
  const res = await fetch(`http://127.0.0.1:${port}/speak`, { method: 'POST', body: phrases[key], redirect: 'error' });
  assert(res.ok);
  return Buffer.from(await res.arrayBuffer());
};
