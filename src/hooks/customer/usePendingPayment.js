import { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { getPaymentGateways, createPayOSPayment, createVNPayPayment } from '../../api/paymentApi';
import { cancelBooking } from '../../api/refundApi';
import { paymentAvailability, validatePayOSOrder } from '../../utils/checkout';
import { hostedPreview } from '../../utils/hostedPreview';
import { getPaymentErrorMessage, getRemainingSeconds } from '../../utils/paymentFlowHelper';
import { isResumablePendingBooking } from '../../utils/refundLifecycleHelper';
import { getShowtimeStartFromBooking } from '../../utils/showtimeHelper';
import { usePayOSOrder } from './useCheckout';

const preferredGateway = (booking, available) => {
  const transactions = [...(booking.GiaoDichs || [])].sort((a, b) =>
    new Date(b.NgayGiaoDich || 0) - new Date(a.NgayGiaoDich || 0));
  const previous = transactions[0]?.PhuongThuc?.toUpperCase();
  return [previous, 'PAYOS', 'VNPAY'].find(name => available[name] === true);
};

// Recovery always reuses the customer's pending booking. Never create another
// booking, fall back to a simulated charge, or display another order's QR.
export default function usePendingPayment({ refresh, openDetail, closeDetail, showTab, now }) {
  const [resumingBookingId, setResuming] = useState(null);
  const [cancelId, setCancelId] = useState(null);
  const [cancelling, setCancelling] = useState(false);
  const [order, setOrder] = useState(null);
  const current = useRef(null);
  useEffect(() => () => { current.current = null; }, []);

  const viewRefunds = () => {
    closeDetail();
    showTab('refunds');
  };
  const resume = async booking => {
    const id = booking?.MaPhieuDat;
    if (hostedPreview || !id || booking.GiaLap || current.current || order || cancelId) return;
    const valid = () => isResumablePendingBooking(booking, new Date(), getShowtimeStartFromBooking(booking));
    const request = Symbol();
    current.current = request;
    setResuming(id);
    try {
      if (!valid()) throw new Error('Đơn này không còn đủ thời gian thanh toán.');
      const available = paymentAvailability(await getPaymentGateways());
      if (current.current !== request) return;
      if (!valid()) throw new Error('Đơn này không còn đủ thời gian thanh toán.');
      const gateway = preferredGateway(booking, available);
      if (!gateway) throw new Error('Hiện không có cổng thanh toán trực tuyến khả dụng.');
      if (gateway === 'VNPAY') {
        const result = await createVNPayPayment(id);
        if (current.current !== request) return;
        if (!result?.paymentUrl) throw new Error('VNPay không trả về URL thanh toán.');
        window.location.assign(result.paymentUrl);
        return;
      }
      const result = await createPayOSPayment(id);
      if (current.current !== request) return;
      const seconds = getRemainingSeconds(booking.HetHanLuc, Date.now(), 0);
      validatePayOSOrder(result, id, Number(booking.TongTien), seconds);
      closeDetail();
      setOrder({ ...result, heldUntil: booking.HetHanLuc });
    } catch (error) {
      if (current.current !== request) return;
      toast.error(getPaymentErrorMessage(error, 'thanh toán'));
      closeDetail();
      await refresh();
    } finally {
      if (current.current === request) {
        current.current = null;
        setResuming(null);
      }
    }
  };

  const confirmCancel = async () => {
    if (hostedPreview || current.current || !cancelId || order) return;
    const request = Symbol();
    current.current = request;
    setCancelling(true);
    try {
      await cancelBooking(cancelId, {});
      if (current.current !== request) return;
      toast.success('Đã hủy đơn chờ thanh toán và nhả ghế.');
    } catch (error) {
      if (current.current === request) toast.error(error?.message || 'Không thể hủy đơn chờ thanh toán.');
    } finally {
      if (current.current === request) {
        current.current = null;
        setCancelling(false);
        setCancelId(null);
        closeDetail();
        refresh();
      }
    }
  };

  const seconds = getRemainingSeconds(order?.heldUntil, now.getTime(), 0);
  const qr = usePayOSOrder(order, seconds, (status, state) => {
    if (state === 'success') {
      setOrder(null);
      showTab('upcoming');
      openDetail(status.maPhieuDat);
    }
    refresh();
  });
  const closeQr = () => {
    setOrder(null);
    if (qr.state === 'late_payment') viewRefunds();
    refresh();
  };
  return {
    order, qr, closeQr, cancelId, cancelling, confirmCancel,
    dismissCancel: () => { if (!cancelling) setCancelId(null); },
    actions: { resumingBookingId, onResumePayment: resume, onCancelPendingBooking: setCancelId, onViewRefunds: viewRefunds },
  };
}
