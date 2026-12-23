import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { AlertCircle, AlertTriangle, Check, Clock3, Copy, ExternalLink, Loader2, ShieldCheck, X } from 'lucide-react';
import toast from 'react-hot-toast';

import { getPayOSPaymentStatus } from '../../api/paymentApi';
import { formatVND } from '../../utils/formatHelper';
import { classifyPaymentStatus, getRemainingSeconds, normalizeTimestampMs } from '../../utils/paymentFlowHelper';

const isImageUrl = (value) => typeof value === 'string' && /^(https?:\/\/|data:image\/)/.test(value);
const isBase64Image = (value) => typeof value === 'string' && value.length > 100 && /^[A-Za-z0-9+/]+={0,2}$/.test(value);

const PayOSModal = ({
  isOpen,
  onClose,
  maGiaoDich,
  qrCode,
  checkoutUrl,
  orderCode,
  amount,
  expiresAt,
  onSuccess,
  onPaymentConfirmed,
  onLatePaymentExit,
  onCancel,
  onTimeout,
}) => {
  const navigate = useNavigate();
  const [copied, setCopied] = useState(false);
  const hasValidExpiresAt = normalizeTimestampMs(expiresAt) !== null;
  const [timeLeft, setTimeLeft] = useState(() => getRemainingSeconds(expiresAt));
  const [modalState, setModalState] = useState(() => (qrCode || checkoutUrl ? 'pending' : 'loading'));
  const mountedRef = useRef(true);
  const timeLeftRef = useRef(timeLeft);
  const timeoutHandledRef = useRef(false);
  const terminalRef = useRef(false);
  const pendingTimersRef = useRef([]);
  const onSuccessRef = useRef(onSuccess);
  const onPaymentConfirmedRef = useRef(onPaymentConfirmed);
  const onLatePaymentExitRef = useRef(onLatePaymentExit);
  const onTimeoutRef = useRef(onTimeout);
  const onCloseRef = useRef(onClose);
  const onCancelRef = useRef(onCancel);

  useEffect(() => { timeLeftRef.current = timeLeft; }, [timeLeft]);
  useEffect(() => { onSuccessRef.current = onSuccess; }, [onSuccess]);
  useEffect(() => { onPaymentConfirmedRef.current = onPaymentConfirmed; }, [onPaymentConfirmed]);
  useEffect(() => { onLatePaymentExitRef.current = onLatePaymentExit; }, [onLatePaymentExit]);
  useEffect(() => { onTimeoutRef.current = onTimeout; }, [onTimeout]);
  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);
  useEffect(() => { onCancelRef.current = onCancel; }, [onCancel]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      pendingTimersRef.current.forEach((id) => window.clearTimeout(id));
      pendingTimersRef.current = [];
    };
  }, []);

  const scheduleTimeout = useCallback((fn, delayMs) => {
    const id = window.setTimeout(() => {
      pendingTimersRef.current = pendingTimersRef.current.filter((item) => item !== id);
      if (mountedRef.current) fn();
    }, delayMs);
    pendingTimersRef.current.push(id);
    return id;
  }, []);

  const handleTimeout = useCallback(() => {
    if (timeoutHandledRef.current || terminalRef.current) return;
    timeoutHandledRef.current = true;
    terminalRef.current = true;
    setModalState('failed');
    toast.error('Giao dịch thanh toán đã hết hạn giữ ghế.');
    scheduleTimeout(() => onTimeoutRef.current?.(), 1200);
  }, [scheduleTimeout]);

  useEffect(() => {
    if (!isOpen || modalState !== 'pending') return undefined;
    const timer = window.setInterval(() => {
      if (hasValidExpiresAt) {
        const next = getRemainingSeconds(expiresAt);
        setTimeLeft(next);
        if (next === 0) {
          window.clearInterval(timer);
          handleTimeout();
        }
        return;
      }

      const next = Math.max(0, timeLeftRef.current - 1);
      timeLeftRef.current = next;
      setTimeLeft(next);
      if (next === 0) {
        window.clearInterval(timer);
        handleTimeout();
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [expiresAt, hasValidExpiresAt, handleTimeout, isOpen, modalState]);

  useEffect(() => {
    if (!isOpen || !maGiaoDich || modalState !== 'pending') return undefined;
    let cancelled = false;
    let pollTimer;

    const checkStatus = async () => {
      if (cancelled || terminalRef.current) return;
      try {
        const response = await getPayOSPaymentStatus(maGiaoDich);
        if (cancelled || !mountedRef.current || terminalRef.current) return;
        const outcome = classifyPaymentStatus(response);

        if (outcome === 'success') {
          terminalRef.current = true;
          window.clearInterval(pollTimer);
          // Dừng hold timer ngay trước delay 1s để tránh hủy ghế trên đơn đã thanh toán.
          onPaymentConfirmedRef.current?.();
          setModalState('success');
          toast.success('Thanh toán thành công!');
          scheduleTimeout(() => onSuccessRef.current?.(response), 1000);
        } else if (outcome === 'late_payment') {
          terminalRef.current = true;
          window.clearInterval(pollTimer);
          onLatePaymentExitRef.current?.();
          setModalState('late_payment');
        } else if (outcome === 'failed') {
          terminalRef.current = true;
          window.clearInterval(pollTimer);
          setModalState('failed');
          toast.error('Giao dịch đã bị hủy hoặc thất bại.');
        }
      } catch {
        // Lỗi mạng tạm thời sẽ được thử lại ở lần kiểm tra tiếp theo.
      }
    };

    checkStatus();
    pollTimer = window.setInterval(checkStatus, 3000);
    return () => {
      cancelled = true;
      window.clearInterval(pollTimer);
    };
  }, [isOpen, maGiaoDich, modalState, scheduleTimeout]);

  if (!isOpen) return null;

  const closeModal = () => (onCloseRef.current || onCancelRef.current)?.();
  const canClose = modalState === 'pending' || modalState === 'failed' || modalState === 'late_payment';
  const minutes = Math.floor(timeLeft / 60).toString().padStart(2, '0');
  const seconds = (timeLeft % 60).toString().padStart(2, '0');

  const handleViewRefunds = () => {
    onLatePaymentExitRef.current?.();
    closeModal();
    navigate('/profile', { state: { activeTab: 'refunds' } });
  };

  const copyOrderCode = async () => {
    if (!orderCode) return;
    await navigator.clipboard.writeText(String(orderCode));
    setCopied(true);
    toast.success('Đã sao chép mã đơn hàng.');
    window.setTimeout(() => mountedRef.current && setCopied(false), 1800);
  };

  const renderQr = () => {
    if (isImageUrl(qrCode)) return <img src={qrCode} alt="Mã QR PayOS" className="size-full object-contain" />;
    if (isBase64Image(qrCode)) return <img src={`data:image/png;base64,${qrCode}`} alt="Mã QR PayOS" className="size-full object-contain" />;
    const qrValue = typeof qrCode === 'string' && qrCode ? qrCode : checkoutUrl;
    if (qrValue) return <QRCodeSVG value={qrValue} size={240} className="size-full" bgColor="#ffffff" fgColor="#171717" level="M" />;
    return <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-red-600"><AlertCircle size={28} /><span className="text-xs font-bold">Không nhận được dữ liệu QR.</span></div>;
  };

  return createPortal(
    <div className="fixed inset-0 z-[9999] grid place-items-center overflow-y-auto bg-neutral-950/70 p-4 backdrop-blur-sm">
      <button type="button" aria-label="Đóng thanh toán" className="absolute inset-0 cursor-default" onClick={canClose ? closeModal : undefined} />

      <section className="relative z-10 w-full max-w-2xl overflow-hidden rounded-[30px] bg-[#f7f5f4] text-left shadow-[0_40px_100px_rgba(0,0,0,.38)] ring-1 ring-white/10">
        <header className="flex items-start justify-between gap-4 bg-neutral-950 px-6 py-5 text-white sm:px-8">
          <div><span className="inline-flex items-center gap-2 text-[10px] font-black uppercase tracking-[.18em] text-blue-400"><ShieldCheck size={14} /> PayOS</span><h2 className="mt-2 text-2xl font-extrabold tracking-[-.03em]">Thanh toán bằng mã QR</h2></div>
          {canClose && <button type="button" onClick={closeModal} className="grid size-9 place-items-center rounded-xl bg-white/10 text-neutral-300 transition hover:bg-white/15 hover:text-white"><X size={18} /></button>}
        </header>

        {modalState === 'loading' && (
          <div className="grid min-h-80 place-items-center p-8 text-center"><div><Loader2 className="mx-auto animate-spin text-blue-600" size={34} /><strong className="mt-4 block text-lg text-neutral-950">Đang tạo giao dịch</strong><p className="mt-1 text-xs text-neutral-500">Thông tin QR sẽ xuất hiện trong giây lát.</p></div></div>
        )}

        {modalState === 'success' && (
          <div className="grid min-h-80 place-items-center p-8 text-center"><div><span className="mx-auto grid size-16 place-items-center rounded-2xl bg-emerald-100 text-emerald-700"><Check size={30} strokeWidth={3} /></span><strong className="mt-5 block text-xl text-neutral-950">Đã nhận thanh toán</strong><p className="mt-2 text-sm text-neutral-500">NexCinema đang phát hành vé điện tử của bạn.</p><Loader2 className="mx-auto mt-5 animate-spin text-neutral-400" size={18} /></div></div>
        )}

        {modalState === 'late_payment' && (
          <div className="grid min-h-80 place-items-center p-8 text-center">
            <div className="max-w-md">
              <span className="mx-auto grid size-16 place-items-center rounded-2xl bg-amber-100 text-amber-700"><AlertTriangle size={30} /></span>
              <strong className="mt-5 block text-xl text-neutral-950">Đã nhận thanh toán sau thời hạn giữ ghế</strong>
              <p className="mt-2 text-sm leading-relaxed text-neutral-600">
                Tiền của bạn đã được ghi nhận nhưng thời gian giữ ghế đã hết. Hệ thống đã tự động tạo yêu cầu hoàn tiền cho bạn.
              </p>
              <div className="mt-6 flex flex-col justify-center gap-2.5 sm:flex-row">
                <button type="button" onClick={handleViewRefunds} className="rounded-xl bg-(--client-primary) px-5 py-3 text-xs font-bold text-white transition hover:bg-(--client-primary-hover)">
                  Xem yêu cầu hoàn tiền
                </button>
                <button type="button" onClick={closeModal} className="rounded-xl border border-neutral-300 bg-white px-5 py-3 text-xs font-bold text-neutral-700 transition hover:bg-neutral-100">
                  Đóng
                </button>
              </div>
            </div>
          </div>
        )}

        {modalState === 'failed' && (
          <div className="grid min-h-80 place-items-center p-8 text-center"><div><span className="mx-auto grid size-16 place-items-center rounded-2xl bg-red-100 text-red-700"><AlertCircle size={30} /></span><strong className="mt-5 block text-xl text-neutral-950">Giao dịch chưa hoàn tất</strong><p className="mt-2 text-sm text-neutral-500">Phiên thanh toán đã hết hạn hoặc bị hủy.</p><button type="button" onClick={closeModal} className="mt-6 rounded-xl bg-neutral-950 px-5 py-3 text-xs font-bold text-white">Quay lại thanh toán</button></div></div>
        )}

        {modalState === 'pending' && (
          <div className="grid gap-6 p-5 sm:grid-cols-[260px_1fr] sm:p-7">
            <div>
              <div className="aspect-square rounded-3xl bg-white p-4 shadow-[0_15px_40px_rgba(23,23,23,.08)] ring-1 ring-black/5">{renderQr()}</div>
              <div className="mt-3 flex items-center justify-between rounded-2xl bg-white px-4 py-3 ring-1 ring-black/5"><span className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-neutral-500"><Clock3 size={14} className="text-red-500" /> Còn lại</span><strong className="font-mono text-base text-neutral-950">{minutes}:{seconds}</strong></div>
            </div>

            <div className="flex flex-col">
              <p className="text-[10px] font-black uppercase tracking-[.18em] text-neutral-400">Tổng thanh toán</p>
              <strong className="mt-1 text-3xl font-black tracking-tight text-neutral-950">{formatVND(amount)}</strong>

              <div className="mt-6 rounded-2xl bg-white p-4 ring-1 ring-black/5">
                <small className="text-[9px] font-bold uppercase tracking-wider text-neutral-400">Mã đơn hàng</small>
                <div className="mt-1 flex items-center justify-between gap-3"><span className="truncate font-mono text-sm font-bold text-neutral-950">{orderCode || 'Đang cập nhật'}</span><button type="button" onClick={copyOrderCode} className="grid size-8 shrink-0 place-items-center rounded-lg bg-neutral-100 text-neutral-600 hover:bg-neutral-200">{copied ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}</button></div>
              </div>

              <ol className="mt-5 space-y-3 text-xs leading-relaxed text-neutral-600">
                <li><strong className="mr-2 text-neutral-950">01</strong>Mở ứng dụng ngân hàng hỗ trợ VietQR.</li>
                <li><strong className="mr-2 text-neutral-950">02</strong>Quét mã và kiểm tra đúng số tiền.</li>
                <li><strong className="mr-2 text-neutral-950">03</strong>Giữ trang này mở; vé sẽ tự xác nhận.</li>
              </ol>

              <div className="mt-auto pt-6">
                <a href={checkoutUrl} target="_blank" rel="noopener noreferrer" className="flex min-h-12 items-center justify-between rounded-xl bg-blue-600 pl-4 pr-2 text-xs font-extrabold text-white transition hover:bg-blue-700">Mở trang PayOS <span className="grid size-8 place-items-center rounded-lg bg-white/15"><ExternalLink size={14} /></span></a>
                <p className="mt-3 flex items-center justify-center gap-2 text-[10px] font-medium text-neutral-400"><Loader2 size={12} className="animate-spin" /> Đang tự động kiểm tra giao dịch</p>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>,
    document.body,
  );
};

export default PayOSModal;
