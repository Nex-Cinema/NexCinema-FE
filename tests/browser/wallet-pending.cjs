/* Account and payment responses are isolated fixtures. No real order or refund is created. */
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const audit = require('./accessibility.cjs');
const root = new URL(process.env.NEX_TEST_URL || 'http://localhost:5188');
assert(['localhost', '127.0.0.1', '[::1]'].includes(root.hostname));

async function exercise(browser, width) {
  const context = await browser.newContext({
    viewport: { width, height: 844 }, reducedMotion: 'reduce', serviceWorkers: 'block',
  });
  const page = await context.newPage();
  page.setDefaultTimeout(9000);
  const failures = [];
  const writes = [];
  page.on('pageerror', error => failures.push(error.message));
  const show = {
    NgayChieu: new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10),
    GioChieu: '1970-01-01T18:00:00Z', TenPhong: 'Phòng 01', TenPhim: 'Phim kiểm thử',
  };
  const make = (MaPhieuDat, TrangThai) => ({
    MaPhieuDat, TrangThai, Phim: { ...show, TenPhim: 'Phim ' + MaPhieuDat },
    DanhSachGhe: ['AA1'], SoLuongKhach: 1, TongTien: 90000,
    NgayTao: new Date().toISOString(), HetHanLuc: new Date(Date.now() + 180000).toISOString(),
  });
  const orders = [
    make('pending', 'CHO_THANH_TOAN'), make('rejected', 'DA_THANH_TOAN'),
    make('locked', 'CHO_HOAN_TIEN'), make('closed', 'CHO_THANH_TOAN'),
    make('closing', 'CHO_THANH_TOAN'),
  ];
  orders[3].Phim.KhaDung = false;
  orders[4].HetHanLuc = new Date(Date.now() + 35000).toISOString();
  const refunds = [{
    PhieuDatVe: { MaPhieuDat: 'rejected' }, MaHoanTien: 'refund-rejected', TrangThai: 'TU_CHOI',
    LyDo: 'Đổi lịch', LyDoTuChoi: 'Sai số tài khoản', SoTienHoan: 90000,
  }];
  await page.addInitScript(() => {
    localStorage.setItem('accessToken', 'loopback-only');
    localStorage.setItem('userRole', 'CUSTOMER');
  });
  await page.route('**/api/v1/**', async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname.slice('/api/v1'.length);
    const ok = data => route.fulfill({ json: { success: true, data, ...(Array.isArray(data)
      && !path.startsWith('/payment') && { pagination: { totalPages: 1 } }) } });
    if (request.method() === 'POST') writes.push([path, request.postDataJSON()]);
    if (path === '/lich-su-giao-dich') return ok(orders);
    if (path === '/hoan-tien/cua-toi') return ok(refunds);
    if (path === '/tai-khoan/thong-tin') return ok({ HoTen: 'Khách xem phim' });
    if (path.startsWith('/lich-su-giao-dich/')) {
      const order = orders.find(o => path.endsWith('/' + o.MaPhieuDat));
      const { Phim, ...rest } = order;
      return ok({ ...rest, QRPayload: 'TICKET-FIXTURE', ChiTietDatVes: [{
        MaChiTietDat: '1', Ghe: { TenGhe: 'AA1' }, GiaVe: 90000, SuatChieu: { ...Phim, Phim },
      }] });
    }
    if (path === '/payment/gateways') return ok([{ provider: 'PAYOS', available: true }, { provider: 'VNPAY', available: false }]);
    if (path === '/payment/payos/create') return ok({
      maPhieuDat: 'pending', maGiaoDich: 'transaction', amount: 90000, orderCode: 42, qrCode: 'TEST-ONLY',
    });
    if (path === '/payment/payos/transaction/status') return ok({
      maPhieuDat: 'pending', maGiaoDich: 'transaction', soTien: 90000,
      phuongThuc: 'PAYOS', trangThaiGiaoDich: 'CHO_XU_LY', trangThaiPhieuDatVe: 'CHO_THANH_TOAN',
    });
    if (path === '/dat-ve/pending/huy') {
      orders[0].TrangThai = 'DA_HUY';
      return ok({});
    }
    if (request.method() !== 'GET') failures.push(path);
    return route.abort();
  });
  const button = (parent, name) => parent.getByRole('button', { name, exact: true });
  const card = id => page.locator('.wallet-entry').filter({ hasText: 'Phim ' + id });
  const detail = page.getByRole('dialog', { name: 'Chi tiết đặt vé' });
  const open = id => button(card(id), 'Xem chi tiết').click();
  const escape = () => page.keyboard.press('Escape');
  await page.goto(root.origin + '/profile');
  await page.getByRole('button', { name: /^Sắp xem/ }).click();
  await card('closed').waitFor();
  assert.equal(await button(card('closed'), 'Tiếp tục thanh toán').count(), 0);
  assert.equal(await button(card('closed'), 'Hủy đơn chờ').count(), 1);
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await button(card('closing'), 'Tiếp tục thanh toán').waitFor();
  await audit(page, 'wallet-pending');
  await card('closing').getByText(/sắp kết thúc/).waitFor();
  assert.equal(await button(card('closing'), 'Tiếp tục thanh toán').count(), 0);
  assert.equal(await button(card('closing'), 'Hủy đơn chờ').count(), 1);
  await open('locked');
  await detail.getByText(/Mã QR tạm khóa/).waitFor();
  assert.equal(await detail.locator('.ticket-code').count(), 0);
  await escape();
  await open('rejected');
  await detail.getByText(/Sai số tài khoản/).waitFor();
  await detail.getByText(/Đổi lịch/).waitFor();
  await button(detail, 'Gửi lại yêu cầu hoàn tiền').click();
  const account = page.locator('[name=accountNumber]');
  await account.fill('AB 123');
  assert.match(await account.evaluate(field => { field.checkValidity(); return field.validationMessage; }), /không có khoảng trắng/);
  await account.fill('AB123');
  assert(await account.evaluate(field => field.checkValidity()));
  await audit(page, 'refund-correction');
  await escape();
  await detail.waitFor();
  await escape();
  await open('pending');
  await button(detail, 'Tiếp tục thanh toán').click();
  const qr = page.getByRole('dialog', { name: 'Thanh toán bằng mã QR' });
  await qr.getByRole('img', { name: 'Mã QR PayOS' }).waitFor();
  const timer = qr.getByRole('timer');
  const first = await timer.innerText();
  assert.match(first, /^0[23]:/);
  await timer.filter({ hasText: first }).waitFor({ state: 'detached', timeout: 2300 });
  assert((await timer.innerText()) < first, 'The resumed QR must tick independently of the three-second status poll');
  await escape();
  await button(card('pending'), 'Hủy đơn chờ').click();
  const confirm = page.getByRole('dialog', { name: 'Hủy đơn chờ thanh toán' });
  await button(confirm, 'Giữ lại').click();
  await button(card('pending'), 'Hủy đơn chờ').click();
  await button(confirm, 'Hủy đơn chờ').click();
  await card('pending').waitFor({ state: 'hidden' });
  await card('closed').waitFor();
  assert.equal(await page.evaluate(() => document.body.style.overflow), '');
  assert.deepEqual(writes, [
    ['/payment/payos/create', { MaPhieuDat: 'pending' }], ['/dat-ve/pending/huy', {}],
  ]);
  assert.deepEqual(failures, []);
  await context.close();
  console.log('PASS pending resume and cancel, unavailable show, locked QR, bank validation and rejected reason', width);
}

(async () => {
  const browser = await chromium.launch();
  try {
    for (const width of [375, 1280]) await exercise(browser, width);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
