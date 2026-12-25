import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import axios from 'axios';

let server;
let axiosClient;
let refundHelper;
let BookingCard;
let BookingDetailModal;

const makeStorage = (initial = {}) => {
  const store = new Map(Object.entries(initial));
  return {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
    clear: () => store.clear(),
  };
};

before(async () => {
  globalThis.localStorage = makeStorage();
  globalThis.window = {
    location: { pathname: '/profile', href: '/profile' },
  };
  server = await createServer({
    server: { middlewareMode: true, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true },
    appType: 'custom',
  });
  axiosClient = (await server.ssrLoadModule('/src/api/axiosClient.js')).default;
  refundHelper = await server.ssrLoadModule('/src/utils/refundLifecycleHelper.js');
  BookingCard = (await server.ssrLoadModule('/src/pages/Client/Profile/BookingCard.jsx')).default;
  BookingDetailModal = (await server.ssrLoadModule('/src/pages/Client/Profile/BookingDetailModal.jsx')).default;
});

beforeEach(() => {
  globalThis.localStorage = makeStorage();
  globalThis.window = {
    location: { pathname: '/profile', href: '/profile' },
  };
});

after(async () => {
  await server?.close();
});

test('axiosClient rejects concurrent queued 401 requests cleanly when refresh omits accessToken (NC-10)', async () => {
  globalThis.localStorage.setItem('accessToken', 'expired-token');
  globalThis.localStorage.setItem('refreshToken', 'valid-refresh');

  const prevClientAdapter = axiosClient.defaults.adapter;
  const prevGlobalAdapter = axios.defaults.adapter;
  let refreshCalls = 0;

  axiosClient.defaults.adapter = async (config) => {
    const err = new Error('Unauthorized');
    err.config = config;
    err.response = { status: 401, data: { message: 'Token expired' } };
    throw err;
  };
  axios.defaults.adapter = async (config) => {
    if (String(config.url || '').includes('/auth/refresh-token')) {
      refreshCalls += 1;
      await new Promise((resolve) => setTimeout(resolve, 25));
      return {
        config,
        status: 200,
        statusText: 'OK',
        headers: {},
        data: { success: true, data: {} }, // missing accessToken
      };
    }
    throw new Error(`Unexpected global axios call: ${config.url}`);
  };

  try {
    const results = await Promise.allSettled([
      axiosClient.get('/secure-1'),
      axiosClient.get('/secure-2'),
    ]);
    assert.equal(results[0].status, 'rejected');
    assert.equal(results[1].status, 'rejected');
    assert.equal(refreshCalls, 1);
    assert.equal(globalThis.localStorage.getItem('accessToken'), null);
    assert.equal(globalThis.localStorage.getItem('refreshToken'), null);

    // Ensure isRefreshing was reset so a subsequent 401 also triggers refresh and settles instead of hanging
    globalThis.localStorage.setItem('refreshToken', 'refresh-again');
    const followUp = await Promise.race([
      axiosClient.get('/secure-3').then(
        () => 'resolved',
        () => 'rejected',
      ),
      new Promise((resolve) => setTimeout(() => resolve('timeout'), 300)),
    ]);
    assert.equal(followUp, 'rejected');
    assert.equal(refreshCalls, 2);
  } finally {
    axiosClient.defaults.adapter = prevClientAdapter;
    axios.defaults.adapter = prevGlobalAdapter;
  }
});

test('axiosClient rejects cleanly when refreshToken is missing or refresh endpoint itself returns 401 (NC-10)', async () => {
  const prevClientAdapter = axiosClient.defaults.adapter;
  const prevGlobalAdapter = axios.defaults.adapter;
  let refreshCalls = 0;

  axiosClient.defaults.adapter = async (config) => {
    const err = new Error('Unauthorized');
    err.config = config;
    err.response = { status: 401, data: { message: 'Unauthorized' } };
    throw err;
  };
  axios.defaults.adapter = async () => {
    refreshCalls += 1;
    throw new Error('Should not be called');
  };

  try {
    // Missing refreshToken
    await assert.rejects(() => axiosClient.get('/secure-no-refresh'));
    assert.equal(refreshCalls, 0);

    // 401 on /auth/refresh-token itself must not recurse
    globalThis.localStorage.setItem('refreshToken', 'expired-refresh');
    await assert.rejects(() => axiosClient.post('/auth/refresh-token', { refreshToken: 'expired-refresh' }));
    assert.equal(refreshCalls, 0);
  } finally {
    axiosClient.defaults.adapter = prevClientAdapter;
    axios.defaults.adapter = prevGlobalAdapter;
  }
});

