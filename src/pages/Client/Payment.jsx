import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, ChevronLeft, Clock3, CreditCard, Landmark, LockKeyhole, ShieldCheck, RefreshCw } from 'lucide-react';
import toast from 'react-hot-toast';
import { Link } from 'react-router-dom';
import { checkoutAttempt, validatePayOSOrder } from '../../utils/checkout';
import { extractApiErrorMessage, getErrorStatusCode, getPaymentErrorMessage, isPaymentTtlSufficient } from '../../utils/paymentFlowHelper';

import { realCheckout, simulatedCheckout } from '../../api/bookingApi';
import { getBookingDetail } from '../../api/bookingHistoryApi';
import { createPayOSPayment, createVNPayPayment } from '../../api/paymentApi';
import ReviewTicket from '../../components/payment/ReviewTicket';
import PayOSModal from '../../components/payment/PayOSModal';
import { usePayOSOrder, usePaymentMethods } from '../../hooks/customer/useCheckout';
import { formatVND } from '../../utils/formatHelper';
import { hostedPreview } from '../../utils/hostedPreview';

// An explicit local-only QA action uses the existing server-side simulator.
// Vite removes this path from production builds. Only the server can issue a ticket.
const allowSimulation = import.meta.env.DEV && import.meta.env.VITE_LOCAL_TICKET_DEMO === 'true';
const paymentOptions = [
  {
    id: 'VNPAY',
    label: 'VNPay Sandbox',
    description: 'Thẻ ATM nội địa và OTP thử nghiệm',
    badge: 'Khuyên dùng',
    icon: CreditCard,
    iconClass: 'bg-(--client-primary) text-white',
  },
  {
    id: 'PAYOS',
    label: 'PayOS',
    description: 'Quét mã VietQR hoặc mở PayOS',
    icon: Landmark,
    iconClass: 'bg-blue-600 text-white',
  },
];

