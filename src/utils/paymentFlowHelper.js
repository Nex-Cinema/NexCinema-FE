export const MIN_PAYMENT_TTL_SECONDS = 30;
export const DEFAULT_HOLD_SECONDS = 600;

const SUCCESS_TX_STATUSES = new Set(['PAID', 'THANH_CONG', 'SUCCESS', 'DA_THANH_TOAN']);
const FAILED_TX_STATUSES = new Set(['FAILED', 'CANCELLED', 'THAT_BAI', 'DA_HUY']);

/**
 * Chuẩn hóa timestamp (Unix giây, Unix milliseconds, Date hoặc chuỗi ISO) về milliseconds.
 * Trả về null nếu giá trị không hợp lệ.
 */
export const normalizeTimestampMs = (value) => {
  if (value == null || value === '') return null;

  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value <= 0) return null;
    // Backend PayOS trả expiredAt theo Unix giây (~1.7e9), cần đổi sang milliseconds.
    return value < 1e12 ? value * 1000 : value;
  }

  const parsed = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isFinite(parsed) ? parsed : null;
};

/**
 * Tính số giây còn lại đến mốc expiresAt.
 */
export const getRemainingSeconds = (
  expiresAt,
  nowMs = Date.now(),
  fallbackSeconds = DEFAULT_HOLD_SECONDS,
) => {
  const targetMs = normalizeTimestampMs(expiresAt);
  if (targetMs === null) return fallbackSeconds;
  return Math.max(0, Math.ceil((targetMs - nowMs) / 1000));
};

/**
 * Kiểm tra thời gian giữ ghế còn lại có đủ để tạo/mở link thanh toán hay không.
 */
export const isPaymentTtlSufficient = (timeLeftSeconds) => {
  const seconds = Number(timeLeftSeconds);
  return Number.isFinite(seconds) && seconds >= MIN_PAYMENT_TTL_SECONDS;
};

/**
 * Phân loại trạng thái thanh toán dùng chung cho PayOS và VNPay.
 * Hỗ trợ phát hiện Late Payment (tiền đã nhận nhưng phiếu đặt không còn DA_THANH_TOAN).
 *
 * @returns {'success' | 'late_payment' | 'failed' | 'pending'}
 */
export const classifyPaymentStatus = (payload, { requireBookingStatus = false } = {}) => {
  const txStatus = payload?.trangThaiGiaoDich
    ?? payload?.status
    ?? payload?.data?.trangThaiGiaoDich
    ?? payload?.data?.status;
  const bookingStatus = payload?.trangThaiPhieuDatVe
    ?? payload?.bookingStatus
    ?? payload?.data?.trangThaiPhieuDatVe
    ?? payload?.data?.bookingStatus;

  if (SUCCESS_TX_STATUSES.has(txStatus)) {
    if (requireBookingStatus && !bookingStatus) {
      return 'pending';
    }
    if (bookingStatus && bookingStatus !== 'DA_THANH_TOAN') {
      return 'late_payment';
    }
    return 'success';
  }

  if (FAILED_TX_STATUSES.has(txStatus)) {
    return 'failed';
  }

  return 'pending';
};

/**
 * Sinh khóa idempotency ngắn gọn (<= 100 ký tự) cho mỗi phiên thanh toán.
 */
export const createIdempotencyKey = () => {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `idem_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
};

const readMessageFromObject = (obj) => {
  if (!obj || typeof obj !== 'object') return '';
  if (typeof obj.message === 'string' && obj.message.trim()) return obj.message.trim();
  if (typeof obj.error === 'string' && obj.error.trim()) return obj.error.trim();
  if (Array.isArray(obj.errors) && obj.errors.length > 0) {
    const firstMsg = obj.errors[0]?.message;
    if (typeof firstMsg === 'string' && firstMsg.trim()) return firstMsg.trim();
  }
  return '';
};

/**
 * Trích xuất thông điệp lỗi từ cả axios error gốc lẫn object lỗi đã unwrap bởi axiosClient.
 */
export const extractApiErrorMessage = (error, fallback = 'Thao tác thất bại.') => {
  if (!error) return fallback;

  const nestedMsg = readMessageFromObject(error.response?.data);
  if (nestedMsg) return nestedMsg;

  const directMsg = readMessageFromObject(error);
  if (directMsg) return directMsg;

  return fallback;
};

/**
 * Lấy HTTP status code từ cả axios error gốc lẫn object lỗi đã unwrap.
 */
export const getErrorStatusCode = (error) => {
  const status = error?.status ?? error?.response?.status;
  return typeof status === 'number' ? status : null;
};

const TECHNICAL_ERROR_PATTERN = /idempotency|conflict|querydr|hethanluc|vnp_|\b409\b/i;

/**
 * Chuyển lỗi API thanh toán sang thông điệp tiếng Việt thân thiện với khách hàng.
 */
export const getPaymentErrorMessage = (error, providerLabel = 'cổng thanh toán') => {
  const status = getErrorStatusCode(error);
  if (status === 409) {
    return 'Yêu cầu thanh toán đang được xử lý hoặc ghế đang thuộc một đơn chờ khác. Vui lòng đợi vài giây rồi thử lại.';
  }

  const rawMessage = extractApiErrorMessage(error, '');
  if (rawMessage && !TECHNICAL_ERROR_PATTERN.test(rawMessage)) {
    return rawMessage;
  }

  return `Không thể tạo giao dịch ${providerLabel}. Vui lòng thử lại.`;
};
