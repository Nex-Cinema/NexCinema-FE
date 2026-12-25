/* Local demo only. Read a real saved booking and simulate failures on sibling
   endpoints. Never cancel, submit a refund, change the account or issue a ticket. */
const assert = require('node:assert/strict');
const accessibility = require('./accessibility.cjs');
const { chromium } = require('playwright');
const { readFileSync } = require('node:fs');
const root = new URL(process.env.NEX_TEST_URL || 'http://localhost:5188');
assert(['localhost', '127.0.0.1', '[::1]'].includes(root.hostname));

async function exercise(browser, width) {
  const context = await browser.newContext({
    viewport: { width, height: 844 }, timezoneId: 'America/New_York', reducedMotion: 'reduce',
  });
  const p = await context.newPage();
  p.setDefaultTimeout(13000);
  const issues = [];
  p.on('pageerror', e => issues.push(e.message));
  p.on('request', request => {
    if (request.method() !== 'GET' && /dat-ve|hoan-tien|tai-khoan/.test(request.url())) issues.push(request.url());
  });
  const audit = async name => {
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'overflow in ' + name);
    await accessibility(p, name);
    if (process.env.CAPTURES && ['wallet', 'refunds'].includes(name)) {
      await p.screenshot({ path: `${process.env.CAPTURES}/${name}-${width}.png` });
    }
  };
  const click = name => p.getByRole('button', { name, exact: true }).click();
  await p.goto(root.origin + '/login');
  await p.getByPlaceholder('Nhập tên đăng nhập').fill('khachhang01');
  await p.getByPlaceholder('Nhập mật khẩu của bạn').fill('123456');
  await click('Đăng nhập');
  await p.locator('.marquee').waitFor();
  const account = '**/tai-khoan/thong-tin';
  const refund = '**/hoan-tien/cua-toi?*';
  let fail = true;
  await p.route(account, r => fail ? r.abort() : r.continue());
  await p.route(refund, r => fail ? r.abort() : r.continue());
  if (width < 900) await p.getByLabel('Mở menu').click();
  await p.getByRole('link', { name: 'Vé của tôi', exact: true }).first().click();
  await p.getByText(/Chưa tải được trạng thái hoàn tiền/).waitFor();
  const card = p.locator('.wallet-entry').first();
  await card.waitFor();
  assert.equal(await p.getByRole('button', { name: /Hủy vé/ }).count(), 0);
  await audit('independent ticket');
  const download = p.waitForEvent('download');
  await card.getByRole('button', { name: 'Thêm vào lịch' }).click();
  const calendar = readFileSync(await (await download).path(), 'utf8');
  assert.match(calendar, /BEGIN:VEVENT[\s\S]*DTSTART:\d{8}T\d{6}Z/);
  assert(!calendar.includes('QR_'));
  await card.getByRole('button', { name: 'Xem chi tiết' }).click();
  await p.locator('.ticket-code').waitFor();
  const qr = await p.locator('.ticket-code code').innerText();
  assert(qr.length > 10 && !calendar.includes(qr));
  await audit('admission');
  const save = p.waitForEvent('download');
  await click('Lưu ảnh vé');
  const ticket = await save;
  assert(!ticket.suggestedFilename().includes(qr.slice(3)));
  const image = readFileSync(await ticket.path());
  assert.equal(image.subarray(1, 4).toString('ascii'), 'PNG');
  if (process.env.SCAN_TICKET === '1') {
    const jsQR = require('jsqr');
    const { PNG } = require('pngjs');
    const png = PNG.sync.read(image);
    const decoded = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
    // Don't expose a working admission code in the logs or captured images.
    assert(decoded?.data === qr, 'Saved ticket must scan to the server-issued QR');
    console.log('PASS offline ticket PNG scans to the original admission code', width);
  }
  await ticket.delete();
  await p.keyboard.press('Escape');
  fail = false;
  await click('Thử lại');
  await p.getByText(/Chưa tải được trạng thái hoàn tiền/).waitFor({ state: 'hidden' });
  await p.getByRole('button', { name: /^Tài khoản/ }).click();
  await click('Thử lại');
  await p.getByLabel('Họ và tên').waitFor();
  const password = p.getByLabel('Mật khẩu hiện tại', { exact: true });
  assert.equal(await password.getAttribute('type'), 'password');
  await click('Hiện mật khẩu hiện tại');
  assert.equal(await password.getAttribute('type'), 'text');
  await click('Ẩn mật khẩu hiện tại');
  await audit('account');
  await p.getByRole('button', { name: /^Hoàn tiền/ }).click();
  await p.locator('section[aria-busy=false] .wallet-entry, section[aria-busy=false] .client-empty-state').first().waitFor();
  await audit('refunds');
  await p.getByRole('button', { name: /^Sắp xem/ }).click();
  await card.waitFor();
  await audit('wallet');
  assert.deepEqual(issues, []);
  console.log('PASS wallet with unavailable refund/profile, QR, calendar privacy, retries and labeled forms', width);
  await context.close();
}

(async () => {
  const browser = await chromium.launch();
  try { for (const width of [360, 1280]) await exercise(browser, width); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