test('refundLifecycleHelper classifies resumable and expired CHO_THANH_TOAN bookings (NC-11)', () => {
  const now = new Date('2026-12-25T10:00:00.000Z');
  const showtimeIn2Hours = new Date('2026-12-25T12:00:00.000Z');
  const validPending = {
    TrangThai: 'CHO_THANH_TOAN',
    HetHanLuc: new Date('2026-12-25T10:05:00.000Z'),
  };
  const almostExpiredPending = {
    TrangThai: 'CHO_THANH_TOAN',
    HetHanLuc: new Date('2026-12-25T10:00:15.000Z'), // < 30s
  };
  const expiredPending = {
    TrangThai: 'CHO_THANH_TOAN',
    HetHanLuc: new Date('2026-12-25T09:59:00.000Z'),
  };

  assert.equal(refundHelper.isResumablePendingBooking(validPending, now), true);
  assert.equal(refundHelper.isResumablePendingBooking(almostExpiredPending, now), false);
  assert.equal(refundHelper.isResumablePendingBooking(expiredPending, now), false);

  assert.equal(refundHelper.canCancelPendingBooking(validPending, now, showtimeIn2Hours), true);
  assert.equal(refundHelper.canCancelPendingBooking(almostExpiredPending, now, showtimeIn2Hours), true);
  assert.equal(refundHelper.canCancelPendingBooking(expiredPending, now, showtimeIn2Hours), false);

  assert.equal(refundHelper.isPendingBookingExpired(expiredPending, now), true);
  assert.equal(refundHelper.isPendingBookingExpired({ TrangThai: 'HET_HAN' }, now), true);
  assert.equal(refundHelper.isPendingBookingExpired(validPending, now), false);

  assert.equal(refundHelper.isUpcomingBooking(validPending, showtimeIn2Hours, now), true);
  assert.equal(refundHelper.isUpcomingBooking(almostExpiredPending, showtimeIn2Hours, now), true);
  assert.equal(refundHelper.isUpcomingBooking(expiredPending, showtimeIn2Hours, now), false);
});

