import {
  canCancelPendingBooking, isLatePaymentRefundBooking, isPendingBookingClosingSoon,
  isPendingBookingExpired, isPendingShowtimeStarted, isResumablePendingBooking,
} from '../../../utils/refundLifecycleHelper';
import { hostedPreview } from '../../../utils/hostedPreview';

const PendingPaymentActions = ({
  booking, now, start, refund, resumingBookingId, onResumePayment, onCancelPendingBooking, onViewRefunds,
}) => {
  if (hostedPreview || booking.GiaLap) return null;
  const late = isLatePaymentRefundBooking(booking, refund);
  const resume = isResumablePendingBooking(booking, now, start);
  const cancel = canCancelPendingBooking(booking, now, start);
  const id = booking.MaPhieuDat;
  const unavailable = booking.Phim?.KhaDung === false || booking.ChiTietDatVes?.[0]?.SuatChieu?.KhaDung === false;
  let message;
  if (late) {
    message = refund.TrangThai === 'DA_HOAN'
      ? 'Hệ thống đã hoàn tiền cho khoản thanh toán phát sinh sau khi hết hạn giữ ghế.'
      : 'Rạp đã nhận tiền sau khi hết hạn giữ ghế. Vui lòng theo dõi yêu cầu hoàn tiền và không thanh toán lại.';
  } else if (isPendingBookingExpired(booking, now)) {
    message = 'Đơn đặt vé đã hết hạn giữ ghế.';
  } else if (isPendingShowtimeStarted(booking, start, now)) {
    message = 'Suất chiếu đã bắt đầu, không thể tiếp tục thanh toán.';
  } else if (cancel && unavailable) {
    message = 'Suất chiếu đã ngừng bán vé.';
  } else if (isPendingBookingClosingSoon(booking, now, start)) {
    message = 'Thời gian giữ ghế sắp kết thúc. Bạn vẫn có thể hủy đơn chờ.';
  }
  if (!message && !resume && !cancel) return null;

  return (
    <>
      {message && <p role="status" className="basis-full text-sm leading-relaxed text-neutral-700">{message}</p>}
      {late && onViewRefunds && <button type="button" onClick={onViewRefunds}>Xem yêu cầu hoàn tiền</button>}
      {resume && onResumePayment && (
        <button type="button" className="client-primary-button" disabled={Boolean(resumingBookingId)}
          onClick={() => onResumePayment(booking)}>
          {resumingBookingId === id ? 'Đang mở thanh toán…' : 'Tiếp tục thanh toán'}
        </button>
      )}
      {cancel && onCancelPendingBooking && (
        <button type="button" className="wallet-danger" disabled={Boolean(resumingBookingId)}
          onClick={() => onCancelPendingBooking(id)}>Hủy đơn chờ</button>
      )}
    </>
  );
};

export default PendingPaymentActions;
