import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

let server;
let showtimeService;
let client;
let SeatMapViewerModal;

const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');

before(async () => {
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: () => null },
  });
  server = await createServer({
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: 'custom',
  });
  showtimeService = (await server.ssrLoadModule('/src/services/admin/showtimeService.js')).default;
  client = (await server.ssrLoadModule('/src/api/axiosClient.js')).default;
  SeatMapViewerModal = (await server.ssrLoadModule('/src/components/Admin/Showtimes/SeatMapViewerModal.jsx')).default;
});

after(async () => {
  await server?.close();
  if (originalStorage) Object.defineProperty(globalThis, 'localStorage', originalStorage);
  else delete globalThis.localStorage;
});

test('getShowtimeSeats distinguishes BAO_TRI, room locks, and showtime maintenance accurately', async () => {
  client.defaults.adapter = async (config) => {
    assert.equal(config.url, '/admin/suat-chieu/st-1/ghe');
    return {
      config,
      status: 200,
      headers: {},
      data: {
        success: true,
        data: [
          {
            MaGheSuatChieu: 's-empty',
            MaSuatChieu: 'st-1',
            TrangThai: 'TRONG',
            KhaDung: true,
            GiaVe: 85000,
            Ghe: { MaPhong: 'P1', ViTriDay: 'A', ViTriCot: 1, DoRongCot: 1, SucChua: 1, KhaDung: true, LoaiGhe: { TenLoaiGhe: 'Thường', KhaDung: true } },
          },
          {
            MaGheSuatChieu: 's-sold',
            MaSuatChieu: 'st-1',
            TrangThai: 'DA_DAT',
            KhaDung: true,
            GiaVe: 85000,
            Ghe: { MaPhong: 'P1', ViTriDay: 'A', ViTriCot: 2, DoRongCot: 1, SucChua: 1, KhaDung: true, LoaiGhe: { TenLoaiGhe: 'Thường', KhaDung: true } },
          },
          {
            MaGheSuatChieu: 's-held',
            MaSuatChieu: 'st-1',
            TrangThai: 'DANG_GIU',
            KhaDung: true,
            GiaVe: 85000,
            Ghe: { MaPhong: 'P1', ViTriDay: 'A', ViTriCot: 3, DoRongCot: 1, SucChua: 1, KhaDung: true, LoaiGhe: { TenLoaiGhe: 'Thường', KhaDung: true } },
          },
          {
            MaGheSuatChieu: 's-maint',
            MaSuatChieu: 'st-1',
            TrangThai: 'BAO_TRI',
            KhaDung: true,
            GiaVe: 85000,
            Ghe: { MaPhong: 'P1', ViTriDay: 'A', ViTriCot: 4, DoRongCot: 1, SucChua: 1, KhaDung: true, LoaiGhe: { TenLoaiGhe: 'Thường', KhaDung: true } },
          },
          {
            MaGheSuatChieu: 's-room-locked',
            MaSuatChieu: 'st-1',
            TrangThai: 'BAO_TRI',
            KhaDung: true,
            GiaVe: 85000,
            Ghe: { MaPhong: 'P1', ViTriDay: 'A', ViTriCot: 5, DoRongCot: 1, SucChua: 1, KhaDung: false, LoaiGhe: { TenLoaiGhe: 'Thường', KhaDung: true } },
          },
          {
            MaGheSuatChieu: 's-type-locked',
            MaSuatChieu: 'st-1',
            TrangThai: 'TRONG',
            KhaDung: true,
            GiaVe: 110000,
            Ghe: { MaPhong: 'P1', ViTriDay: 'A', ViTriCot: 6, DoRongCot: 1, SucChua: 1, KhaDung: true, LoaiGhe: { TenLoaiGhe: 'VIP', KhaDung: false } },
          },
          {
            MaGheSuatChieu: null,
            MaSuatChieu: 'st-1',
            TrangThai: 'BAO_TRI',
            KhaDung: false,
            GiaVe: 85000,
            Ghe: { MaPhong: 'P1', ViTriDay: 'B', ViTriCot: 1, DoRongCot: 1, SucChua: 1, KhaDung: false, LoaiGhe: { TenLoaiGhe: 'Thường', KhaDung: true } },
          },
          {
            MaGheSuatChieu: 's-gsc-disabled',
            MaSuatChieu: 'st-1',
            TrangThai: 'TRONG',
            KhaDung: false,
            GiaVe: 85000,
            Ghe: { MaPhong: 'P1', ViTriDay: 'B', ViTriCot: 2, DoRongCot: 1, SucChua: 1, KhaDung: true, LoaiGhe: { TenLoaiGhe: 'Thường', KhaDung: true } },
          },
        ],
      },
    };
  };

  const seats = await showtimeService.getShowtimeSeats('st-1');
  const byLabel = Object.fromEntries(seats.map((seat) => [seat.TenGhe, seat]));

  assert.equal(byLabel.A1.TrangThai, 0);
  assert.equal(byLabel.A1.KhaDung, 1);
  assert.equal(byLabel.A1.RawTrangThai, 'TRONG');
  assert.equal(byLabel.A1.IsRoomLocked, false);
  assert.equal(byLabel.A1.IsShowtimeMaintenance, false);

  assert.equal(byLabel.A2.TrangThai, 1);
  assert.equal(byLabel.A2.RawTrangThai, 'DA_DAT');

  assert.equal(byLabel.A3.TrangThai, 2);
  assert.equal(byLabel.A3.RawTrangThai, 'DANG_GIU');

  assert.equal(byLabel.A4.TrangThai, 3);
  assert.equal(byLabel.A4.KhaDung, 0);
  assert.equal(byLabel.A4.RawTrangThai, 'BAO_TRI');
  assert.equal(byLabel.A4.IsRoomLocked, false);
  assert.equal(byLabel.A4.IsShowtimeMaintenance, true);

  assert.equal(byLabel.A5.TrangThai, 3);
  assert.equal(byLabel.A5.KhaDung, 0);
  assert.equal(byLabel.A5.IsRoomLocked, true);
  assert.equal(byLabel.A5.IsShowtimeMaintenance, false);

  assert.equal(byLabel.A6.TrangThai, 3);
  assert.equal(byLabel.A6.KhaDung, 0);
  assert.equal(byLabel.A6.IsRoomLocked, true);
  assert.equal(byLabel.A6.IsShowtimeMaintenance, false);

  assert.equal(byLabel.B1.TrangThai, 3);
  assert.equal(byLabel.B1.KhaDung, 0);
  assert.equal(byLabel.B1.IsRoomLocked, true);
  assert.equal(byLabel.B1.IsShowtimeMaintenance, false);

  assert.equal(byLabel.B2.TrangThai, 3);
  assert.equal(byLabel.B2.KhaDung, 0);
  assert.equal(byLabel.B2.IsShowtimeMaintenance, false);
});

