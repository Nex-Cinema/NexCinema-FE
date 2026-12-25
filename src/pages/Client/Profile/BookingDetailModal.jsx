import { useEffect, useRef } from 'react';
import { Check, Copy, CreditCard, Lock, RotateCcw, X } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';

import { formatVND, formatDateTime } from '../../../utils/formatHelper';
import { formatShowtimeDate, formatShowtimeTime, getShowtimeStartFromBooking } from '../../../utils/showtimeHelper';
import { getBookingStatusLabel, getTransactionStatusLabel, getRefundStatusLabel } from '../../../utils/statusHelper';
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

const BookingDetailModal = ({
  isOpen,
  detailLoading,
  bookingDetail,
  refundRequests,
  copiedTicketId,
  resumingBookingId,
  now: nowProp,
  onClose,
  onCopyTicketId,
  onCancelBooking,
  onResumePayment,
  onCancelPendingBooking,
  onViewRefunds,
}) => {
  const dialogRef = useRef(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);
  useEffect(() => {
    if (!isOpen) return undefined;
    const previousFocus = document.activeElement;
    dialogRef.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') onCloseRef.current();
      if (event.key !== 'Tab') return;
      const focusable = dialogRef.current?.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])');
      if (!focusable?.length) { event.preventDefault(); dialogRef.current?.focus(); return; }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === dialogRef.current)) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      else if (!dialogRef.current?.contains(document.activeElement)) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => { document.removeEventListener('keydown', handleKeyDown); document.body.style.overflow = previousOverflow; previousFocus?.focus?.(); };
  }, [isOpen]);

  if (!isOpen) return null;

  const now = nowProp instanceof Date ? nowProp : new Date();
  const isCheckedIn = Boolean(bookingDetail?.DaCheckIn);
  const checkInTime = bookingDetail?.ThoiGianCheckIn ? formatDateTime(bookingDetail.ThoiGianCheckIn) : null;
  const qrPayload = bookingDetail?.QRPayload;

  const detailShowtimeStart = bookingDetail ? getShowtimeStartFromBooking(bookingDetail) : null;
  const detailRefundReq = bookingDetail
    ? getLatestRefundForBooking(refundRequests, bookingDetail.MaPhieuDat)
    : null;
  const isRejectedRefund = detailRefundReq?.TrangThai === 'TU_CHOI';
  const isPendingRefundBooking = bookingDetail?.TrangThai === 'CHO_HOAN_TIEN';

  // Sau khi check-in, quá hạn 60 phút, hoặc đang có yêu cầu hoàn tiền mở/đã duyệt thì không cho gửi yêu cầu mới.
  const detailCanCancel = canRequestBookingRefund(bookingDetail, detailRefundReq, detailShowtimeStart, now);
  const detailRefundExpired = isRefundWindowClosed(bookingDetail, detailRefundReq, detailShowtimeStart, now);
  const canResumePending = isResumablePendingBooking(bookingDetail, now, detailShowtimeStart);
  const canCancelPending = canCancelPendingBooking(bookingDetail, now, detailShowtimeStart);
  const pendingShowtimeStarted = isPendingShowtimeStarted(bookingDetail, detailShowtimeStart, now);
  const pendingClosingSoon = isPendingBookingClosingSoon(bookingDetail, now, detailShowtimeStart);
  const pendingExpired = isPendingBookingExpired(bookingDetail, now);
  const isLatePaymentRefund = isLatePaymentRefundBooking(bookingDetail, detailRefundReq);
  const isLateRefundCompleted = isLatePaymentRefund && detailRefundReq?.TrangThai === 'DA_HOAN';
  const isResuming = resumingBookingId === bookingDetail?.MaPhieuDat;

  const tickets = bookingDetail?.ChiTietDatVes || [];
  const showtime = tickets[0]?.SuatChieu;

  return (
    <div className="fixed inset-0 z-100 flex items-center justify-center overflow-y-auto bg-black/60 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="booking-detail-title" tabIndex={-1} className="relative max-h-[calc(100dvh-2rem)] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-6 text-neutral-900 shadow-2xl outline-none sm:p-8">
        <button type="button" onClick={onClose} title="Đóng" aria-label="Đóng chi tiết đặt vé" className="absolute right-4 top-4 rounded-lg p-2 text-neutral-600 hover:bg-neutral-100"><X size={20} /></button>
        {detailLoading || !bookingDetail ? (
          <div className="py-20 text-center text-sm text-neutral-600">Đang tải chi tiết đặt vé…</div>
        ) : (
          <>
            <header className="border-b border-neutral-200 pb-5 pr-10">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-semibold text-red-700">Chi tiết đặt vé</p>
                {isCheckedIn ? (
                  <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 border border-emerald-200">
                    Đã soát vé {checkInTime ? `· ${checkInTime}` : ''}
                  </span>
                ) : (
                  <span className="inline-flex items-center rounded-full bg-neutral-100 px-2.5 py-0.5 text-xs font-medium text-neutral-600 border border-neutral-200">
                    Chưa soát vé
                  </span>
                )}
              </div>
              <h2 id="booking-detail-title" className="mt-1 text-2xl font-bold">{showtime?.Phim?.TenPhim || 'Thông tin vé'}</h2>
              <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm text-neutral-600">
                <span>Ngày: {showtime?.NgayChieu ? formatShowtimeDate(showtime.NgayChieu) : 'Chưa có thông tin'}</span>
                <span>Giờ: {formatShowtimeTime(showtime?.GioChieu)}</span>
                <span>Phòng: {showtime?.PhongChieu?.TenPhong || 'Chưa có thông tin'}</span>
              </div>
            </header>

            <div className="mt-6 grid gap-6 md:grid-cols-[1.2fr_.8fr]">
              {/* Plain Seat List */}
              <div>
                <h3 className="mb-3 font-semibold">Danh sách ghế ({tickets.length})</h3>
                {tickets.length ? (
                  <div className="space-y-3">
                    {tickets.map((ticket) => (
                      <article key={ticket.MaChiTietDat || ticket.Ghe?.TenGhe} className="flex flex-col gap-2 rounded-xl border border-neutral-200 p-4">
                        <div className="flex min-w-0 items-center justify-between gap-3">
                          <strong className="min-w-0 break-words text-base font-bold">Ghế {ticket.Ghe?.TenGhe || 'Chưa rõ'}</strong>
                          <strong className="shrink-0 text-red-700 font-semibold">{formatVND(ticket.GiaVe)}</strong>
                        </div>
                        <div className="flex items-center justify-between text-sm text-neutral-600">
                          <span>{Number(ticket.Ghe?.SucChua || ticket.SucChua || 1) > 1 ? `${ticket.Ghe?.SucChua || ticket.SucChua} người / ghế đôi` : 'Ghế đơn (1 người)'}</span>
                          <span className="text-xs text-neutral-400 font-mono">Mã vé: {ticket.MaChiTietDat || '--'}</span>
                        </div>
                      </article>
                    ))}
                  </div>
                ) : (
                  <p className="rounded-xl bg-neutral-100 p-4 text-sm">Chưa có chi tiết ghế đặt.</p>
                )}
              </div>

              {/* Invoice & Single Booking QR */}
              <aside className="rounded-xl border border-neutral-200 p-4 flex flex-col gap-5">
                {/* Booking QR Code - rendered only when backend provides QRPayload */}
                {qrPayload && !isPendingRefundBooking ? (
                  <div className="flex flex-col items-center rounded-xl bg-neutral-50 p-4 border border-neutral-200 text-center">
                    <QRCodeSVG
                      value={qrPayload}
                      size={150}
                      level="M"
                      title="Mã QR soát vé vào rạp"
                      className="rounded bg-white p-2 border border-neutral-200 shadow-sm"
                    />
                    <div className="mt-3 w-full">
                      <p className="text-xs font-semibold uppercase tracking-wider text-neutral-500">Mã QR soát vé</p>
                      <div className="mt-1 flex items-center justify-center gap-1.5">
                        <code className="max-w-[180px] truncate text-xs font-mono text-neutral-700 bg-white px-2 py-0.5 rounded border border-neutral-200" title={qrPayload}>
                          {qrPayload}
                        </code>
                        <button
                          type="button"
                          title="Sao chép mã QR"
                          aria-label="Sao chép mã QR"
                          onClick={() => onCopyTicketId?.(qrPayload)}
                          className="rounded p-1 hover:bg-neutral-200 text-neutral-600 transition-colors"
                        >
                          {copiedTicketId === qrPayload ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                        </button>
                      </div>
                    </div>
                  </div>
                ) : isPendingRefundBooking ? (
                  <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-800">
                    <Lock size={15} className="mt-0.5 shrink-0 text-amber-600" />
                    <p>Mã QR tạm khóa trong lúc chờ quản trị viên duyệt yêu cầu hoàn tiền.</p>
                  </div>
                ) : null}

                <div>
                  <h3 className="font-semibold">Thông tin hóa đơn</h3>
                  <dl className="mt-3 space-y-2.5 text-sm">
                    <div>
                      <dt className="text-neutral-500">Mã đặt vé</dt>
                      <dd className="mt-0.5 break-all font-mono font-medium">{bookingDetail.MaPhieuDat}</dd>
                    </div>
                    <div>
                      <dt className="text-neutral-500">Ngày lập phiếu</dt>
                      <dd className="mt-0.5">{formatDateTime(bookingDetail.NgayTao)}</dd>
                    </div>
                    <div>
                      <dt className="text-neutral-500">Trạng thái đặt vé</dt>
                      <dd className="mt-0.5">{getBookingStatusLabel(bookingDetail.TrangThai).text}</dd>
                    </div>
                    <div>
                      <dt className="text-neutral-500">Trạng thái soát vé</dt>
                      <dd className="mt-0.5">
                        {isCheckedIn ? (
                          <span className="font-semibold text-emerald-700">Đã check-in ({checkInTime || 'Vừa xong'})</span>
                        ) : (
                          <span className="text-neutral-600">Chưa soát vé</span>
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-neutral-500">Tổng tiền</dt>
                      <dd className="mt-0.5 text-lg font-bold text-red-700">{formatVND(bookingDetail.TongTien)}</dd>
                    </div>
                  </dl>
                </div>

                <div className="border-t border-neutral-200 pt-4">
                  <h4 className="font-semibold text-sm">Giao dịch</h4>
                  {bookingDetail.GiaoDichs?.length ? (
                    bookingDetail.GiaoDichs.map((tx) => (
                      <div key={tx.MaGiaoDich} className="mt-2 text-sm">
                        <p>{tx.PhuongThuc?.toUpperCase() || 'Thanh toán'} · {getTransactionStatusLabel(tx.TrangThai).text}</p>
                        <p className="text-neutral-500 text-xs">{formatDateTime(tx.NgayGiaoDich)}</p>
                      </div>
                    ))
                  ) : (
                    <p className="mt-1 text-sm text-neutral-500">Chưa có thông tin giao dịch.</p>
                  )}
                </div>

                {detailRefundReq && (
                  <div className="border-t border-neutral-200 pt-4 text-sm">
                    <h4 className="font-semibold">Hoàn tiền</h4>
                    <p className="mt-1">{getRefundStatusLabel(detailRefundReq.TrangThai).text} · {formatVND(detailRefundReq.SoTienHoan)}</p>
                    <p className="mt-0.5 text-neutral-500 text-xs">{detailRefundReq.LyDo || 'Không có lý do'}</p>
                    {isRejectedRefund && detailRefundReq.LyDoTuChoi && (
                      <div className="mt-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                        <strong className="font-semibold">Lý do từ chối:</strong> {detailRefundReq.LyDoTuChoi}
                      </div>
                    )}
                  </div>
                )}
              </aside>
            </div>

            {(detailCanCancel || detailRefundExpired || canResumePending || canCancelPending || pendingShowtimeStarted || pendingClosingSoon || pendingExpired || isLatePaymentRefund || (isCheckedIn && bookingDetail?.TrangThai === 'DA_THANH_TOAN')) && (
              <footer className="mt-6 flex flex-wrap items-center justify-end gap-3 border-t border-neutral-200 pt-5">
                {(canResumePending || canCancelPending) && (
                  <>
                    {bookingDetail?.HetHanLuc && (
                      <p className="mr-auto text-xs font-medium text-amber-700">
                        Hạn giữ ghế: {formatDateTime(bookingDetail.HetHanLuc)}
                      </p>
                    )}
                    {canCancelPending && (
                      <button
                        type="button"
                        disabled={isResuming}
                        onClick={() => onCancelPendingBooking?.(bookingDetail.MaPhieuDat)}
                        className="rounded-xl border border-rose-200 bg-rose-50 px-5 py-3 text-sm font-semibold text-rose-700 transition-colors hover:bg-rose-100 disabled:opacity-60"
                      >
                        <X size={15} className="mr-2 inline" />Hủy đơn chờ
                      </button>
                    )}
                    {canResumePending && (
                      <button
                        type="button"
                        disabled={isResuming}
                        onClick={() => onResumePayment?.(bookingDetail)}
                        className="rounded-xl bg-red-600 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-60"
                      >
                        <CreditCard size={15} className="mr-2 inline" />
                        {isResuming ? 'Đang mở...' : 'Tiếp tục thanh toán'}
                      </button>
                    )}
                  </>
                )}
                {pendingShowtimeStarted && !isLatePaymentRefund && (
                  <p className="text-xs font-medium text-rose-700">
                    Suất chiếu đã bắt đầu, không thể tiếp tục thanh toán.
                  </p>
                )}
                {!canResumePending && pendingClosingSoon && !isLatePaymentRefund && (
                  <p className="text-xs font-medium text-amber-700">
                    Thời gian giữ ghế sắp kết thúc, không thể mở lại giao dịch thanh toán mới.
                  </p>
                )}
                {!canResumePending && pendingExpired && !pendingShowtimeStarted && !isLatePaymentRefund && (
                  <p className="text-xs font-medium text-rose-700">
                    Đơn đặt vé đã hết hạn giữ ghế, không thể tiếp tục thanh toán.
                  </p>
                )}
                {isLatePaymentRefund && (
                  <div className="flex w-full flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
                    <span>
                      {isLateRefundCompleted
                        ? 'Hệ thống đã hoàn tiền cho khoản thanh toán phát sinh sau khi hết hạn giữ ghế.'
                        : 'Đã ghi nhận thanh toán sau khi hết hạn giữ ghế và đang xử lý hoàn tiền.'}
                    </span>
                    {onViewRefunds && (
                      <button
                        type="button"
                        onClick={onViewRefunds}
                        className="font-semibold underline hover:text-amber-950"
                      >
                        Xem yêu cầu hoàn tiền
                      </button>
                    )}
                  </div>
                )}
                {detailCanCancel && (
                  <button
                    type="button"
                    onClick={() => onCancelBooking(bookingDetail.MaPhieuDat)}
                    className={`rounded-xl px-5 py-3 text-sm font-semibold text-white transition-colors ${
                      isRejectedRefund ? 'bg-amber-600 hover:bg-amber-700' : 'bg-red-700 hover:bg-red-800'
                    }`}
                  >
                    {isRejectedRefund ? (
                      <>
                        <RotateCcw size={15} className="mr-2 inline" />Gửi lại yêu cầu hoàn tiền
                      </>
                    ) : (
                      <>
                        <X size={15} className="mr-2 inline" />Hủy vé &amp; hoàn tiền
                      </>
                    )}
                  </button>
                )}
                {!detailCanCancel && detailRefundExpired && (
                  <p className="text-xs font-medium text-amber-700">
                    Đã quá hạn gửi yêu cầu hoàn tiền ({REFUND_CUTOFF_MINUTES} phút trước giờ chiếu).
                  </p>
                )}
                {!detailCanCancel && isCheckedIn && bookingDetail?.TrangThai === 'DA_THANH_TOAN' && (
                  <p className="text-xs font-medium text-neutral-500">
                    Vé đã soát nên không thể gửi yêu cầu hoàn tiền.
                  </p>
                )}
              </footer>
            )}
          </>
        )}
      </section>
    </div>
  );
};

export default BookingDetailModal;
