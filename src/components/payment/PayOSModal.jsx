import { useLayoutEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { AlertCircle, Check, Clock3, Copy, ExternalLink, Loader2, ShieldCheck, X } from 'lucide-react';
import BaseModal from '../common/BaseModal';
import { formatVND } from '../../utils/formatHelper';

const PaymentCode = ({ qrCode, checkoutUrl }) => {
  // VietQR text can consist entirely of alphanumeric characters. Only render
  // a supplied image when it has a recognized image format.
  if (typeof qrCode === 'string') {
    const image = /^data:image\/(png|jpeg|webp);base64,/.test(qrCode) ? qrCode
      : qrCode.startsWith('iVBORw0KGgo') ? `data:image/png;base64,${qrCode}` : null;
    if (image) return <img src={image} alt="Mã QR PayOS" className="size-full object-contain" />;
  }
  return <QRCodeSVG value={qrCode || checkoutUrl} size={248} className="size-full"
    title="Mã QR PayOS" role="img" level="M" />;
};

const InlineQR = ({ children, onClose }) => {
  const root = useRef(null);
  useLayoutEffect(() => {
    root.current?.querySelector('button')?.focus();
    root.current?.scrollIntoView({ block: 'start' });
  }, []);
  return <section ref={root} className="call-pay-qr" aria-label="Thanh toán bằng mã QR"
    onKeyDown={event => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
    }}>{children}</section>;
};

const PayOSModal = ({ order, state, timeLeft, onClose, inline = false }) => {
  const Frame = inline ? InlineQR : BaseModal;
  const { qrCode, checkoutUrl, orderCode, amount } = order;
  const [copy, setCopy] = useState('');
  const clock = [Math.floor(timeLeft / 60), timeLeft % 60].map(n => String(n).padStart(2, '0')).join(':');
  const copyOrderCode = async () => {
    try {
      await navigator.clipboard.writeText(String(orderCode));
      setCopy('Đã sao chép mã đơn hàng.');
    } catch {
      setCopy('Chưa sao chép được. Bạn có thể chọn mã và sao chép thủ công.');
    }
  };

  return (
    <Frame native isOpen ariaLabel="Thanh toán bằng mã QR" panelClassName="payment-dialog" onClose={onClose}>
      <header className="sticky top-0 z-10 flex items-center justify-between gap-2 bg-neutral-950 p-4 text-white sm:px-7">
        <div>
          <span className="flex items-center gap-2 text-xs font-semibold text-blue-300"><ShieldCheck size={15} /> PayOS</span>
          <h2 className="mt-1 text-[15px] font-bold tracking-tight min-[370px]:text-lg sm:text-2xl">Thanh toán bằng mã QR</h2>
        </div>
        <button type="button" aria-label="Đóng thanh toán" onClick={onClose}
          className="grid size-10 shrink-0 place-items-center rounded-full bg-white/10 hover:bg-white/20"><X size={19} /></button>
      </header>
      {state === 'checking' ? (
        <p className="p-6 text-center" role="status">Mã QR đã hết hạn. Đang kiểm tra giao dịch lần cuối…</p>
      ) : state === 'late_payment' ? (
        <div className="p-6 text-center" role="alert">
          <h3 className="text-lg font-bold">Đã nhận tiền, vé chưa được cấp</h3>
          <p className="mt-2 text-sm">Bạn không cần thanh toán lại. Hãy kiểm tra trạng thái hoàn tiền.</p>
          <button type="button" className="client-secondary-button mt-5" onClick={onClose}>Xem thông tin đơn hàng</button>
        </div>
      ) : state === 'failed' ? (
        <div className="p-6 text-center" role="alert">
          <AlertCircle className="mx-auto text-red-700" size={28} />
          <h3 className="mt-4 text-lg font-bold">Giao dịch chưa hoàn tất</h3>
          <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed">Mã QR này đã hết hạn hoặc không còn hiệu lực. Nếu đã chuyển tiền, hãy kiểm tra vé hoặc liên hệ rạp trước khi thử lại.</p>
          <button type="button" className="client-secondary-button mt-5" onClick={onClose}>Quay lại đơn hàng</button>
        </div>
      ) : (
        <div className="grid gap-3 p-4 sm:grid-cols-[248px_minmax(0,1fr)] sm:gap-6 sm:p-6">
          <div>
            <div className="mx-auto aspect-square max-w-48 min-[370px]:max-w-56 rounded-2xl bg-white p-4 ring-1 ring-black/10 sm:max-w-none">
              <PaymentCode qrCode={qrCode} checkoutUrl={checkoutUrl} />
            </div>
            <div className="mt-3 flex items-center justify-center gap-2 text-sm text-neutral-700">
              <Clock3 size={16} /> Còn lại <strong role="timer" aria-label="Thời gian mã QR còn hiệu lực" className="font-mono text-base">{clock}</strong>
            </div>
          </div>
          <div className="flex min-w-0 flex-col gap-3">
            <div>
              <p className="text-xs font-semibold text-neutral-700">Tổng thanh toán</p>
              <strong className="mt-1 block text-2xl font-black tracking-tight">{formatVND(amount)}</strong>
            </div>
            {orderCode != null && <div>
              <div className="flex items-center justify-between gap-2 rounded-xl bg-stone-100 px-3 py-2">
                <div><span className="block text-[11px] text-neutral-700">Mã đơn hàng</span>
                  <strong className="break-all font-mono text-sm select-all">{orderCode}</strong></div>
                <button type="button" aria-label="Sao chép mã đơn hàng" onClick={copyOrderCode}
                  className="grid size-10 shrink-0 place-items-center rounded-lg bg-white hover:text-(--client-primary)">
                  {copy.startsWith('Đã') ? <Check size={16} /> : <Copy size={16} />}
                </button>
              </div>
              <p role="status" className="text-xs leading-relaxed text-neutral-700">{copy}</p>
            </div>}
            <p className="text-[13px] leading-relaxed">Quét mã bằng ứng dụng ngân hàng hỗ trợ VietQR. Kiểm tra số tiền trước khi chuyển khoản.</p>
            {checkoutUrl && <a href={checkoutUrl} target="_blank" rel="noopener noreferrer"
              className="mt-auto flex min-h-12 items-center justify-between gap-3 rounded-xl bg-blue-700 px-4 text-sm font-bold text-white hover:bg-blue-800">
              Mở trang PayOS <ExternalLink size={16} />
            </a>}
            <p className="flex items-center gap-2 text-xs leading-relaxed text-neutral-700" role="status">
              <Loader2 size={15} className="shrink-0 animate-spin" />
              {state === 'unknown' ? 'Đang kết nối lại. Nếu đã chuyển tiền, bạn không cần thanh toán lại.' : 'Đang chờ xác nhận từ PayOS.'}
            </p>
          </div>
        </div>
      )}
    </Frame>
  );
};

export default PayOSModal;
