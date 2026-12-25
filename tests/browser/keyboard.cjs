/* Traverse real seats without placing a hold. The seed has a 5 × 6 room
   with two-column couples on row E. */
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const root = new URL(process.env.NEX_TEST_URL || 'http://localhost:5188');
assert(['localhost', '127.0.0.1', '[::1]'].includes(root.hostname));

async function check(browser, width) {
  const context = await browser.newContext({
    viewport: { width, height: width < 600 ? 844 : 910 }, reducedMotion: 'reduce', timezoneId: 'Asia/Tokyo',
  });
  const p = await context.newPage();
  p.setDefaultTimeout(14000);
  const errors = [];
  p.on('pageerror', error => errors.push(error.message));
  p.on('request', req => { if (/\/dat-ve\//.test(req.url())) errors.push(req.url()); });
  await require('./localAssistant.cjs')(p);
  await p.goto(root.origin);
  await p.getByLabel('Nhập yêu cầu cho Nex AI').fill('Hai vé Inception 2D');
  await p.getByLabel('Gửi yêu cầu cho Nex AI').click();
  await p.locator('.ticket-review').click();
  await require('./mockCustomer.cjs')(p);
  await p.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  const seat = label => p.locator('.seat-grid button').filter({ hasText: label });
  await seat('C3').waitFor();
  const shot = async name => {
    if (process.env.CAPTURES) await p.screenshot({ path: `${process.env.CAPTURES}/${name}-${width}.png` });
  };
  await p.getByText('Đăng nhập thành công!').waitFor({ state: 'hidden' });
  await shot('floor');
  await seat('C3').focus();
  for (const [key, label] of [['ArrowRight', 'C4'], ['ArrowDown', 'D4'], ['ArrowDown', 'E3'], ['Home', 'E1'], ['End', 'E5']]) {
    await p.keyboard.press(key);
    assert((await p.locator('.seat-grid button:focus').innerText()).startsWith(label));
  }
  await shot('floor-focused');
  await p.keyboard.press('Enter');
  assert.equal(await seat('E5').getAttribute('aria-pressed'), 'true');
  await p.keyboard.press('Space');
  assert.equal(await seat('E5').getAttribute('aria-pressed'), 'false');
  assert.equal(await p.locator('.seat-grid button[aria-pressed=true]').count(), 2);
  assert.deepEqual(errors, []);
  await context.close();
  console.log('PASS keyboard seats, double-width travel, toggle and no holds', width);
}

(async () => {
  const browser = await chromium.launch();
  try { for (const width of [390, 1280, 320]) await check(browser, width); } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
