/* Use live local suggestions and a mock login. Every hold and every payment
   request is intercepted, including the simulated gateway. No order is issued. */
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const accessibility = require('./accessibility.cjs');
const root = new URL(process.env.NEX_TEST_URL || 'http://localhost:5188');
assert(['localhost', '127.0.0.1', '[::1]'].includes(root.hostname));

async function check(browser, width, outcome) {
  const context = await browser.newContext({
    viewport: { width, height: width < 370 ? 700 : 844 },
    reducedMotion: 'reduce', timezoneId: 'America/New_York', serviceWorkers: 'block',
  });
  const p = await context.newPage();
  p.setDefaultTimeout(14000);
  const errors = [];
  const requests = [];
  const checkoutKeys = [];
  const retryAfterFailure = outcome === 'paid' && width === 390;
  let amount;
  let hold;
  const releases = [];
  let methods = 0;
  let checks = 0;
  let finish = false;
  p.on('pageerror', e => errors.push(e.message));
  const expires = seconds => new Date(Date.now() + seconds * 1000).toISOString();
  const booking = '123e4567-e89b-12d3-a456-426614174000';
  const sampleDay = new Date(Date.now() + 3 * 86400_000).toISOString().slice(0, 10);
  const show = {
    MaSuatChieu: 'screening-1', NgayChieu: sampleDay, GioChieu: '20:30:00',
    PhongChieu: { TenPhong: 'Phòng chiếu 01' }, Phim: { TenPhim: 'Inception', ThoiLuong: 148 },
  };
  const transaction = 'demo-payment-001';
  const btn = name => p.getByRole('button', { name, exact: true });
  const inspect = async name => {
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    if (process.env.CAPTURES) await p.screenshot({ path: `${process.env.CAPTURES}/${name}-${width}.png` });
    await accessibility(p, name);
  };
  await context.route('**/*', async route => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.replace(/^\/api\/v1/, '');
    if (url.origin !== root.origin && url.protocol.startsWith('http')) {
      errors.push(url.hostname);
      return route.abort();
    }
    const success = data => route.fulfill({ json: { success: true, data } });
    if (path === '/dat-ve/giu-ghe') {
      hold = req.postDataJSON();
      amount = hold.TongTienDuKien;
      if (outcome === 'missing') return success({});
      if (outcome === 'invalid') return success({ ThoiGianHetHan: 'invalid' });
      if (outcome === 'short') return success({ DanhSachGhe: [{ ThoiGianGiuGhe: expires(25) }] });
      return success({ ThoiGianHetHan: expires(250) });
    }
    if (path === '/dat-ve/huy-giu-ghe') {
      releases.push(req.postDataJSON());
      return success({});
    }
    if (path === '/payment/gateways') {
      methods++;
      if (methods === 1) return route.fulfill({ status: 503, json: { success: false } });
      if (methods === 2) return success([]);
      return success([{ provider: 'PAYOS', available: true }, { provider: 'VNPAY', available: false }]);
    }
    if (path === '/dat-ve/thanh-toan') {
      checkoutKeys.push(req.headers()['idempotency-key']);
      if (!checkoutKeys.at(-1)) errors.push('Missing checkout key');
      if (retryAfterFailure && checkoutKeys.length === 1) {
        return route.fulfill({ status: 503, json: { success: false, message: 'Hãy thử lại giao dịch.' } });
      }
      requests.push('checkout');
      if (req.postDataJSON().TongTienDuKien !== amount) errors.push('Amount mismatch');
      return success({ MaPhieuDat: booking, TongTien: amount, HetHanLuc: expires(500) });
    }
    if (path === '/payment/payos/create') {
      requests.push('code');
      return success({ maPhieuDat: booking, maGiaoDich: transaction, amount,
        orderCode: 123456, qrCode: 'TEST-ONLY', checkoutUrl: 'https://example.invalid/mock',
        expiresAt: Math.floor(Date.now() / 1000) + 300 });
    }
    if (path === `/payment/payos/${transaction}/status`) {
      checks++;
      const paid = finish && outcome === 'paid';
      if (outcome === 'failed' && checkoutKeys.length === 1) {
        return success({ maPhieuDat: booking, maGiaoDich: transaction, soTien: amount, phuongThuc: 'PAYOS',
          trangThaiGiaoDich: 'THAT_BAI', trangThaiPhieuDatVe: 'CHO_THANH_TOAN' });
      }
      return success({ maPhieuDat: booking, maGiaoDich: transaction, soTien: amount, phuongThuc: 'PAYOS',
        trangThaiGiaoDich: finish ? 'THANH_CONG' : 'CHO_XU_LY',
        trangThaiPhieuDatVe: !finish ? 'CHO_THANH_TOAN' : paid ? 'DA_THANH_TOAN' : 'CHO_HOAN_TIEN' });
    }
    if (path === `/lich-su-giao-dich/${booking}`) {
      requests.push('receipt');
      return success({
        MaPhieuDat: booking, TrangThai: 'DA_THANH_TOAN', TongTien: amount, GiaLap: true,
        QRPayload: 'QR_' + booking,
        ChiTietDatVes: ['C3', 'C4'].map(TenGhe => ({
          SuatChieu: show, MaChiTietDat: 'sample-' + TenGhe, Ghe: { TenGhe, SucChua: 1 }, GiaVe: amount / 2,
        })),
      });
    }
    if (/^\/(dat-ve|payment)\//.test(path)) {
      errors.push(path);
      return route.abort();
    }
    return route.continue();
  });

  await require('./localAssistant.cjs')(p);
  await p.goto(root.origin);
  await p.getByLabel('Nhập yêu cầu cho Nex AI').fill('Hai vé Inception 2D');
  await p.getByLabel('Gửi yêu cầu cho Nex AI').click();
  await p.locator('.ticket-review').click();
  await require('./mockCustomer.cjs')(p);
  await btn('Đăng nhập').click();
  await btn('Giữ ghế và tiếp tục').click();
  const restart = btn('Thử lại');
  await restart.waitFor();
  assert.equal(await btn('Xác nhận vé thử').count(), 0);
  await p.getByText('Đăng nhập thành công!').waitFor({ state: 'hidden' });
  if (['missing', 'invalid'].includes(outcome)) {
    assert.match(await p.getByRole('timer').innerText(), /^(10:00|09:\d\d)$/);
    // Jump ahead like a sleeping tab. Repeated lifecycle events must release once.
    await p.evaluate(() => {
      const future = Date.now() + 601000;
      Date.now = () => future;
      document.dispatchEvent(new Event('visibilitychange'));
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await p.locator('.seat-grid').waitFor();
    assert.deepEqual(releases, [{ MaSuatChieu: hold.MaSuatChieu, DanhSachMaGheSuatChieu: hold.DanhSachMaGheSuatChieu }]);
    assert.equal(checkoutKeys.length, 0);
    assert.deepEqual(errors, []);
    await context.close();
    console.log('PASS default hold deadline, one automatic release,', outcome, width);
    return;
  }
  await inspect('gateway-offline');
  for (const pass of [1, 2]) {
    const response = p.waitForResponse(r => r.url().endsWith('/payment/gateways'));
    await restart.click();
    await response;
    if (pass === 1) await restart.waitFor();
    assert.equal(await btn('Xác nhận vé thử').count(), 0);
  }
  const pay = p.getByRole('button', { name: /^Thanh toán / });
  await pay.waitFor();
  await inspect('checkout');
  if (outcome === 'short') {
    await p.getByText(/Thời gian giữ ghế sắp hết/).waitFor();
    assert(await pay.isDisabled());
    assert.equal(checkoutKeys.length, 0);
    assert.deepEqual(errors, []);
    await context.close();
    console.log('PASS server seat expiry under 30 seconds blocks a new payment', width);
    return;
  }
  if (retryAfterFailure) {
    await pay.evaluate(el => { el.click(); el.click(); });
    await p.getByText('Hãy thử lại giao dịch.').waitFor();
    assert.equal(checkoutKeys.length, 1);
  }
  await pay.click();
  const dialog = p.getByRole('dialog', { name: 'Thanh toán bằng mã QR' });
  if (outcome === 'failed') {
    await dialog.getByRole('heading', { name: 'Giao dịch chưa hoàn tất' }).waitFor();
    assert.equal(await dialog.getByRole('img').count(), 0);
    await btn('Quay lại đơn hàng').click();
    assert(await pay.isEnabled());
    await pay.click();
    await dialog.getByRole('img', { name: 'Mã QR PayOS' }).waitFor();
    assert.deepEqual(requests, ['checkout', 'code', 'checkout', 'code']);
    assert.equal(new Set(checkoutKeys).size, 2, 'A terminal failure needs a fresh checkout attempt');
    assert.deepEqual(errors, []);
    await context.close();
    console.log('PASS fresh PayOS checkout on the first retry after failure', width);
    return;
  }
  await dialog.getByRole('img', { name: 'Mã QR PayOS' }).waitFor();
  assert.match(await dialog.getByRole('timer').innerText(), /^(04:5\d|05:00)$/);
  assert((await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)), 'QR should fit at all widths');
  await inspect('qr-dialog');
  await p.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  const resume = btn('Mở lại mã QR');
  await resume.waitFor();
  assert.match(await p.getByRole('timer').innerText(), /^08:/, 'Use the server deadline');
  await resume.click();
  await dialog.waitFor();
  assert.deepEqual(requests, ['checkout', 'code']);
  assert.equal(checkoutKeys.length, retryAfterFailure ? 2 : 1);
  assert.equal(new Set(checkoutKeys).size, 1, 'Retries must use the same checkout key');
  assert(checks < 4, 'Timer renders must not trigger duplicate payment status requests');
  finish = true;
  if (outcome === 'paid') {
    await p.getByRole('heading', { name: 'Đặt vé thành công' }).waitFor();
    assert.deepEqual(requests, ['checkout', 'code', 'receipt']);
    await btn('Lưu ảnh vé').waitFor();
    await inspect('sample-receipt');
    await btn('Thêm vào lịch').waitFor();
    const save = p.waitForEvent('download');
    await btn('Lưu ảnh vé').click();
    const file = await save;
    if (process.env.CAPTURES) await file.saveAs(`${process.env.CAPTURES}/sample-pass-${width}.png`);
    await file.delete();
  } else {
    await dialog.getByRole('heading', { name: 'Đã nhận tiền, vé chưa được cấp' }).waitFor();
    assert.deepEqual(requests, ['checkout', 'code']);
    assert.equal(await dialog.getByRole('img').count(), 0);
    await inspect('late-payment');
    await btn('Xem thông tin đơn hàng').click();
    await p.getByRole('link', { name: 'Xem yêu cầu hoàn tiền' }).waitFor();
    assert.equal(await pay.count(), 0);
    assert.equal(await resume.count(), 0);
    assert.deepEqual(requests, ['checkout', 'code']);
  }
  assert.deepEqual(errors, []);
  await context.close();
  console.log('PASS gateway recovery, QR expiry, resume without duplicate checkout, mock', outcome, width);
}

(async () => {
  const browser = await chromium.launch();
  try {
    await check(browser, 375, 'missing');
    await check(browser, 1280, 'invalid');
    await check(browser, 390, 'failed');
    await check(browser, 390, 'paid');
    await check(browser, 1280, 'late');
    await check(browser, 320, 'paid');
    await check(browser, 375, 'short');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