test('BookingCard renders resume/cancel actions and expired/late-payment notices (NC-11)', () => {
  const now = new Date('2026-12-25T10:00:00.000Z');
  const baseBooking = {
    MaPhieuDat: 'bk-1',
    TongTien: 170000,
    SoLuongVe: 2,
    Phim: {
      TenPhim: 'Dune',
      NgayChieu: '2026-12-26T00:00:00.000Z',
      GioChieu: '1970-01-01T19:00:00.000Z',
      TenPhong: 'Phòng 01',
    },
  };

  const resumableHtml = renderToStaticMarkup(createElement(BookingCard, {
    booking: {
      ...baseBooking,
      TrangThai: 'CHO_THANH_TOAN',
      HetHanLuc: '2026-12-25T10:08:00.000Z',
    },
    now,
    refundRequests: [],
    activeTab: 'upcoming',
    onViewDetail() {},
    onResumePayment() {},
    onCancelPendingBooking() {},
    onViewRefunds() {},
  }));
  assert.match(resumableHtml, /Tiếp tục thanh toán/);
  assert.match(resumableHtml, /Hủy đơn chờ/);

  const expiredHtml = renderToStaticMarkup(createElement(BookingCard, {
    booking: {
      ...baseBooking,
      TrangThai: 'HET_HAN',
      HetHanLuc: '2026-12-25T09:50:00.000Z',
    },
    now,
    refundRequests: [],
    activeTab: 'past',
    onViewDetail() {},
  }));
  assert.doesNotMatch(expiredHtml, /Tiếp tục thanh toán/);
  assert.match(expiredHtml, /hết hạn giữ ghế/i);

  const lateRefundHtml = renderToStaticMarkup(createElement(BookingCard, {
    booking: {
      ...baseBooking,
      TrangThai: 'HET_HAN',
    },
    now,
    refundRequests: [
      {
        MaHoanTien: 'rf-1',
        TrangThai: 'CHO_XU_LY',
        NgayTao: '2026-12-25T09:55:00.000Z',
        PhieuDatVe: { MaPhieuDat: 'bk-1' },
      },
    ],
    activeTab: 'past',
    onViewDetail() {},
    onViewRefunds() {},
  }));
  assert.doesNotMatch(lateRefundHtml, /Tiếp tục thanh toán/);
  assert.match(lateRefundHtml, /sau khi hết hạn giữ ghế/i);
  assert.match(lateRefundHtml, /Xem yêu cầu hoàn tiền/);

  const normalRefundHtml = renderToStaticMarkup(createElement(BookingCard, {
    booking: { ...baseBooking, TrangThai: 'DA_HUY' },
    now,
    refundRequests: [
      {
        MaHoanTien: 'rf-normal',
        TrangThai: 'DA_HOAN',
        LyDo: 'Khách bận việc đột xuất',
        NgayTao: '2026-12-25T09:55:00.000Z',
        PhieuDatVe: { MaPhieuDat: 'bk-1' },
      },
    ],
    activeTab: 'past',
    onViewDetail() {},
  }));
  assert.doesNotMatch(normalRefundHtml, /sau khi hết hạn giữ ghế/i);

  const completedLateHtml = renderToStaticMarkup(createElement(BookingCard, {
    booking: { ...baseBooking, TrangThai: 'HET_HAN' },
    now,
    refundRequests: [
      {
        MaHoanTien: 'rf-late-done',
        TrangThai: 'DA_HOAN',
        NgayTao: '2026-12-25T09:55:00.000Z',
        PhieuDatVe: { MaPhieuDat: 'bk-1' },
      },
    ],
    activeTab: 'past',
    onViewDetail() {},
    onViewRefunds() {},
  }));
  assert.match(completedLateHtml, /đã hoàn tiền cho khoản thanh toán phát sinh sau khi hết hạn giữ ghế/i);

  // REV-04: < 30s remaining must hide "Tiếp tục thanh toán" but KEEP "Hủy đơn chờ"
  const closingSoonBooking = {
    ...baseBooking,
    TrangThai: 'CHO_THANH_TOAN',
    HetHanLuc: '2026-12-25T10:00:15.000Z',
  };
  const closingSoonCardHtml = renderToStaticMarkup(createElement(BookingCard, {
    booking: closingSoonBooking,
    now,
    refundRequests: [],
    activeTab: 'upcoming',
    onViewDetail() {},
    onResumePayment() {},
    onCancelPendingBooking() {},
  }));
  assert.doesNotMatch(closingSoonCardHtml, /Tiếp tục thanh toán/);
  assert.match(closingSoonCardHtml, /Hủy đơn chờ/);
  assert.match(closingSoonCardHtml, /sắp kết thúc/i);

  const closingSoonModalHtml = renderToStaticMarkup(createElement(BookingDetailModal, {
    isOpen: true,
    detailLoading: false,
    bookingDetail: {
      ...closingSoonBooking,
      NgayTao: '2026-12-25T09:50:15.000Z',
      ChiTietDatVes: [
        {
          MaChiTietDat: 'ct-1',
          GiaVe: 85000,
          Ghe: { TenGhe: 'A1', SucChua: 1 },
          SuatChieu: {
            NgayChieu: '2026-12-26T00:00:00.000Z',
            GioChieu: '1970-01-01T19:00:00.000Z',
            Phim: { TenPhim: 'Dune' },
            PhongChieu: { TenPhong: 'Phòng 01' },
          },
        },
      ],
      GiaoDichs: [],
    },
    refundRequests: [],
    copiedTicketId: '',
    now,
    onClose() {},
    onCopyTicketId() {},
    onCancelBooking() {},
    onResumePayment() {},
    onCancelPendingBooking() {},
  }));
  assert.doesNotMatch(closingSoonModalHtml, /Tiếp tục thanh toán/);
  assert.match(closingSoonModalHtml, /Hủy đơn chờ/);

  // REV-07: started showtime must hide BOTH actions even when HetHanLuc is still valid
  const startedPendingBooking = {
    ...baseBooking,
    TrangThai: 'CHO_THANH_TOAN',
    HetHanLuc: '2026-12-25T10:08:00.000Z',
    Phim: {
      ...baseBooking.Phim,
      NgayChieu: '2026-12-25T00:00:00.000Z',
      GioChieu: '1970-01-01T16:50:00.000Z', // 16:50 VN = 09:50Z (started 10 min ago)
    },
  };
  const startedShowtime = new Date('2026-12-25T09:50:00.000Z');
  assert.equal(refundHelper.isResumablePendingBooking(startedPendingBooking, now, startedShowtime), false);
  assert.equal(refundHelper.isPendingShowtimeStarted(startedPendingBooking, startedShowtime, now), true);

  const startedCardHtml = renderToStaticMarkup(createElement(BookingCard, {
    booking: startedPendingBooking,
    now,
    refundRequests: [],
    activeTab: 'past',
    onViewDetail() {},
    onResumePayment() {},
    onCancelPendingBooking() {},
  }));
  assert.doesNotMatch(startedCardHtml, /Tiếp tục thanh toán/);
  assert.doesNotMatch(startedCardHtml, /Hủy đơn chờ/);
  assert.match(startedCardHtml, /Suất chiếu đã bắt đầu, không thể tiếp tục thanh toán/i);

  const startedModalHtml = renderToStaticMarkup(createElement(BookingDetailModal, {
    isOpen: true,
    detailLoading: false,
    bookingDetail: {
      ...startedPendingBooking,
      NgayTao: '2026-12-25T09:58:00.000Z',
      ChiTietDatVes: [
        {
          MaChiTietDat: 'ct-started',
          GiaVe: 85000,
          Ghe: { TenGhe: 'A1', SucChua: 1 },
          SuatChieu: {
            NgayChieu: '2026-12-25T00:00:00.000Z',
            GioChieu: '1970-01-01T16:50:00.000Z',
            Phim: { TenPhim: 'Dune' },
            PhongChieu: { TenPhong: 'Phòng 01' },
          },
        },
      ],
      GiaoDichs: [],
    },
    refundRequests: [],
    copiedTicketId: '',
    now,
    onClose() {},
    onCopyTicketId() {},
    onCancelBooking() {},
    onResumePayment() {},
    onCancelPendingBooking() {},
  }));
  assert.doesNotMatch(startedModalHtml, /Tiếp tục thanh toán/);
  assert.doesNotMatch(startedModalHtml, /Hủy đơn chờ/);
  assert.match(startedModalHtml, /Suất chiếu đã bắt đầu, không thể tiếp tục thanh toán/i);
});

