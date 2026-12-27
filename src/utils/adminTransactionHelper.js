import { normalizePaymentMethod } from './paymentMethodHelper.js';

const ONLINE_METHODS = new Set(['PAYOS', 'VNPAY']);

const VN_DATETIME_FORMATTER = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Ho_Chi_Minh',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

export const formatVietnamDateTime = (value) => {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const parts = Object.fromEntries(
    VN_DATETIME_FORMATTER.formatToParts(date).map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second}`;
};

export const formatVietnamDate = (value) => {
  const full = formatVietnamDateTime(value);
  return full ? full.slice(0, 10) : '';
};

const mapTransactionDisplayStatus = (rawStatus) => {
  if (rawStatus === 'CHO_XU_LY') return 'Pending';
  if (rawStatus === 'THANH_CONG') return 'Success';
  if (rawStatus === 'THAT_BAI') return 'Failed';
  if (rawStatus === 'DA_HOAN_TIEN') return 'Refunded';
  return 'Unknown';
};

const mapBookingFallbackStatus = (bookingStatus) => {
  if (bookingStatus === 'CHO_THANH_TOAN') return 'Pending';
  if (bookingStatus === 'DA_THANH_TOAN' || bookingStatus === 'CHO_HOAN_TIEN') return 'Success';
  if (bookingStatus === 'DA_HUY' || bookingStatus === 'HET_HAN') return 'Failed';
  return 'Unknown';
};

/**
 * Chuyển danh sách phiếu đặt vé từ /admin/giao-dich/phieu-dat thành danh sách dòng giao dịch cho bảng Admin.
 */
export const mapBookingsToTransactions = (items) => {
  if (!Array.isArray(items)) return [];

  const txList = [];
  items.forEach((p) => {
    const customerName = p.KhachHang?.TaiKhoan?.HoTen || p.TenKhachHangTaiQuay || 'Khách vãng lai';
    const firstDetail = p.ChiTietDatVes?.[0];
    const movieName = firstDetail?.GheSuatChieu?.SuatChieu?.Phim?.TenPhim || 'N/A';
    const seatsList = p.ChiTietDatVes?.map((ct) => {
      const ghe = ct.GheSuatChieu?.Ghe;
      return ghe ? `${ghe.ViTriDay}${ghe.ViTriCot}` : '';
    }).filter(Boolean).join(', ') || 'N/A';

    if (Array.isArray(p.GiaoDichs) && p.GiaoDichs.length > 0) {
      p.GiaoDichs.forEach((gd) => {
        txList.push({
          MaGiaoDich: gd.MaGiaoDich,
          MaPhieuDatVe: p.MaPhieuDat,
          KenhDat: p.KenhDat,
          PhuongThuc: gd.PhuongThuc,
          SoTien: Number.parseFloat(gd.SoTien) || 0,
          RawTrangThai: gd.TrangThai,
          TrangThai: mapTransactionDisplayStatus(gd.TrangThai),
          TrangThaiPhieuDat: p.TrangThai,
          NgayGiaoDich: formatVietnamDateTime(gd.NgayGiaoDich),
          KhaDung: gd.KhaDung ?? p.KhaDung ?? true,
          NgayTao: formatVietnamDateTime(gd.NgayTao ?? p.NgayTao),
          NgayCapNhat: formatVietnamDateTime(gd.NgayCapNhat ?? p.NgayCapNhat),
          KhachHang: customerName,
          Phim: movieName,
          Ghe: seatsList,
          MaGiaoDichNgoai: gd.MaGiaoDichNgoai || '',
          GhiChu: gd.MaGiaoDichNgoai || '',
          IsBookingFallback: false,
        });
      });
      return;
    }

    const isDirectCashBooking = p.TrangThai === 'DA_THANH_TOAN' || p.TrangThai === 'CHO_HOAN_TIEN';
    txList.push({
      MaGiaoDich: `BOOKING_${p.MaPhieuDat}`,
      MaPhieuDatVe: p.MaPhieuDat,
      PhuongThuc: isDirectCashBooking ? 'TIEN_MAT' : '',
      SoTien: Number.parseFloat(p.TongTien) || 0,
      RawTrangThai: null,
      TrangThai: mapBookingFallbackStatus(p.TrangThai),
      TrangThaiPhieuDat: p.TrangThai,
      NgayGiaoDich: formatVietnamDateTime(p.NgayTao),
      KhaDung: p.KhaDung ?? true,
      NgayTao: formatVietnamDateTime(p.NgayTao),
      NgayCapNhat: formatVietnamDateTime(p.NgayCapNhat),
      KhachHang: customerName,
      Phim: movieName,
      Ghe: seatsList,
      MaGiaoDichNgoai: '',
      GhiChu: isDirectCashBooking ? 'Thanh toán trực tiếp' : 'Chưa khởi tạo giao dịch',
      IsBookingFallback: true,
    });
  });

  return txList;
};

/**
 * Chỉ cho đối soát giao dịch online (PayOS/VNPay) đang chờ xử lý hoặc thất bại (để khôi phục thanh toán trễ).
 */
export const canReconcileTransaction = (tx) => {
  if (!tx || tx.IsBookingFallback) return false;
  const method = normalizePaymentMethod(tx.PhuongThucThanhToan || tx.PhuongThuc);
  return ONLINE_METHODS.has(method) && (tx.TrangThai === 'Pending' || tx.TrangThai === 'Failed');
};

/**
 * Chỉ cho ghi nhận hoàn tiền trực tiếp trên giao dịch thật đã THANH_CONG.
 */
export const canRefundTransaction = (tx) => {
  if (!tx || tx.IsBookingFallback) return false;
  return tx.RawTrangThai === 'THANH_CONG';
};

/**
 * Backend chỉ cho phép Admin hủy phiếu đặt vé đang CHO_THANH_TOAN.
 */
export const canCancelPendingBooking = (tx) => {
  return Boolean(tx && tx.TrangThaiPhieuDat === 'CHO_THANH_TOAN');
};

/**
 * Diễn giải kết quả đối soát trả về từ POST /admin/giao-dich/:maGiaoDich/doi-soat.
 */
export const getReconcileFeedback = (result) => {
  switch (result?.outcome) {
    case 'CONFIRMED':
      return { level: 'success', message: 'Đối soát thành công: đã xác nhận thanh toán và phát hành vé.' };
    case 'LATE_PAYMENT_REFUND_CREATED':
      return { level: 'warning', message: 'Phát hiện thanh toán trễ: đã tự động tạo yêu cầu hoàn tiền.' };
    case 'DOUBLE_PAYMENT_REFUND_CREATED':
      return { level: 'warning', message: 'Phát hiện thanh toán trùng: đã tự động tạo yêu cầu hoàn tiền.' };
    case 'FAILED':
      return { level: 'info', message: 'Cổng thanh toán xác nhận giao dịch thất bại hoặc đã hết hạn.' };
    case 'ALREADY_PROCESSED':
      return { level: 'info', message: 'Giao dịch đã được xử lý trước đó.' };
    default: {
      const gatewayLabel = result?.gatewayStatus ? ` (cổng: ${result.gatewayStatus})` : '';
      return { level: 'info', message: `Trạng thái giao dịch chưa thay đổi${gatewayLabel}.` };
    }
  }
};