test('getShowtimeSeats returns empty array safely when response data is not an array', async () => {
  client.defaults.adapter = async (config) => ({
    config,
    status: 200,
    headers: {},
    data: { success: true, data: null },
  });

  const seats = await showtimeService.getShowtimeSeats('st-empty');
  assert.deepEqual(seats, []);
});

test('toggleShowtimeSeatMaintenance calls PATCH /admin/suat-chieu/:id/ghe/bao-tri with expected payload', async () => {
  const calls = [];
  client.defaults.adapter = async (config) => {
    calls.push({ method: config.method, url: config.url, data: JSON.parse(config.data) });
    return { config, status: 200, headers: {}, data: { success: true, data: { updated: 2 } } };
  };

  assert.equal(typeof showtimeService.toggleShowtimeSeatMaintenance, 'function');
  await showtimeService.toggleShowtimeSeatMaintenance('st-99', ['s1', 's2'], true);
  await showtimeService.toggleShowtimeSeatMaintenance('st-99', ['s1'], false);

  assert.deepEqual(calls, [
    {
      method: 'patch',
      url: '/admin/suat-chieu/st-99/ghe/bao-tri',
      data: { DanhSachMaGheSuatChieu: ['s1', 's2'], BaoTri: true },
    },
    {
      method: 'patch',
      url: '/admin/suat-chieu/st-99/ghe/bao-tri',
      data: { DanhSachMaGheSuatChieu: ['s1'], BaoTri: false },
    },
  ]);
});

const buildSampleSeats = () => [
  { MaGheSuatChieu: 's-empty', MaGhe: 'P1-A1', TenGhe: 'A1', RawTrangThai: 'TRONG', TrangThai: 0, KhaDung: 1, IsRoomLocked: false, IsShowtimeMaintenance: false, TenLoaiGhe: 'Thường' },
  { MaGheSuatChieu: 's-sold', MaGhe: 'P1-A2', TenGhe: 'A2', RawTrangThai: 'DA_DAT', TrangThai: 1, KhaDung: 1, IsRoomLocked: false, IsShowtimeMaintenance: false, TenLoaiGhe: 'Thường' },
  { MaGheSuatChieu: 's-held', MaGhe: 'P1-A3', TenGhe: 'A3', RawTrangThai: 'DANG_GIU', TrangThai: 2, KhaDung: 1, IsRoomLocked: false, IsShowtimeMaintenance: false, TenLoaiGhe: 'Thường' },
  { MaGheSuatChieu: 's-maint', MaGhe: 'P1-A4', TenGhe: 'A4', RawTrangThai: 'BAO_TRI', TrangThai: 3, KhaDung: 0, IsRoomLocked: false, IsShowtimeMaintenance: true, TenLoaiGhe: 'Thường' },
  { MaGheSuatChieu: null, MaGhe: 'P1-A5', TenGhe: 'A5', RawTrangThai: 'BAO_TRI', TrangThai: 3, KhaDung: 0, IsRoomLocked: true, IsShowtimeMaintenance: false, TenLoaiGhe: 'Thường' },
];

