import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { hasReceipt, receiptError } from '../src/utils/receipt.js';
import { mapBookingsToTransactions } from '../src/utils/adminTransactionHelper.js';

const payment = { MaGiaoDich: 'payment', TrangThai: 'THANH_CONG', PhuongThuc: 'VNPAY' };
const paid = {
  MaPhieuDat: '26ed08ec-dc8a-4c39-b8d6-74ec27cc7c52',
  TrangThai: 'DA_THANH_TOAN',
  TrangThaiGuiBienNhan: 'DA_GUI',
  GiaoDichs: [payment],
  Phim: { MaSuatChieu: 'show-id', TenPhim: 'Phim thử', NgayChieu: '2099-12-15', GioChieu: '21:30', ThoiLuong: 100 },
  LoiMoiLich: { UID: '33ed08ec-dc8a-4c39-b8d6-74ec27cc7c54@example.test', TrangThai: 'DA_GUI' },
};
let server, client, api, files, calendar, paper;
const render = (C, props) => renderToStaticMarkup(createElement(C, props));

before(async () => {
  server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' });
  client = (await server.ssrLoadModule('/src/api/axiosClient.js')).default;
  api = await server.ssrLoadModule('/src/api/receiptApi.js');
  files = (await server.ssrLoadModule('/src/components/Client/TicketFiles.jsx')).default;
  calendar = (await server.ssrLoadModule('/src/components/Client/TicketCalendar.jsx')).CalendarInvitationHint;
  paper = (await server.ssrLoadModule('/src/components/Admin/CounterReceipt.jsx')).ReceiptPaper;
});
after(async () => { await server?.close(); });

test('PDF action remains available for checked-in purchases and hidden for simulations or unapplied payments', () => {
  for (const PhuongThuc of ['VNPAY', 'PAYOS']) {
    const booking = { ...paid, DaCheckIn: true, GiaoDichs: [{ ...payment, PhuongThuc }] };
    const html = render(files, { booking });
    assert.match(html, /Tải biên nhận/);
    assert.doesNotMatch(html, /Lưu ảnh vé|Tải lịch/);
  }
  for (const state of [{ GiaLap: true }, { demo: true }, { TrangThai: 'DA_HUY' },
    { TrangThai: 'CHO_HOAN_TIEN' }, { TrangThai: 'CHO_THANH_TOAN' }, { GiaoDichs: [] },
    { GiaoDichs: [{ ...payment, TrangThai: 'THAT_BAI' }] }, { GiaoDichs: [{ ...payment, PhuongThuc: 'TIEN_MAT' }] }]) {
    assert.equal(hasReceipt({ ...paid, ...state }), false);
    assert.doesNotMatch(render(files, { booking: { ...paid, ...state } }), /Tải biên nhận/);
  }
});

test('ticket and calendar mails have independent feedback', () => {
  assert.match(render(calendar, { booking: paid }), /Vé QR và biên nhận PDF.*thư mời riêng/);
  assert.match(render(calendar, { booking: { ...paid, LoiMoiLich: null } }), /biên nhận PDF/);
  assert.match(render(calendar, { booking: { ...paid, TrangThaiGuiBienNhan: 'KHONG_GUI' } }), /Chưa gửi được email vé/);
  assert.equal(render(calendar, { booking: { ...paid, GiaLap: true } }), '');
});

test('authenticated requests retain binary data, reject non-PDF bodies and scope printing to the counter', async () => {
  const original = client.defaults.adapter;
  const storage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true, value: { getItem: key => key === 'accessToken' ? 'receipt-fixture' : null },
  });
  try {
    const requests = [];
    const pdf = new Blob(['%PDF-1.7'], { type: 'application/pdf' });
    let data = pdf;
    client.defaults.adapter = async config => {
      requests.push(config);
      return { data, status: 200, headers: {}, config };
    };
    assert.equal(await api.getReceiptPDF(paid.MaPhieuDat), pdf);
    assert.equal(requests[0].url, `/lich-su-giao-dich/${paid.MaPhieuDat}/bien-nhan`);
    assert.equal(requests[0].responseType, 'blob');
    assert.equal(requests[0].headers.Authorization, 'Bearer receipt-fixture');
    data = new Blob(['<html>'], { type: 'application/pdf' });
    await assert.rejects(api.getReceiptPDF(paid.MaPhieuDat, { counter: true }), /không hợp lệ/);
    assert.match(requests[1].url, /^\/admin\/ban-ve-tai-quay\//);
    data = { success: true, data: { amount: 170000 } };
    assert.deepEqual(await api.getReceiptForPrint(paid.MaPhieuDat), data.data);
    assert.equal(requests[2].params.format, 'print');
    assert.match(receiptError({ status: 404 }), /trạng thái vé/);
  } finally {
    client.defaults.adapter = original;
    if (storage) Object.defineProperty(globalThis, 'localStorage', storage);
    else delete globalThis.localStorage;
  }
});

test('cash register print view retains the exact group QR, Vietnamese local time and paid seat count', () => {
  const receipt = {
    paymentId: '18b81681-95e3-4084-a402-a81878d58566', qr: 'QR_' + paid.MaPhieuDat,
    start: '2027-01-15T12:30:00Z', paidAt: '2027-01-15T12:00:00Z',
    title: 'Phim thử', room: 'Phòng 03', method: 'Tiền mặt', amount: 170000,
    seats: [{ label: 'E3–E4', guests: 2, amount: 170000 }],
  };
  const html = render(paper, { receipt });
  assert.match(html, /19:30 · 15\/01\/2027/);
  assert.match(html, /E3–E4/);
  assert.match(html, /2 người/);
  assert.match(html, /170\.000/);
  assert.match(html, /Mã QR vào rạp/);
  assert.doesNotMatch(render(paper, { receipt: { ...receipt, qr: null, admission: 'used' } }), /<svg/);
  const [tx] = mapBookingsToTransactions([{ ...paid, KenhDat: 'TAI_QUAY' }]);
  assert.equal(tx.KenhDat, 'TAI_QUAY');
  assert.equal(tx.MaPhieuDatVe, paid.MaPhieuDat);
});
