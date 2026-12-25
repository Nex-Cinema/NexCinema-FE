import { MIN_PAYMENT_TTL_SECONDS } from './paymentFlowHelper.js';

export const REFUND_CUTOFF_MINUTES = 60;

const UPCOMING_BOOKING_STATUSES = new Set(['DA_THANH_TOAN', 'CHO_HOAN_TIEN']);
const BLOCKING_REFUND_STATUSES = new Set(['CHO_XU_LY', 'DA_HOAN']);
const REFUND_CUTOFF_MS = REFUND_CUTOFF_MINUTES * 60 * 1000;

const toTimeMs = (value) => {
  if (!value) return 0;
  const ms = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isFinite(ms) ? ms : 0;
};

// Respect the cinema deadline. Older deployments only supply the showtime.
export const bookingRefundDeadline = (booking, showtimeStart) => {
  if (booking?.HanHuyVe) {
    const ms = toTimeMs(booking.HanHuyVe);
    return ms ? new Date(ms) : null;
  }
  const start = toTimeMs(showtimeStart);
  return start ? new Date(start - REFUND_CUTOFF_MS) : null;
};

/**
 * Xác định đơn CHO_THANH_TOAN còn đủ thời gian giữ ghế VÀ suất chiếu chưa bắt đầu/chưa bị khóa để tiếp tục thanh toán hay không.
 */
export const isResumablePendingBooking = (booking, now = new Date(), showtimeStart = null) => {
  if (!booking || booking.TrangThai !== 'CHO_THANH_TOAN') return false;
  if (booking.Phim?.KhaDung === false) return false;
  if (booking.ChiTietDatVes?.[0]?.SuatChieu?.KhaDung === false) return false;
  const nowMs = toTimeMs(now);
  if (showtimeStart) {
    const startMs = toTimeMs(showtimeStart);
    if (startMs > 0 && startMs <= nowMs) return false;
  }
  const expiresMs = toTimeMs(booking.HetHanLuc);
  if (expiresMs <= 0) return false;
  return (expiresMs - nowMs) / 1000 >= MIN_PAYMENT_TTL_SECONDS;
};

/**
 * Xác định đơn CHO_THANH_TOAN có suất chiếu đã bắt đầu (không còn được phép tiếp tục thanh toán).
 */
export const isPendingShowtimeStarted = (booking, showtimeStart, now = new Date()) => {
  if (!booking || booking.TrangThai !== 'CHO_THANH_TOAN') return false;
  const startMs = toTimeMs(showtimeStart);
  const nowMs = toTimeMs(now);
  return startMs > 0 && startMs <= nowMs;
};

/**
 * Xác định đơn chờ thanh toán đã hết hạn giữ ghế (HET_HAN hoặc quá HetHanLuc).
 */
export const isPendingBookingExpired = (booking, now = new Date()) => {
  if (!booking) return false;
  if (booking.TrangThai === 'HET_HAN') return true;
  if (booking.TrangThai !== 'CHO_THANH_TOAN') return false;
  const expiresMs = toTimeMs(booking.HetHanLuc);
  const nowMs = toTimeMs(now);
  return expiresMs > 0 && expiresMs <= nowMs;
};

/**
 * Xác định đơn CHO_THANH_TOAN sắp hết hạn (< MIN_PAYMENT_TTL_SECONDS) nên không thể mở lại thanh toán.
 */
export const isPendingBookingClosingSoon = (booking, now = new Date(), showtimeStart = null) => {
  if (!booking || booking.TrangThai !== 'CHO_THANH_TOAN') return false;
  const nowMs = toTimeMs(now);
  if (showtimeStart) {
    const startMs = toTimeMs(showtimeStart);
    if (startMs > 0 && startMs <= nowMs) return false;
  }
  const expiresMs = toTimeMs(booking.HetHanLuc);
  if (expiresMs <= 0) return false;
  const remainingSec = (expiresMs - nowMs) / 1000;
  return remainingSec > 0 && remainingSec < MIN_PAYMENT_TTL_SECONDS;
};

/**
 * Xác định trường hợp hoàn tiền tự động do thanh toán phát sinh sau khi hết hạn giữ ghế (không áp dụng cho khách tự hủy DA_HUY + DA_HOAN thông thường).
 */
export const isLatePaymentRefundBooking = (booking, refundReq) => {
  if (!booking || !refundReq) return false;
  if (refundReq.TrangThai !== 'CHO_XU_LY' && refundReq.TrangThai !== 'DA_HOAN') return false;
  if (booking.TrangThai === 'HET_HAN') return true;
  if (booking.TrangThai === 'DA_HUY') {
    return /quá hạn giữ ghế|hết hạn\/bị hủy/i.test(String(refundReq.LyDo || ''));
  }
  return false;
};

