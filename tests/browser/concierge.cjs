/* Optional Playwright exercise for a freshly seeded, local development cinema.
   No payment action. The test releases its hold before closing the browser. */
const { strict: assert } = require('node:assert');
const { mkdirSync } = require('node:fs');
const { join } = require('node:path');
const playwright = require('playwright');
const accessibility = require('./accessibility.cjs');

const server = new URL(process.env.NEX_TEST_URL || 'http://localhost:5188');
assert(['localhost', '127.0.0.1', '[::1]'].includes(server.hostname), 'Use an isolated loopback database');
const root = server.origin;
const engine = process.env.ENGINE || 'chromium';
const captures = process.env.CAPTURES;
const width = Number(process.env.WIDTH || 375);
if (captures) mkdirSync(captures, { recursive: true });

async function exercise(browser) {
  const context = await browser.newContext({
    viewport: { width, height: width > 900 ? 924 : 812 }, timezoneId: 'America/New_York',
    locale: 'vi-VN', reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  page.setDefaultTimeout(13000);
  const errors = [];
  const holds = [];
  page.on('pageerror', err => errors.push(err.message));
  page.on('request', req => { if (req.url().endsWith('/dat-ve/giu-ghe')) holds.push(req.postDataJSON()); });
  const shot = async name => {
    await page.evaluate(() => document.fonts.ready);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `page overflow in ${name}`);
    await accessibility(page, name);
    if (captures) await page.screenshot({ path: join(captures, `${engine}-${width}-${name}.png`) });
  };
  const btn = name => page.getByRole('button', { name, exact: true });
  const dialog = page.getByRole('dialog');
  const waitPlan = async action => {
    const response = page.waitForResponse(res => res.url().endsWith('/assistant/plan'));
    await action();
    const json = await (await response).json();
    assert(json.success);
    await page.locator('.plan-loading').waitFor({ state: 'hidden' });
    return json.data;
  };
  await require('./localAssistant.cjs')(page);
  await page.goto(root);
  await page.locator('.marquee h1').waitFor();
  const title = await page.locator('.marquee h1').innerText();
  await page.locator('.marquee-paging button').last().click();
  assert.notEqual(await page.locator('.marquee h1').innerText(), title);
  await page.locator('.marquee-paging button').first().click();
  await page.locator('.marquee-art').evaluate(el => el.decode());
  await shot('home');
  await page.locator('.catalog-film .save-film').first().click();
  await page.reload();
  await page.locator('.catalog-film .save-film[aria-pressed="true"]').waitFor();
  await page.keyboard.press('Control+k');
  await dialog.getByRole('searchbox').fill('Inception');
  await dialog.getByText('Inception',{exact:true}).waitFor();
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  await btn('Đặt vé nhanh').click();
  const quick = page.locator('.manual-ticket select');
  await quick.first().selectOption({ label: 'Inception' });
  await quick.last().selectOption({ index: 1 });
  await shot('manual');
  await page.locator('.manual-ticket button').click();
  await page.waitForURL('**/login');
  await page.getByPlaceholder('Nhập tên đăng nhập').waitFor();
  await page.goto(root + '/movies/now-showing');
  await page.locator('.browse-covers').waitFor();
  await page.getByLabel('Sắp xếp').selectOption('ThoiLuong');
  await page.waitForFunction(() => document.querySelector('.browse-covers h2')?.textContent === 'Inside Out 2');
  await shot('catalog');
  await page.getByRole('searchbox').fill('Inception');
  await page.waitForFunction(() => document.querySelectorAll('.browse-covers article').length === 1);
  await page.locator('.browse-covers h2 a').click();
  await page.locator('.detail-times').waitFor();
  await page.locator('.detail-poster').evaluate(el => el.decode());
  await shot('detail');
  const moviePlan = await waitPlan(() => btn('Hỏi Nex AI').click());
  assert(moviePlan.offers.every(item => item.movie.title === 'Inception'));
  await page.locator('.ticket-review').waitFor();
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  await btn('Hỏi Nex AI').focus();
  await page.keyboard.press('Enter');
  await dialog.waitFor();
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  assert(await btn('Hỏi Nex AI').evaluate(el => el === document.activeElement));
  await page.goto(root);
  await page.getByLabel('Nhập yêu cầu cho Nex AI').fill('2 vé phim Inception, ghế giữa');
  const initial = await waitPlan(() => btn('Gửi yêu cầu cho Nex AI').click());
  assert.equal(initial.offers[0].movie.title, 'Inception');
  await page.locator('.ticket-review').waitFor();
  await shot('ticket');
  const cheaper = await waitPlan(() => btn('Rẻ nhất').click());
  assert(cheaper.offers[0].total <= initial.offers[0].total);
  const item = cheaper.offers[0];
  await page.locator('.ticket-review').click();
  await page.waitForURL('**/login');
  await page.getByText(/Nex sẽ kiểm tra/).waitFor();
  await accessibility(page, 'login');
  await page.getByPlaceholder('Nhập tên đăng nhập').fill('khachhang01');
  await page.getByPlaceholder('Nhập mật khẩu của bạn').fill('123456');
  await btn('Đăng nhập').click();
  await page.locator('.seat-grid').waitFor();
  const selected = page.locator('.seat-grid [aria-pressed="true"]');
  assert.deepEqual(await selected.allTextContents(), item.seats.map(seat => seat.label));
  assert.equal(holds.length, 0);
  await shot('seats');
  await selected.first().click();
  assert.equal(await selected.count(), 1);
  await btn('Gợi ý ghế').click();
  await page.locator('.ticket-review').waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await selected.count(), 1);
  await page.locator('.seat-grid button').filter({ hasText: item.seats[0].label }).first().click();
  const held = page.waitForResponse(res => res.url().endsWith('/dat-ve/giu-ghe'));
  await btn('Giữ ghế và tiếp tục').click();
  assert.equal((await held).status(), 200);
  assert.equal(holds.length, 1);
  assert.equal(holds[0].MaSuatChieu, item.showtimeId);
  assert.equal(holds[0].TongTienDuKien, item.total);
  assert.deepEqual(holds[0].DanhSachMaGheSuatChieu.sort(), item.seats.map(s => s.id).sort());
  await page.getByText('Xác nhận & thanh toán').waitFor();
  try {
    await page.getByRole('complementary', { name: 'Vé của bạn' }).waitFor();
    await page.getByRole('heading', { name: /Thử quy trình nhận vé|Phương thức thanh toán/ }).waitFor();
    await shot('payment');
  } finally {
    const released = page.waitForResponse(res => res.url().endsWith('/dat-ve/huy-giu-ghe'));
    await btn('Quay lại chọn ghế').click();
    assert.equal((await released).status(), 200);
  }
  await page.locator('.seat-grid').waitFor();
  assert.equal(await selected.count(), 0);

  // Simulate a competing edit between the read-only suggestion and fresh review.
  await waitPlan(() => btn('Gợi ý ghế').click());
  await page.route('**/suat-chieu/*/ghe', async route => {
    const response = await route.fetch();
    const json = await response.json();
    for (const seat of json.data.Ghe) seat.GiaVeTinhToan += 1000;
    await route.fulfill({ response, json });
  }, { times: 1 });
  await page.locator('.ticket-review').click();
  await page.getByText(/Chỗ ngồi hoặc giá đã thay đổi/).waitFor();
  assert.equal(await selected.count(), 0);
  assert(await btn('Giữ ghế và tiếp tục').isDisabled());
  assert.equal(holds.length, 1);
  assert.deepEqual(errors, []);
  await context.close();
}

(async () => {
  const browser = await playwright[engine].launch({
    ...(process.env.TEST_BROWSER_PATH && { executablePath: process.env.TEST_BROWSER_PATH }),
    ...(engine === 'chromium' && { args: ['--enable-unsafe-swiftshader'] }),
  });
  try {
    await exercise(browser);
    console.log(`Passed ${engine} ${browser.version()} at ${width}px`);
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
