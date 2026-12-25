import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

let server;
let ShowtimeModal;
let CheckInSuccessBanner;
let statsService;
let axiosClient;

const baseProps = {
  isOpen: true,
  onClose() {},
  conflict: null,
  submitting: false,
  movies: [{ MaPhim: 'm1', TenPhim: 'Dune', ThoiLuong: 120 }],
  rooms: [
    { MaPhongChieu: 'r1', TenPhong: 'Phòng 01' },
    { MaPhongChieu: 'r2', TenPhong: 'Phòng 02' },
  ],
  dayTypes: [{ MaLoaiNgay: 'd1', TenLoaiNgay: 'Ngày thường' }],
  onFormChange() {},
  onSubmit() {},
  formData: {
    MaPhim: 'm1',
    MaPhongChieu: 'r1',
    MaLoaiNgay: 'd1',
    NgayChieu: '2026-12-26',
    GioChieu: '19:00',
    GioKetThuc: '21:00',
    GiaVeCoBan: 85000,
    KhaDung: 1,
  },
};

before(async () => {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
    clear: () => store.clear(),
  };
  server = await createServer({
    server: { middlewareMode: true, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true },
    appType: 'custom',
  });
  ShowtimeModal = (await server.ssrLoadModule('/src/components/Admin/Showtimes/ShowtimeModal.jsx')).default;
  statsService = (await server.ssrLoadModule('/src/services/admin/statsService.js')).default;
  axiosClient = (await server.ssrLoadModule('/src/api/axiosClient.js')).default;
  const checkInMod = await server.ssrLoadModule('/src/pages/Admin/CheckIn.jsx');
  CheckInSuccessBanner = checkInMod.CheckInSuccessBanner;
});

after(async () => {
  await server?.close();
});

test('ShowtimeModal locks all fields when active tickets or holds exist (NC-02)', () => {
  const html = renderToStaticMarkup(createElement(ShowtimeModal, {
    ...baseProps,
    editingShowtime: {
      MaSuatChieu: 'sc-1',
      SoVeHieuLuc: 2,
      SoGheDangGiu: 0,
      CoLichSuDatVe: true,
    },
  }));

  assert.match(html, /<fieldset[^>]*disabled=""/);
  assert.match(html, /type="submit"[^>]*disabled=""/);
  assert.match(html, /đang có vé hợp lệ hoặc ghế đang được giữ/i);
});

test('ShowtimeModal locks only room selector when only cancelled/expired history exists (NC-02, NC-07)', () => {
  const html = renderToStaticMarkup(createElement(ShowtimeModal, {
    ...baseProps,
    editingShowtime: {
      MaSuatChieu: 'sc-2',
      SoVeHieuLuc: 0,
      SoGheDangGiu: 0,
      CoLichSuDatVe: true,
    },
  }));

  assert.doesNotMatch(html, /<fieldset[^>]*disabled=""/);
  assert.match(html, /lịch sử đặt vé/i);
  assert.match(html, /<select[^>]*disabled=""[^>]*>[\s\S]*?Phòng 01/);
});

test('statsService buckets daily revenue using Vietnam timezone (+07:00) (NC-04)', async () => {
  const prevAdapter = axiosClient.defaults.adapter;
  axiosClient.defaults.adapter = async (config) => {
    if (config.url === '/admin/thong-ke/doanh-thu') {
      return {
        config,
        status: 200,
        headers: {},
        data: {
          success: true,
          data: {
            TongDoanhThu: 170000,
            TongTienDaThu: 340000,
            TongTienDaHoan: 0,
            TongTienChoHoan: 170000,
            DoanhThuTheoPhim: [{ MaPhim: 'm1', TenPhim: 'Dune', DoanhThu: 170000, SoVeBanRa: 2 }],
            DoanhThuTheoPhuongThuc: [{ PhuongThuc: 'VNPAY', DoanhThu: 170000 }],
          },
        },
      };
    }
    if (config.url === '/admin/thong-ke/ti-le-ghe') {
      return {
        config,
        status: 200,
        headers: {},
        data: { success: true, data: [] },
      };
    }
    if (config.url === '/admin/giao-dich/phieu-dat') {
      return {
        config,
        status: 200,
        headers: {},
        data: {
          success: true,
          data: [
            {
              MaPhieuDat: 'b-1',
              TrangThai: 'DA_THANH_TOAN',
              TongTien: 170000,
              NgayTao: '2026-12-24T17:05:00.000Z', // 00:05 VN on 2026-12-25
            },
          ],
          pagination: { page: 1, limit: 100, total: 1, totalPages: 1 },
        },
      };
    }
    throw new Error(`Unexpected URL: ${config.url}`);
  };

  try {
    const result = await statsService.getRevenueStats({
      startDate: '2026-12-25',
      endDate: '2026-12-25',
    });
    assert.deepEqual(result.dailyRevenueData, [{ day: '25/12', revenue: 170000 }]);
    assert.equal(result.collectedRevenue, 340000);
    assert.equal(result.pendingRefundAmount, 170000);
    assert.equal(result.refundedAmount, 0);
  } finally {
    axiosClient.defaults.adapter = prevAdapter;
  }
});