/**
 * Xác định đơn CHO_THANH_TOAN còn có thể hủy hay không (bao gồm cả khi còn dưới 30 giây).
 */
export const canCancelPendingBooking = (booking, now = new Date(), showtimeStart = null) => {
  if (!booking || booking.TrangThai !== 'CHO_THANH_TOAN') return false;
  if (booking.DaCheckIn) return false;
  const nowMs = toTimeMs(now);
  if (booking.HetHanLuc) {
    const expiresMs = toTimeMs(booking.HetHanLuc);
    if (expiresMs > 0 && expiresMs <= nowMs) return false;
  }
  if (showtimeStart) {
    const startMs = toTimeMs(showtimeStart);
    if (startMs > 0 && startMs <= nowMs) return false;
  }
  return true;
};

/**
 * Xác định phiếu đặt vé có thuộc tab "Vé sắp xem" hay không.
 * Giữ vé sắp chiếu đang chờ duyệt hoàn tiền (CHO_HOAN_TIEN) hoặc đơn chờ chưa hết hạn (CHO_THANH_TOAN, kể cả < 30 giây) ở tab này để khách dễ theo dõi và hủy.
 */
export const isUpcomingBooking = (booking, showtimeStart, now = new Date()) => {
  if (!booking) return false;
  const isTrackedStatus = UPCOMING_BOOKING_STATUSES.has(booking.TrangThai);
  const isPendingActive = canCancelPendingBooking(booking, now, showtimeStart);
  if (!isTrackedStatus && !isPendingActive) return false;
  const startMs = toTimeMs(showtimeStart);
  const nowMs = toTimeMs(now);
  return startMs > 0 && startMs >= nowMs;
};

/**
 * Lấy yêu cầu hoàn tiền đại diện cho một phiếu đặt vé:
 * - Ưu tiên bản ghi đang mở/đã duyệt (`CHO_XU_LY` hoặc `DA_HOAN`)
 * - Nếu không có, lấy bản ghi mới nhất theo `NgayTao` (ví dụ bản `TU_CHOI` gần nhất).
 */
export const getLatestRefundForBooking = (refundRequests, maPhieuDat) => {
  if (!Array.isArray(refundRequests) || !maPhieuDat) return null;

  const matching = refundRequests.filter((item) => item?.PhieuDatVe?.MaPhieuDat === maPhieuDat);
  if (matching.length === 0) return null;

  const sorted = [...matching].sort((a, b) => {
    const createdDiff = toTimeMs(b?.NgayTao) - toTimeMs(a?.NgayTao);
    if (createdDiff !== 0) return createdDiff;
    const updatedDiff = toTimeMs(b?.NgayCapNhat) - toTimeMs(a?.NgayCapNhat);
    if (updatedDiff !== 0) return updatedDiff;
    return String(b?.MaHoanTien || '').localeCompare(String(a?.MaHoanTien || ''));
  });
  return sorted.find((item) => BLOCKING_REFUND_STATUSES.has(item?.TrangThai)) || sorted[0];
};

/**
 * Kiểm tra điều kiện gửi (hoặc gửi lại sau TU_CHOI) yêu cầu hoàn tiền theo đúng quy tắc Backend:
 * - Phiếu đang DA_THANH_TOAN
 * - Chưa soát vé (DaCheckIn = false)
 * - Còn trong hạn hủy vé của rạp (mặc định trước giờ chiếu 60 phút)
 * - Không có yêu cầu CHO_XU_LY hoặc DA_HOAN.
 */
export const canRequestBookingRefund = (booking, latestRefund, showtimeStart, now = new Date()) => {
  if (!booking || booking.TrangThai !== 'DA_THANH_TOAN') return false;
  if (booking.DaCheckIn) return false;
  if (latestRefund && BLOCKING_REFUND_STATUSES.has(latestRefund.TrangThai)) return false;

  const startMs = toTimeMs(showtimeStart);
  const nowMs = toTimeMs(now);
  const deadline = bookingRefundDeadline(booking, showtimeStart);
  return Boolean(deadline && startMs > nowMs && nowMs <= deadline.getTime());
};

/**
 * Kiểm tra vé sắp chiếu đã thanh toán nhưng không còn đủ hạn 60 phút để hủy/hoàn tiền.
 */
export const isRefundWindowClosed = (booking, latestRefund, showtimeStart, now = new Date()) => {
  if (!booking || booking.TrangThai !== 'DA_THANH_TOAN') return false;
  if (booking.DaCheckIn) return false;
  if (latestRefund && BLOCKING_REFUND_STATUSES.has(latestRefund.TrangThai)) return false;

  const startMs = toTimeMs(showtimeStart);
  const nowMs = toTimeMs(now);
  const deadline = bookingRefundDeadline(booking, showtimeStart);
  return Boolean(deadline && startMs > nowMs && nowMs > deadline.getTime());
};
