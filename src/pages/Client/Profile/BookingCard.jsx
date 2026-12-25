import { Calendar, MapPin, CreditCard, ExternalLink, X, RotateCcw, MessageSquare, Clock3 } from 'lucide-react';
import { assets } from '../../../assets/assets';
import { formatVND, formatDateTime } from '../../../utils/formatHelper';
import { formatShowtimeDate, formatShowtimeTime, getShowtimeStartFromBooking } from '../../../utils/showtimeHelper';
import { getBookingStatusLabel, getRefundStatusLabel } from '../../../utils/statusHelper';
import { getMovieVisuals } from '../../../utils/visualHelper';
import {
  REFUND_CUTOFF_MINUTES,
  canCancelPendingBooking,
  canRequestBookingRefund,
  getLatestRefundForBooking,
  isLatePaymentRefundBooking,
  isPendingBookingClosingSoon,
  isPendingBookingExpired,
  isPendingShowtimeStarted,
  isRefundWindowClosed,
  isResumablePendingBooking,
} from '../../../utils/refundLifecycleHelper';

/**
 * BookingCard — renders a single booking item row in the booking history/upcoming list.
 * Pure presentational: receives data + action callbacks via props.
 */
const BookingCard = ({
  booking,
  now,
  refundRequests,
  activeTab,
  resumingBookingId,
  onViewDetail,
  onCancelBooking,
  onResumePayment,
  onCancelPendingBooking,
  onViewRefunds,
  onReview,
}) => {
  const visuals = getMovieVisuals({ TenPhim: booking.Phim?.TenPhim });
  const statusLabel = getBookingStatusLabel(booking.TrangThai);
  const reconstructedMovie = { title: booking.Phim?.TenPhim };

  const showtimeStart = getShowtimeStartFromBooking(booking);
  const showtimeDisplay = booking.Phim?.NgayChieu && booking.Phim?.GioChieu
    ? `${formatShowtimeTime(booking.Phim.GioChieu)} - ${formatShowtimeDate(booking.Phim.NgayChieu)}`
    : showtimeStart
      ? formatDateTime(showtimeStart)
      : 'Không xác định';
  const refundReq = getLatestRefundForBooking(refundRequests, booking.MaPhieuDat);
  const refundStatusLabel = refundReq ? getRefundStatusLabel(refundReq.TrangThai) : null;
  const isRejectedRefund = refundReq?.TrangThai === 'TU_CHOI';

  const canCancel = canRequestBookingRefund(booking, refundReq, showtimeStart, now);
  const refundExpired = isRefundWindowClosed(booking, refundReq, showtimeStart, now);
  const canResumePending = isResumablePendingBooking(booking, now, showtimeStart);
  const canCancelPending = canCancelPendingBooking(booking, now, showtimeStart);
  const pendingShowtimeStarted = isPendingShowtimeStarted(booking, showtimeStart, now);
  const pendingClosingSoon = isPendingBookingClosingSoon(booking, now, showtimeStart);
  const pendingExpired = isPendingBookingExpired(booking, now);
  const isLatePaymentRefund = isLatePaymentRefundBooking(booking, refundReq);
  const isLateRefundCompleted = isLatePaymentRefund && refundReq?.TrangThai === 'DA_HOAN';
  const isResuming = resumingBookingId === booking.MaPhieuDat;

  return (
    <div className="glass-effect rounded-2xl border border-neutral-200 p-5 flex flex-col md:flex-row items-center gap-6 hover:border-neutral-300 transition-all">
      <img
        src={visuals?.poster || assets.profile}
        alt={booking.Phim?.TenPhim}
        className="w-20 h-28 object-cover rounded-xl border border-neutral-200 shrink-0"
      />

      <div className="flex-1 min-w-0 flex flex-col gap-2 w-full">
        {/* Title + status badges */}
        <div className="flex flex-wrap items-center gap-3">
          <h3 className="text-neutral-900 font-bold text-lg uppercase truncate tracking-tight">
            {booking.Phim?.TenPhim || 'Thông tin vé'}
          </h3>
          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${statusLabel.css}`}>
            {statusLabel.text}
          </span>
          {refundStatusLabel && booking.TrangThai !== 'CHO_HOAN_TIEN' && (
            <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${refundStatusLabel.css}`}>
              {refundStatusLabel.text}
            </span>
          )}
        </div>

        {/* Booking meta */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-xs text-neutral-600">
          <p className="flex items-center gap-1.5">
            <Calendar size={14} className="text-neutral-400" />
            Suất: <span className="text-neutral-800 font-medium">{showtimeDisplay}</span>
          </p>
          <p className="flex items-center gap-1.5">
            <MapPin size={14} className="text-neutral-400" />
            Phòng: <span className="text-neutral-900 font-bold">{booking.Phim?.TenPhong || 'Chưa cập nhật'}</span>
          </p>
          <p className="flex items-center gap-1.5">
            <CreditCard size={14} className="text-neutral-400" />
            Tổng tiền: <span className="text-red-600 font-bold">{formatVND(booking.TongTien)}</span>
          </p>
          <p className="flex items-center gap-1.5">
            Số lượng: <span className="text-neutral-800 font-medium">{booking.SoLuongVe} vé</span>
          </p>
          <p className="flex items-center gap-1.5 col-span-2">
            Mã phiếu: <span className="text-neutral-800 font-mono select-all">{booking.MaPhieuDat}</span>
          </p>
        </div>

        {refundExpired && (
          <p className="text-[11px] font-medium text-amber-700 mt-1">
            Đã quá hạn gửi yêu cầu hoàn tiền ({REFUND_CUTOFF_MINUTES} phút trước giờ chiếu).
          </p>
        )}
        {booking.TrangThai === 'CHO_HOAN_TIEN' && (
          <p className="text-[11px] font-medium text-amber-700 mt-1">
            Mã QR soát vé tạm khóa trong lúc chờ quản trị viên duyệt hoàn tiền.
          </p>
        )}
        {canResumePending && booking.HetHanLuc && (
          <p className="flex items-center gap-1.5 text-[11px] font-medium text-amber-700 mt-1">
            <Clock3 size={13} className="shrink-0" />
            Vui lòng hoàn tất thanh toán trước {formatDateTime(booking.HetHanLuc)}.
          </p>
        )}
        {pendingShowtimeStarted && !isLatePaymentRefund && (
          <p className="text-[11px] font-medium text-rose-700 mt-1">
            Suất chiếu đã bắt đầu, không thể tiếp tục thanh toán.
          </p>
        )}
        {pendingClosingSoon && !isLatePaymentRefund && (
          <p className="text-[11px] font-medium text-amber-700 mt-1">
            Thời gian giữ ghế sắp kết thúc, không thể mở lại giao dịch thanh toán mới.
          </p>
        )}
        {pendingExpired && !pendingShowtimeStarted && !isLatePaymentRefund && (
          <p className="text-[11px] font-medium text-rose-700 mt-1">
            Đơn đặt vé đã hết hạn giữ ghế, không thể tiếp tục thanh toán.
          </p>
        )}
        {isLatePaymentRefund && (
          <p className="text-[11px] font-medium text-amber-700 mt-1">
            {isLateRefundCompleted
              ? 'Hệ thống đã hoàn tiền cho khoản thanh toán phát sinh sau khi hết hạn giữ ghế. '
              : 'Hệ thống đã ghi nhận thanh toán sau khi hết hạn giữ ghế và đang xử lý hoàn tiền. '}
            {onViewRefunds && (
              <button
                type="button"
                onClick={onViewRefunds}
                className="underline font-semibold hover:text-amber-900 cursor-pointer"
              >
                Xem yêu cầu hoàn tiền
              </button>
            )}
          </p>
        )}
      </div>

      {/* Action buttons */}
      <div className="w-full md:w-auto shrink-0 pt-4 md:pt-0 border-t md:border-t-0 md:border-l border-neutral-200 md:pl-6 flex flex-col items-center justify-center gap-2">
        <button
          onClick={() => onViewDetail(booking.MaPhieuDat)}
          className="w-full sm:w-auto border border-neutral-200 bg-neutral-100 hover:bg-neutral-200 text-neutral-800 font-bold px-5 py-2.5 rounded-xl text-xs flex items-center justify-center gap-2 transition-all active:scale-95 cursor-pointer whitespace-nowrap"
        >
          <ExternalLink size={14} /><span>Xem chi tiết</span>
        </button>

        {(canResumePending || canCancelPending) && (
          <>
            {canResumePending && (
              <button
                type="button"
                disabled={isResuming}
                onClick={() => onResumePayment?.(booking)}
                className="w-full sm:w-auto bg-red-600 hover:bg-red-700 disabled:opacity-60 disabled:cursor-not-allowed text-white font-bold px-5 py-2.5 rounded-xl text-xs flex items-center justify-center gap-2 transition-all active:scale-95 cursor-pointer whitespace-nowrap"
              >
                <CreditCard size={14} />
                <span>{isResuming ? 'Đang mở...' : 'Tiếp tục thanh toán'}</span>
              </button>
            )}
            {canCancelPending && (
              <button
                type="button"
                disabled={isResuming}
                onClick={() => onCancelPendingBooking?.(booking.MaPhieuDat)}
                className="w-full sm:w-auto border border-rose-200 bg-rose-50 hover:bg-rose-100 disabled:opacity-60 disabled:cursor-not-allowed text-rose-700 font-bold px-5 py-2.5 rounded-xl text-xs flex items-center justify-center gap-2 transition-all active:scale-95 cursor-pointer whitespace-nowrap"
              >
                <X size={14} /><span>Hủy đơn chờ</span>
              </button>
            )}
          </>
        )}

        {canCancel && (
          <button
            onClick={() => onCancelBooking(booking.MaPhieuDat)}
            className={`w-full sm:w-auto ${
              isRejectedRefund
                ? 'bg-amber-600 hover:bg-amber-700 shadow-[0_0_15px_rgba(217,119,6,0.3)]'
                : 'bg-rose-600 hover:bg-rose-700 shadow-[0_0_15px_rgba(225,29,72,0.3)]'
            } text-white font-bold px-5 py-2.5 rounded-xl text-xs flex items-center justify-center gap-2 transition-all active:scale-95 cursor-pointer whitespace-nowrap animate-in fade-in duration-200`}
          >
            {isRejectedRefund ? (
              <>
                <RotateCcw size={14} /><span>Gửi lại yêu cầu hoàn tiền</span>
              </>
            ) : (
              <>
                <X size={14} /><span>Hủy vé &amp; Hoàn tiền</span>
              </>
            )}
          </button>
        )}

        {activeTab === 'past' && booking.TrangThai === 'DA_THANH_TOAN' && (
          <button
            onClick={() => onReview(reconstructedMovie)}
            className="w-full sm:w-auto bg-[#ff436e] hover:bg-[#e0325a] text-white font-bold px-5 py-2.5 rounded-xl text-xs flex items-center justify-center gap-2 transition-all active:scale-95 cursor-pointer whitespace-nowrap shadow-[0_0_15px_rgba(255,67,110,0.3)]"
          >
            <MessageSquare size={14} /><span>Đánh giá phim</span>
          </button>
        )}
      </div>
    </div>
  );
};

export default BookingCard;