test('axiosClient skips refresh on /auth/login and marks queued 401 requests with _retry (NC-10)', async () => {
  const prevClientAdapter = axiosClient.defaults.adapter;
  const prevGlobalAdapter = axios.defaults.adapter;
  let refreshCalls = 0;

  axiosClient.defaults.adapter = async (config) => {
    const err = new Error('Unauthorized');
    err.config = config;
    err.response = { status: 401, data: { message: 'Invalid credentials' } };
    throw err;
  };
  axios.defaults.adapter = async (config) => {
    if (String(config.url || '').includes('/auth/refresh-token')) {
      refreshCalls += 1;
      await new Promise((resolve) => setTimeout(resolve, 20));
      return {
        config,
        status: 200,
        statusText: 'OK',
        headers: {},
        data: { success: true, data: { accessToken: 'still-invalid-token' } },
      };
    }
    throw new Error(`Unexpected axios call: ${config.url}`);
  };

  try {
    globalThis.localStorage.setItem('refreshToken', 'stale-refresh');
    await assert.rejects(() => axiosClient.post('/auth/login', { TenDangNhap: 'a', MatKhau: 'b' }));
    assert.equal(refreshCalls, 0);

    const results = await Promise.allSettled([
      axiosClient.get('/protected-a'),
      axiosClient.get('/protected-b'),
    ]);
    assert.equal(results[0].status, 'rejected');
    assert.equal(results[1].status, 'rejected');
    assert.equal(refreshCalls, 1);
  } finally {
    axiosClient.defaults.adapter = prevClientAdapter;
    axios.defaults.adapter = prevGlobalAdapter;
  }
});
test('Ticket details keep both refund reasons and explain a temporarily blocked QR', () => {
  const details = (status, refund) => renderToStaticMarkup(createElement(BookingDetailModal, {
    isOpen: true, detailLoading: false,
    bookingDetail: { MaPhieuDat: 'order', TrangThai: status, QRPayload: 'DO-NOT-DISPLAY', TongTien: 80000 },
    refundRequests: [{ PhieuDatVe: { MaPhieuDat: 'order' }, SoTienHoan: 80000, LyDo: 'Đổi lịch', ...refund }],
  }));
  const rejected = details('DA_THANH_TOAN', { TrangThai: 'TU_CHOI', LyDoTuChoi: 'Sai số tài khoản' });
  assert.match(rejected, /Đổi lịch/);
  assert.match(rejected, /Lý do từ chối/);
  assert.match(rejected, /Sai số tài khoản/);
  const pending = details('CHO_HOAN_TIEN', { TrangThai: 'CHO_XU_LY', LyDoTuChoi: 'old reason' });
  assert.match(pending, /Mã QR tạm khóa trong lúc chờ quản trị viên duyệt yêu cầu hoàn tiền/);
  assert.doesNotMatch(pending, /DO-NOT-DISPLAY|Mã QR soát vé|old reason|Lưu ảnh vé/);
});