const Payment = ({
  movie,
  selectedDateId,
  currentSlot,
  selectedSeats,
  amount,
  formatTime,
  timeLeft,
  syncDeadline,
  onSetHoldAutoExpirePaused,
  onClearHold,
  onExitCheckout,
  onBack,
  onPaymentSuccess,
  onCallUpdate,
  maSuatChieu,
  heldSeatIds,
}) => {
  const { methods, method: paymentMethod, select, failed, retry } = usePaymentMethods();
  const submittingRef = useRef(false);
  const checkoutSession = useRef(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showPayOSModal, setShowPayOSModal] = useState(false);
  const [payOSData, setPayOSData] = useState(null);
  const [leaving, setLeaving] = useState(false);
  const available = hostedPreview ? [] : paymentOptions.filter(option => methods?.[option.id]);
  const hasGateway = available.length > 0;
  const demo = allowSimulation && methods && !hasGateway;
  const busy = isSubmitting || leaving;
  const clock = [Math.floor(timeLeft / 60), timeLeft % 60].map(n => String(n).padStart(2, '0')).join(':');
  const goBack = async () => {
    if (busy) return;
    setLeaving(true);
    try { await onBack(); } finally { setLeaving(false); }
  };

  const ensurePendingBooking = async () => {
    const attempt = checkoutAttempt(checkoutSession.current, maSuatChieu, heldSeatIds, amount, paymentMethod);
    checkoutSession.current = attempt;
    if (attempt.booking) return attempt.booking;
    const order = await realCheckout({
      MaSuatChieu: maSuatChieu,
      DanhSachMaGheSuatChieu: heldSeatIds,
      TongTienDuKien: amount,
      PhuongThucThanhToan: paymentMethod,
    }, attempt.idempotencyKey);
    if (!order?.MaPhieuDat || order.TongTien !== amount) {
      throw new Error('Tổng tiền đã thay đổi. Hãy kiểm tra lại ghế trước khi tiếp tục.');
    }
    syncDeadline(order.HetHanLuc);
    attempt.booking = order.MaPhieuDat;
    return attempt.booking;
  };

  const handleConfirmPayment = async () => {
    if (hostedPreview || submittingRef.current || latePaymentDetected || busy || !timeLeft || (!demo && !methods?.[paymentMethod])) return;
    if (resume) {
      setShowPayOSModal(true);
      return;
    }
    if (tooLate) return;
    if (!maSuatChieu) return toast.error('Không tìm thấy thông tin suất chiếu!');
    if (!heldSeatIds?.length) return toast.error('Không tìm thấy danh sách ghế đang giữ!');

    submittingRef.current = true;
    setIsSubmitting(true);
    const providerLabel = demo ? 'thử nghiệm' : paymentMethod === 'VNPAY' ? 'VNPay Sandbox' : 'PayOS';
    const toastId = toast.loading(`Đang khởi tạo giao dịch ${providerLabel}...`);
    try {
      if (demo) {
        const receipt = await simulatedCheckout({
          MaSuatChieu: maSuatChieu, DanhSachMaGheSuatChieu: heldSeatIds, TongTienDuKien: amount,
          PhuongThucThanhToan: 'TIEN_MAT', KetQuaThanhToan: 'THANH_CONG',
        });
        onClearHold?.();
        const detail = await getBookingDetail(receipt.MaPhieuDat).catch(() => null);
        onPaymentSuccess({ ...receipt, ...detail, demo: true });
        toast.dismiss(toastId);
        return;
      }
      const bookingId = await ensurePendingBooking();
      if (paymentMethod === 'VNPAY') {
        const vnpayPayment = await createVNPayPayment(bookingId);
        if (!vnpayPayment?.paymentUrl) throw new Error('VNPay không trả về URL thanh toán.');
        toast.dismiss(toastId);
        onClearHold?.();
        window.location.assign(vnpayPayment.paymentUrl);
        return;
      }

      const payosPaymentRes = await createPayOSPayment(bookingId);
      toast.dismiss(toastId);
      setPayOSData(validatePayOSOrder(payosPaymentRes, bookingId, amount, timeLeft));
      setShowPayOSModal(true);
    } catch (error) {
      if (getErrorStatusCode(error) === 404 || /không còn ở trạng thái chờ|đã hết hạn|đã bị hủy/i.test(extractApiErrorMessage(error))) {
        checkoutSession.current = null;
      }
      toast.error(getPaymentErrorMessage(error, providerLabel));
      toast.dismiss(toastId);
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handlePayOSSettlement = async (statusRes, state) => {
    // Stop automatic release before fetching ticket details or leaving checkout.
    onClearHold?.();
    if (state === 'late_payment') return;
    setShowPayOSModal(false);
    setIsSubmitting(true);
    const toastId = toast.loading('Đang tải chi tiết vé đặt thành công...');
    try {
      const targetPhieuDat = statusRes.maPhieuDat || payOSData?.maPhieuDat;
      const detailData = await getBookingDetail(targetPhieuDat);
      toast.dismiss(toastId);
      onPaymentSuccess(detailData, { MaPhieuDat: targetPhieuDat });
    } catch {
      toast.error('Không thể tải chi tiết mã vé từ máy chủ. Hãy kiểm tra lại trong mục Vé của tôi.');
      toast.dismiss(toastId);
      onPaymentSuccess(null, { MaPhieuDat: statusRes.maPhieuDat || payOSData?.maPhieuDat });
    } finally {
      setIsSubmitting(false);
    }
  };

  const qr = usePayOSOrder(payOSData, timeLeft, handlePayOSSettlement, () => {
    checkoutSession.current = null;
  });
  const latePaymentDetected = qr.state === 'late_payment';
  const resume = Boolean(payOSData && !qr.terminal);
  const tooLate = !demo && !resume && !isPaymentTtlSufficient(timeLeft);
  useEffect(() => {
    onSetHoldAutoExpirePaused?.(resume);
    return () => onSetHoldAutoExpirePaused?.(false);
  }, [resume, onSetHoldAutoExpirePaused]);
  useEffect(() => {
    if (!onCallUpdate || !payOSData || qr.state === 'success') return;
    const status = qr.state === 'late_payment' ? 'Rạp đã nhận tiền nhưng chưa cấp vé. Không chuyển tiền lại. Hãy xem mục Hoàn tiền.' :
      qr.state === 'checking' ? 'QR đã hết hạn. Đang đối soát giao dịch.' :
      qr.state === 'failed' ? 'QR PayOS đã hết hạn hoặc giao dịch thất bại.' :
      qr.state === 'unknown' ? 'Chưa kết nối được. Đừng chuyển tiền lần nữa nếu đã chuyển.' :
      showPayOSModal ? 'Đang hiện QR thanh toán PayOS. Chờ xác nhận. Chưa xuất vé.' : 'Khách vừa thu QR. Đang kiểm tra giao dịch.';
    onCallUpdate('Cập nhật màn hình. ' + status);
  }, [onCallUpdate, payOSData, qr.state, showPayOSModal]);
  if (onCallUpdate && payOSData && showPayOSModal) {
    return <PayOSModal inline order={payOSData} state={qr.state} timeLeft={qr.seconds} onClose={() => setShowPayOSModal(false)} />;
  }
  if (latePaymentDetected && !showPayOSModal) {
    return (
      <section role="alert" className="mx-auto max-w-md rounded-2xl bg-white p-6 text-center shadow-lg">
        <h1 className="text-xl font-bold">Đã nhận tiền, vé chưa được cấp</h1>
        <p className="my-4 text-sm leading-relaxed">Bạn không cần thanh toán lại. Kiểm tra trạng thái hoàn tiền hoặc liên hệ rạp với mã đơn {payOSData.maPhieuDat}.</p>
        <Link className="client-primary-button" to="/profile" state={{ activeTab: 'refunds' }} onClick={onExitCheckout}>
          Xem yêu cầu hoàn tiền
        </Link>
      </section>
    );
  }
  const action = isSubmitting ? 'Đang xử lý…' : demo ? 'Xác nhận vé thử'
    : resume ? 'Mở lại mã QR' : `Thanh toán ${formatVND(amount)}`;
  return (
    <div className="mx-auto w-full max-w-6xl text-left">
      <header className="mb-4 grid grid-cols-[1fr_auto] items-center gap-y-2 sm:mb-6">
        <button type="button" onClick={goBack} disabled={busy}
          className="flex min-h-10 items-center gap-1 justify-self-start text-xs font-semibold text-neutral-700 hover:text-neutral-950">
          <ChevronLeft size={15} /> Quay lại chọn ghế
        </button>
        <div className={`flex items-center gap-1.5 rounded-xl px-2.5 py-2 sm:row-span-2 sm:gap-3 sm:px-4 sm:py-3 ${timeLeft <= 60 ? 'bg-red-50 text-red-800' : 'bg-neutral-950 text-white'}`}>
          <Clock3 size={16} aria-hidden="true" />
          <div className="flex flex-wrap items-center gap-x-2 sm:block">
            <span className="block text-[11px] font-medium">Giữ ghế<span className="hidden sm:inline"> còn lại</span></span>
            <strong role="timer" aria-label="Thời gian giữ ghế còn lại" className="font-mono text-sm font-bold tracking-wide sm:text-lg">{clock}</strong>
          </div>
        </div>
        <h1 className="col-span-2 text-2xl font-extrabold tracking-[-.04em] text-neutral-950 sm:col-span-1 sm:text-4xl">Xác nhận & thanh toán</h1>
        <span role="status" className="sr-only">{timeLeft <= 60 && 'Thời gian giữ chỗ còn dưới một phút.'}</span>
      </header>

      <div className="grid items-start gap-4 sm:gap-6 lg:grid-cols-[minmax(0,1.08fr)_minmax(360px,.92fr)]">
        <ReviewTicket movie={movie} currentSlot={currentSlot} selectedDateId={selectedDateId}
          selectedSeats={selectedSeats} formatTime={formatTime} amount={amount} />
        <section className="rounded-[22px] bg-white p-4 shadow-lg ring-1 ring-black/5 sm:rounded-[28px] sm:p-7 lg:order-1">
          <div className="mb-2 flex items-center justify-between gap-2 sm:mb-5">
            <h2 className="text-base font-extrabold tracking-tight text-neutral-950 min-[370px]:text-lg sm:text-xl">{demo ? 'Thử quy trình nhận vé' : 'Phương thức thanh toán'}</h2>
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-red-50 text-(--client-primary)"><LockKeyhole size={17} /></span>
          </div>
          {failed ? <div>
            <p role="alert" className="text-sm leading-relaxed">Chưa tải được phương thức thanh toán. Bạn có thể thử lại trong thời gian giữ ghế.</p>
            <button type="button" className="client-secondary-button mt-4" onClick={retry}><RefreshCw size={16} /> Thử lại</button>
          </div> : !methods && <p role="status">Đang tải phương thức thanh toán…</p>}
          {hasGateway && <div className="space-y-3">
            {available.map((option) => {
              const active = paymentMethod === option.id;
              const Icon = option.icon;
              return (
                <button
                  type="button"
                  key={option.id}
                  aria-pressed={active}
                  disabled={busy || resume || latePaymentDetected}
                  onClick={() => select(option.id)}
                  className={`group flex w-full items-center gap-3 rounded-2xl p-3 sm:p-4 text-left ring-1 transition-all duration-300 ease-[cubic-bezier(.32,.72,0,1)] ${active ? 'bg-red-50/70 ring-red-200 shadow-[0_12px_28px_rgba(215,25,32,.08)]' : 'bg-neutral-50 ring-neutral-200 hover:-translate-y-0.5 hover:bg-white hover:ring-neutral-300'}`}
                >
                  <span className={`grid size-12 shrink-0 place-items-center rounded-2xl ${option.iconClass}`}><Icon size={21} strokeWidth={1.8} /></span>
                  <span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-2"><strong className="text-sm text-neutral-950 sm:text-base">{option.label}</strong>{option.badge && <em className="rounded-full bg-white px-2 py-1 text-[8px] font-black not-italic uppercase tracking-wider text-(--client-primary) ring-1 ring-red-100">{option.badge}</em>}</span><small className="mt-1 block text-[11px] font-medium text-neutral-600">{option.description}</small></span>
                  <span className={`grid size-6 shrink-0 place-items-center rounded-full border transition ${active ? 'border-(--client-primary) bg-(--client-primary) text-white' : 'border-neutral-300 bg-white text-transparent'}`}><Check size={13} strokeWidth={3} /></span>
                </button>
              );
            })}
          </div>}

          {methods && <div className={`flex items-start gap-2.5 rounded-2xl p-3 text-neutral-700 sm:p-4 ${hasGateway ? 'mt-3 bg-neutral-50 max-[370px]:p-2' : 'bg-stone-100'}`}>
            <ShieldCheck size={18} className="mt-0.5 shrink-0 text-emerald-800" />
            <div className="text-[13px] leading-relaxed sm:text-sm">
              {hostedPreview ? <><strong className="block text-neutral-950">Bản trải nghiệm chỉ giữ chỗ</strong>
                Ghế sẽ tự trả khi hết giờ. Bạn có thể chọn “Quay lại chọn ghế” để trả ngay. NexCinema không thu tiền hay phát hành vé thật.</>
              : demo ? <><strong className="block text-neutral-950">Chế độ thử nghiệm cục bộ</strong>
                Xác nhận sẽ tạo vé thử và đánh dấu ghế đã đặt. Không thu tiền. Vé không có giá trị vào rạp.</>
                : payOSData && qr.state === 'failed' ? <p role="alert">Giao dịch chưa hoàn tất. Nếu đã chuyển tiền, hãy kiểm tra vé hoặc liên hệ rạp trước khi thử lại.</p>
                  : resume ? <p role="status">{qr.state === 'unknown' ? 'Chưa kết nối được. Nex đang kiểm tra lại.' : 'Đang chờ xác nhận từ PayOS.'} Nếu đã chuyển tiền, bạn không cần thanh toán lại.</p>
                    : hasGateway ? paymentMethod === 'VNPAY' ? 'Bạn sẽ chuyển sang trang VNPay để xác nhận.' + (onCallUpdate ? ' Rời trang sẽ kết thúc cuộc gọi.' : '') : 'Quét mã QR và kiểm tra số tiền trước khi chuyển khoản.'
                      : <><strong className="block text-neutral-950">Chưa có phương thức thanh toán khả dụng</strong>
                        Bạn có thể quay lại để trả ghế và thử lại sau.</>}
            </div>
          </div>}

          {hasGateway && tooLate && !latePaymentDetected && !isSubmitting && <p role="alert" className="mt-3 text-sm text-red-800">
            Thời gian giữ ghế sắp hết. Vui lòng quay lại chọn ghế để tiếp tục.
          </p>}
          {(demo || hasGateway) && <button type="button" onClick={handleConfirmPayment}
            disabled={busy || tooLate || !timeLeft || (!demo && !methods[paymentMethod])}
            className="group mt-4 flex min-h-12 w-full items-center justify-between rounded-xl bg-(--client-primary) p-1.5 pl-4 text-sm font-bold text-white hover:bg-(--client-primary-hover) disabled:opacity-60 sm:min-h-14">
            <span>{action}</span>
            <span className="grid size-9 place-items-center rounded-lg bg-white/15"><ArrowRight size={18} /></span>
          </button>}
        </section>
      </div>
      {payOSData && showPayOSModal && <PayOSModal order={payOSData} state={qr.state} timeLeft={qr.seconds}
        onClose={() => setShowPayOSModal(false)} />}
    </div>
  );
};

export default Payment;
