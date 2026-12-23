import { normalizePaymentMethod } from '../../../utils/paymentMethodHelper.js';

const ONLINE_METHODS = new Set(['PAYOS', 'VNPAY']);

const formatTimestamp = (value) => {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().replace('T', ' ').substring(0, 19);
};

const mapTransactionDisplayStatus = (rawStatus) => {
  if (rawStatus === 'CHO_XU_LY') return 'Pending';
  if (rawStatus === 'THAT_BAI') return 'Failed';
  if (rawStatus === 'DA_HOAN_TIEN') return 'Refunded';
  return 'Success';
};

const mapBookingFallbackStatus = (bookingStatus) => {
  if (bookingStatus === 'CHO_THANH_TOAN') return 'Pending';
  if (bookingStatus === 'DA_HUY' || bookingStatus === 'HET_HAN') return 'Failed';
  return 'Success';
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
          PhuongThuc: gd.PhuongThuc,
          SoTien: Number.parseFloat(gd.SoTien) || 0,
          RawTrangThai: gd.TrangThai,
          TrangThai: mapTransactionDisplayStatus(gd.TrangThai),
          TrangThaiPhieuDat: p.TrangThai,
          NgayGiaoDich: formatTimestamp(gd.NgayGiaoDich),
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

    const isPendingWithoutTx = p.TrangThai === 'CHO_THANH_TOAN';
    txList.push({
      MaGiaoDich: `BOOKING_${p.MaPhieuDat}`,
      MaPhieuDatVe: p.MaPhieuDat,
      PhuongThuc: isPendingWithoutTx ? '' : 'TIEN_MAT',
      SoTien: Number.parseFloat(p.TongTien) || 0,
      RawTrangThai: null,
      TrangThai: mapBookingFallbackStatus(p.TrangThai),
      TrangThaiPhieuDat: p.TrangThai,
      NgayGiaoDich: formatTimestamp(p.NgayTao),
      KhachHang: customerName,
      Phim: movieName,
      Ghe: seatsList,
      MaGiaoDichNgoai: '',
      GhiChu: isPendingWithoutTx ? 'Chưa khởi tạo giao dịch' : 'Thanh toán trực tiếp',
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
 * Chỉ cho ghi nhận hoàn tiền trực tiếp trên giao dịch thật đã thành công.
 */
export const canRefundTransaction = (tx) => {
  if (!tx || tx.IsBookingFallback) return false;
  return tx.TrangThai === 'Success';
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