test('SeatMapViewerModal enables toggleable seats and shows clear tooltips and stats for future showtimes', () => {
  const html = renderToStaticMarkup(createElement(SeatMapViewerModal, {
    selectedShowtimeSeats: {
      showtime: {
        MaSuatChieu: 'st-future',
        TenPhim: 'Phim Tương Lai',
        TenPhong: 'Phòng 1',
        NgayChieu: '2099-12-31',
        GioChieu: '19:30:00',
        GioKetThuc: '21:30:00',
      },
      seats: buildSampleSeats(),
    },
    onClose() {},
    onRefreshSeats() {},
  }));

  assert.match(html, /5 ghế · 1 đã bán · 1 đang giữ · 2 bảo trì\/khóa/);
  assert.match(html, /Bảo trì \/ Khóa/);
  assert.match(html, /Ghế đã bán — không thể khóa bảo trì/);
  assert.match(html, /Ghế đang được khách giữ — không thể khóa bảo trì/);
  assert.match(html, /Ghế hoặc loại ghế đang bị khóa ở cấp phòng chiếu/);
  assert.match(html, /aria-label="Ghế A1, Thường"[^>]*title="[^"]*khóa bảo trì/i);
  assert.match(html, /aria-label="Ghế A4, Thường"[^>]*title="[^"]*mở khóa bảo trì/i);
  assert.match(html, /aria-label="Ghế A4, Thường"[^>]*ring-amber-500/);
  assert.match(html, /<div class="admin-showtime-seat-map"><div class="admin-showtime-screen"><span>Màn hình<\/span><\/div>/);
  assert.doesNotMatch(html, /<button[^>]*disabled=""[^>]*aria-label="Ghế A1, Thường"/);
  assert.doesNotMatch(html, /<button[^>]*disabled=""[^>]*aria-label="Ghế A4, Thường"/);
});

test('SeatMapViewerModal becomes read-only when showtime has already started', () => {
  const html = renderToStaticMarkup(createElement(SeatMapViewerModal, {
    selectedShowtimeSeats: {
      showtime: {
        MaSuatChieu: 'st-past',
        TenPhim: 'Phim Đã Chiếu',
        TenPhong: 'Phòng 1',
        NgayChieu: '2020-01-01',
        GioChieu: '10:00:00',
        GioKetThuc: '12:00:00',
      },
      seats: buildSampleSeats(),
    },
    onClose() {},
    onRefreshSeats() {},
  }));

  assert.match(html, /Suất chiếu đã bắt đầu — chỉ xem/);
  assert.match(html, /<button[^>]*disabled=""[^>]*aria-label="Ghế A1, Thường"/);
  assert.match(html, /<button[^>]*disabled=""[^>]*aria-label="Ghế A4, Thường"/);
});

test('SeatMapViewerModal keeps sold and held counts accurate when seat is also room-locked', () => {
  const html = renderToStaticMarkup(createElement(SeatMapViewerModal, {
    selectedShowtimeSeats: {
      showtime: {
        MaSuatChieu: 'st-future',
        TenPhim: 'Phim Tương Lai',
        TenPhong: 'Phòng 1',
        NgayChieu: '2099-12-31',
        GioChieu: '19:30:00',
        GioKetThuc: '21:30:00',
      },
      seats: [
        { MaGheSuatChieu: 's-sold-locked', MaGhe: 'P1-A1', TenGhe: 'A1', RawTrangThai: 'DA_DAT', TrangThai: 1, KhaDung: 0, IsRoomLocked: true, IsShowtimeMaintenance: false, TenLoaiGhe: 'Thường' },
        { MaGheSuatChieu: 's-held-locked', MaGhe: 'P1-A2', TenGhe: 'A2', RawTrangThai: 'DANG_GIU', TrangThai: 2, KhaDung: 0, IsRoomLocked: true, IsShowtimeMaintenance: false, TenLoaiGhe: 'Thường' },
        { MaGheSuatChieu: 's-maint', MaGhe: 'P1-A3', TenGhe: 'A3', RawTrangThai: 'BAO_TRI', TrangThai: 3, KhaDung: 0, IsRoomLocked: false, IsShowtimeMaintenance: true, TenLoaiGhe: 'Thường' },
      ],
    },
    onClose() {},
    onRefreshSeats() {},
  }));

  assert.match(html, /3 ghế · 1 đã bán · 1 đang giữ · 1 bảo trì\/khóa/);
});
