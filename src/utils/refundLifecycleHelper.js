export const REFUND_CUTOFF_MINUTES = 60;

const UPCOMING_BOOKING_STATUSES = new Set(['DA_THANH_TOAN', 'CHO_HOAN_TIEN']);
const BLOCKING_REFUND_STATUSES = new Set(['CHO_XU_LY', 'DA_HOAN']);
const REFUND_CUTOFF_MS = REFUND_CUTOFF_MINUTES * 60 * 1000;

const toTimeMs = (value) => {
  if (!value) return 0;
  const ms = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isFinite(ms) ? ms : 0;
};

/**
 * Xác định phiếu đặt vé có thuộc tab "Vé sắp xem" hay không.
 * Giữ vé sắp chiếu đang chờ duyệt hoàn tiền (CHO_HOAN_TIEN) ở tab này để khách dễ theo dõi.
 */
export const isUpcomingBooking = (booking, showtimeStart, now = new Date()) => {
  if (!booking || !UPCOMING_BOOKING_STATUSES.has(booking.TrangThai)) return false;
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
 * - Còn >= 60 phút trước giờ chiếu
 * - Không có yêu cầu CHO_XU_LY hoặc DA_HOAN.
 */
export const canRequestBookingRefund = (booking, latestRefund, showtimeStart, now = new Date()) => {
  if (!booking || booking.TrangThai !== 'DA_THANH_TOAN') return false;
  if (booking.DaCheckIn) return false;
  if (latestRefund && BLOCKING_REFUND_STATUSES.has(latestRefund.TrangThai)) return false;

  const startMs = toTimeMs(showtimeStart);
  const nowMs = toTimeMs(now);
  if (!startMs || startMs - nowMs < REFUND_CUTOFF_MS) return false;

  return true;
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
  return startMs > nowMs && startMs - nowMs < REFUND_CUTOFF_MS;
};