test('CheckInSuccessBanner displays movie, room, showtime, seats, and guest count (NC-09)', () => {
  assert.equal(typeof CheckInSuccessBanner, 'function');
  const html = renderToStaticMarkup(createElement(CheckInSuccessBanner, {
    result: {
      MaPhieuDat: 'booking-123',
      DaCheckIn: true,
      ThoiGianCheckIn: '2026-12-25T11:35:00.000Z',
      SoLuongGhe: 2,
      SoNguoi: 3,
      DanhSachGhe: ['A1', 'E1–E2'],
      Phim: { TenPhim: 'Inception' },
      PhongChieu: { TenPhong: 'Phòng 01' },
      SuatChieu: {
        NgayChieu: '2026-12-25T00:00:00.000Z',
        GioChieu: '1970-01-01T19:00:00.000Z',
      },
    },
    onReset() {},
  }));

  assert.match(html, /Inception/);
  assert.match(html, /Phòng 01/);
  assert.match(html, /19:00/);
  assert.match(html, /25\/12\/2026/);
  assert.match(html, /A1, E1–E2/);
  assert.match(html, /3 người/);
});

test('showtimeService does not double-count pending checkouts in DaDat and dashboardService maps breakdown (NC-02, NC-04)', async () => {
  const showtimeService = (await server.ssrLoadModule('/src/services/admin/showtimeService.js')).default;
  const dashboardService = await server.ssrLoadModule('/src/services/admin/dashboardService.js');
  const prevAdapter = axiosClient.defaults.adapter;

  axiosClient.defaults.adapter = async (config) => {
    if (config.url === '/admin/suat-chieu') {
      return {
        config,
        status: 200,
        headers: {},
        data: {
          success: true,
          data: [
            {
              MaSuatChieu: 'sc-pending',
              MaPhim: 'm1',
              MaPhong: 'r1',
              MaLoaiNgay: 'd1',
              NgayChieu: '2026-12-26T00:00:00.000Z',
              GioChieu: '1970-01-01T19:00:00.000Z',
              GiaVeGoc: 85000,
              KhaDung: true,
              SoVeHieuLuc: 1,
              SoGheDangGiu: 1,
              CoLichSuDatVe: true,
            },
          ],
        },
      };
    }
    if (config.url === '/admin/suat-chieu/sc-pending/ghe') {
      return {
        config,
        status: 200,
        headers: {},
        data: {
          success: true,
          data: [
            { MaGheSuatChieu: 'g1', TrangThai: 'DANG_GIU' },
            { MaGheSuatChieu: 'g2', TrangThai: 'TRONG' },
          ],
        },
      };
    }
    throw new Error(`Unexpected URL: ${config.url}`);
  };

  try {
    const list = await showtimeService.getShowtimes();
    assert.equal(list[0].DaDat, 1);
    assert.equal(list[0].SoVeHieuLuc, 1);
    assert.equal(list[0].SoGheDangGiu, 1);

    const mapped = dashboardService.mapDashboard(
      { TongDoanhThu: 100000, TongTienDaThu: 250000, TongTienDaHoan: 100000, TongTienChoHoan: 50000 },
      [],
      { pagination: { total: 1 } },
    );
    assert.equal(mapped.collectedRevenue, 250000);
    assert.equal(mapped.refundedAmount, 100000);
    assert.equal(mapped.pendingRefundAmount, 50000);
  } finally {
    axiosClient.defaults.adapter = prevAdapter;
  }
});
