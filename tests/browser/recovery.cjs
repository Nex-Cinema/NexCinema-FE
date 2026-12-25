/* No checkout. Exercise a transient failure on each step before choosing seats. */
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const origin = new URL(process.env.NEX_TEST_URL || 'http://localhost:5188');
assert(['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname));
const root = origin.origin;

async function exercise(browser) {
  const page = await browser.newPage({ viewport: { width: 360, height: 750 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(9000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', req => { if (req.url().includes('/dat-ve/')) errors.push('unexpected booking operation'); });
  const failOnce = url => page.route(url, route => route.abort('failed'), { times: 1 });
  const btn = name => page.getByRole('button', { name, exact: true });
  const movie = name => page.getByRole('dialog').getByText(name, { exact: true });
  const selected = page.locator('.ticket-paper');
  await require('./localAssistant.cjs')(page);
  await page.goto(root);
  await page.locator('.marquee h1').waitFor();
  await page.keyboard.press('Control+k');
  await page.getByRole('searchbox').fill('Người Nhện');
  await movie('Spider-Man: No Way Home').waitFor();
  await page.getByRole('searchbox').fill('Inception');
  await failOnce('**/phim/*/suat-chieu');
  await movie('Inception').click();
  await page.getByText(/Chưa tải được lịch chiếu/).waitFor();
  assert.equal((await page.locator('h1').innerText()).trim(), 'Inception');
  await btn('Thử lại').click();
  await btn('Chọn ghế').waitFor();
  console.log('PASS Vietnamese alias search and independent schedule retry');

  await failOnce('**/assistant/plan');
  await btn('Hỏi Nex AI').click();
  await btn('Thử lại').click();
  await selected.waitFor();
  assert.match(await selected.innerText(), /Inception/);
  await page.keyboard.press('Escape');
  await page.goto(root);
  const input = page.getByLabel('Nhập yêu cầu cho Nex AI');
  await input.fill('3 vé phim Incepton');
  await btn('Gửi yêu cầu cho Nex AI').click();
  await page.locator('.alternative-list button').click();
  await selected.waitFor();
  assert.match(await selected.innerText(), /3 người/);
  assert.match(await selected.innerText(), /Inception/);
  await page.keyboard.press('Escape');
  await input.fill('Hai vé ghế đôi dưới 100k');
  await btn('Gửi yêu cầu cho Nex AI').click();
  const opt = page.locator('.alternative-list button').first();
  await opt.waitFor();
  assert.equal(await selected.count(), 0);
  assert.equal(await page.locator('.ticket-review').count(), 0);
  assert.match(await opt.innerText(), /Cho phép tổng/);
  const amount = (await opt.innerText()).split('\n')[0].replace(/\D/g, '');
  await opt.click();
  await selected.waitFor();
  assert.equal((await page.locator('.ticket-sum strong').innerText()).replace(/\D/g, ''), amount);
  assert.match(await selected.innerText(), /2 người/);
  const film = await selected.locator('h3').innerText();
  const seat = await page.locator('.ticket-seats strong').innerText();
  console.log('PASS plan retry, explicit typo and budget changes, no silent replacement');

  await page.locator('.ticket-review').click();
  await require('./mockCustomer.cjs')(page);
  await failOnce('**/api/v1/suat-chieu/*');
  await btn('Đăng nhập').click();
  await page.getByText('Chưa mở được suất chiếu').waitFor();
  await btn('Thử lại').click();
  await page.locator('.studio-picked button').first().waitFor();
  assert.match(await page.locator('.studio-picked').innerText(), new RegExp(seat));
  assert((await page.locator('main').innerText()).includes(film));
  await page.goto(root + '/booking/not-a-show');
  await page.getByRole('link', { name: 'Xem lịch chiếu', exact: true }).click();
  await page.locator('#lich-chieu-section article').first().waitFor();
  assert.deepEqual(errors, []);
  console.log('PASS retry after login retains the exact seats and film, invalid links recover, no holds');
}

(async () => {
  const browser = await chromium.launch();
  try { await exercise(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
