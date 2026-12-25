/* Local seeded demo only. Creates a second test customer if needed. Two isolated
   browser contexts compete for a suggested pair and release it before leaving. */
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const origin = new URL(process.env.NEX_TEST_URL || 'http://localhost:5188');
assert(['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname));
const root = origin.origin;
const viewer = { TenDangNhap: 'nex_demo_viewer', MatKhau: 'NexLocalTest789' };

async function exercise(browser) {
  const pages = [];
  const errors = [];
  const use3D = process.env.TEST_3D === '1';
  const httpOnly = process.env.TEST_HTTP_ONLY === '1';
  let notifications = 0;
  let held = false;
  const click = (p, name) => p.getByRole('button', { name, exact: true }).click();
  const prepare = async (visitor, in3D) => {
    const p = await browser.newPage({ viewport: { width: 1280, height: 960 }, reducedMotion: in3D ? 'no-preference' : 'reduce' });
    pages.push(p);
    p.setDefaultTimeout(18000);
    p.on('pageerror', err => errors.push(err.message));
    p.on('request', req => { if (req.url().includes('/thanh-toan')) errors.push('unexpected checkout request'); });
    if (visitor) {
      if (httpOnly) {
        await p.routeWebSocket(/\/socket\.io\//, ws => ws.close());
        await p.route(/\/socket\.io\//, route => route.abort());
      } else {
        p.on('websocket', socket => {
          if (!socket.url().includes('/socket.io/')) return;
          socket.on('framereceived', ({ payload }) => {
            if (String(payload).includes('"seat:updated"')) notifications++;
          });
        });
      }
      const reg = await p.request.post(root + '/api/v1/auth/register', { data: {
        ...viewer, HoTen: 'Khán giả thử nghiệm', Email: 'nex-viewer@example.test', SoDienThoai: '0000000482',
      } });
      assert([201, 200, 409].includes(reg.status()));
    }
    await require('./localAssistant.cjs')(p);
    await p.goto(root);
    await p.getByLabel('Nhập yêu cầu cho Nex AI').fill('2 vé phim Inception ghế giữa');
    await click(p, 'Gửi yêu cầu cho Nex AI');
    await p.locator('.ticket-review').click();
    await p.getByPlaceholder('Nhập tên đăng nhập').fill(visitor ? viewer.TenDangNhap : 'khachhang01');
    await p.getByPlaceholder('Nhập mật khẩu của bạn').fill(visitor ? viewer.MatKhau : '123456');
    await click(p, 'Đăng nhập');
    await p.locator('.studio-picked button').first().waitFor();
    if (in3D) {
      await p.locator('.studio-map canvas').first().waitFor();
      await p.evaluate(() => { window.room = document.querySelector('.studio-map canvas'); });
    }
    return p;
  };
  const a = await prepare(false, false);
  const b = await prepare(true, use3D);
  const picked = page => page.locator('.studio-picked button');
  const labels = await picked(a).allTextContents();
  assert.equal(labels.length, 2);
  assert.deepEqual(await picked(b).allTextContents(), labels);
  const refresh = p => p.waitForResponse(r => (httpOnly ? r.url().includes('/ghe?after=')
    : /\/ghe(?:\?|$)/.test(r.url())) && r.status() === 200);
  const release = async () => {
    const paid = a.waitForResponse(r => r.url().endsWith('/dat-ve/huy-giu-ghe'));
    await click(a, 'Quay lại chọn ghế');
    assert.equal((await paid).status(), 200);
    held = false;
    await a.locator('.seat-grid').waitFor();
  };
  try {
    const hold = a.waitForResponse(r => r.url().endsWith('/dat-ve/giu-ghe'));
    const notified = refresh(b);
    await click(a, 'Giữ ghế và tiếp tục');
    assert.equal((await hold).status(), 200);
    held = true;
    const time = Date.now();
    await notified;
    await b.getByText(/Chỗ hoặc giá vừa thay đổi/).waitFor();
    assert.equal(await picked(b).count(), 0);
    assert(await b.getByRole('button', { name: 'Giữ ghế và tiếp tục' }).isDisabled());
    if (use3D) assert(await b.evaluate(() => window.room === document.querySelector('.studio-map canvas')));
    else assert.equal(await b.locator('.seat-grid button[aria-label*="Đang giữ"]').count() >= 2, true);
    console.log('PASS competing hold invalidated the other selection in', Date.now() - time, 'ms on', use3D ? '3D without recreating WebGL' : '2D');
    const released = refresh(b);
    await release();
    await released;
    if (use3D) {
      assert(await b.evaluate(() => window.room === document.querySelector('.studio-map canvas')));
      await click(b, '2D');
    }
    const first = b.locator('.seat-grid button').filter({ hasText: labels[0] }).first();
    await first.click();
    assert.equal(await picked(b).count(), 1);
    assert.deepEqual(errors, []);
    if (!httpOnly) assert(notifications >= 2, 'Both hold and release must arrive on the socket');
    console.log('PASS released seat became selectable without a reload', httpOnly ? 'HTTP fallback' : 'Socket.IO');
  } finally {
    if (held) await release();
    for (const p of pages) await p.close();
  }
}

(async () => {
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
  try { await exercise(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
