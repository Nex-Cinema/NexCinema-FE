import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('Admin exposes the counter-sale flow for cash and PayOS', () => {
  const app = read('src/App.jsx');
  const sidebar = read('src/components/Admin/Layout/AdminSidebar.jsx');
  const page = read('src/pages/Admin/CounterSales.jsx');
  const service = read('src/services/admin/counterSaleService.js');

  assert.match(app, /\/admin\/counter-sales/);
  assert.match(sidebar, /Bán vé tại quầy/);
  assert.match(page, /TIEN_MAT/);
  assert.match(page, /PAYOS/);
  assert.match(page, /QRCodeSVG/);
  assert.match(service, /\/admin\/ban-ve-tai-quay/);
});

test('CounterSales handles BAO_TRI locked seats, legend, PayOS recreate link, and late payment warning', () => {
  const page = read('src/pages/Admin/CounterSales.jsx');

  assert.match(page, /'locked'/);
  assert.match(page, /label:\s*'Bảo trì'/);
  assert.match(page, /isSeatSelectable/);
  assert.match(page, /RawTrangThai === 'TRONG'/);
  assert.match(page, /recreateCounterPayosLink/);
  assert.match(page, /Tạo lại mã QR PayOS/);
  assert.match(page, /trangThaiPhieuDatVe/);
  assert.match(page, /LATE_PAYMENT/);
  assert.match(page, /\/admin\/transactions/);
  assert.match(page, /seat\.MaGheSuatChieu \|\| seat\.MaGhe/);
});

test('CounterSales and Showtimes include concurrency and stale-state guards', () => {
  const counterSales = read('src/pages/Admin/CounterSales.jsx');
  const showtimes = read('src/pages/Admin/Showtimes.jsx');
  const modal = read('src/components/Admin/Showtimes/SeatMapViewerModal.jsx');

  assert.match(counterSales, /loadSeqRef/);
  assert.match(counterSales, /seatRequestSeqRef/);
  assert.match(counterSales, /isSubmittingRef/);
  assert.match(counterSales, /isRecreatingRef/);
  assert.match(counterSales, /resultRef/);
  assert.match(counterSales, /checking \|\| isRecreatingRef\.current/);
  assert.match(counterSales, /!active \|\| isRecreatingRef\.current/);
  assert.match(counterSales, /DA_HOAN_TIEN/);
  assert.match(counterSales, /status\.trangThaiPhieuDatVe === 'CHO_THANH_TOAN'/);
  assert.match(counterSales, /!nextPayment\?\.maGiaoDich/);
  assert.match(counterSales, /\+07:00/);
  assert.match(counterSales, /Đã bỏ chọn ghế không còn khả dụng/);
  assert.match(showtimes, /seatMapReqSeqRef/);
  assert.match(modal, /isTogglingRef/);
});

test('requested decorative gateway and seat-selection summaries are removed', () => {
  const gateways = read('src/pages/Admin/PaymentGateways.jsx');
  const seatMaps = read('src/pages/Admin/SeatMaps.jsx');

  assert.doesNotMatch(gateways, /Không lưu secret|Callback rõ ràng|Chặn lỗi sớm/);
  assert.doesNotMatch(gateways, /gateway\.transactions/);
  assert.doesNotMatch(seatMaps, /Vùng đang chọn/);
});
