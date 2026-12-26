import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Check, CheckCircle, Copy, Info, RefreshCw } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { getBookingDetail } from '../../api/bookingHistoryApi';
import SaveTicket from '../../components/Client/SaveTicket';
import TicketCalendar, { CalendarInvitationHint } from '../../components/Client/TicketCalendar';
import ReviewTicket from '../../components/payment/ReviewTicket';
import { formatVND } from '../../utils/formatHelper';
import { formatShowtimeTime } from '../../utils/showtimeHelper';
import { seatOrder } from '../../utils/checkout';

const TicketConfirmation = ({
  movie, selectedDateId, currentSlot, selectedSeats = [], formatTime = formatShowtimeTime, onHome, bookingResult,
}) => {
  const navigate = useNavigate();
  const title = useRef(null);
  const [booking, setBooking] = useState(bookingResult);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState('');
  const [copied, setCopied] = useState(false);
  const paid = booking?.TrangThai === 'DA_THANH_TOAN';
  const demo = booking?.demo || booking?.GiaLap;
  const qr = paid && booking.QRPayload;
  const tickets = [...(booking?.ChiTietDatVes || [])].sort((a, b) => seatOrder(a.Ghe, b.Ghe));
  const show = tickets[0]?.SuatChieu || currentSlot;
  const seats = tickets.length ? tickets.map(ticket => ticket.Ghe) : selectedSeats;

  useEffect(() => {
    window.scrollTo(0, 0);
    title.current?.focus({ preventScroll: true });
  }, []);

  const refresh = async () => {
    if (loading || !booking?.MaPhieuDat) return;
    setLoading(true);
    setNotice('');
    try {
      const detail = await getBookingDetail(booking.MaPhieuDat);
      setBooking(detail);
      if (!detail.QRPayload) setNotice('Chưa có mã QR. Bạn có thể kiểm tra lại trong mục Vé của tôi.');
    } catch {
      setNotice('Chưa tải được chi tiết vé. Hãy thử lại hoặc mở mục Vé của tôi.');
    } finally { setLoading(false); }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(qr);
      setCopied(true);
      setNotice('Đã sao chép. Hãy giữ mã QR riêng tư.');
    } catch { setNotice('Bạn có thể sao chép mã trong mục Chi tiết vé.'); }
  };

  return (
    <div className="cinema-width mx-auto max-w-4xl py-6 text-left sm:py-10">
      <header className="mb-5 flex items-start gap-3 sm:mb-7">
        {paid ? <CheckCircle size={30} className="mt-0.5 shrink-0 text-emerald-700" />
          : <Info size={30} className="mt-0.5 shrink-0 text-amber-800" />}
        <div>
          <h1 ref={title} tabIndex={-1} className="text-2xl font-extrabold tracking-tight outline-none sm:text-3xl">
            {paid ? 'Đặt vé thành công' : 'Đang cập nhật trạng thái đặt vé'}
          </h1>
          <p className={`mt-1 text-sm leading-relaxed ${demo ? 'font-semibold text-amber-900' : 'text-neutral-600'}`}>
            {demo ? 'Vé thử cục bộ · Không thu tiền · Không dùng để vào rạp'
              : qr ? 'Xuất trình mã QR này cho cả nhóm khi vào rạp.'
                : 'Kiểm tra lại thông tin vé trước khi thanh toán thêm.'}
          </p>
        </div>
      </header>
      <div className="grid overflow-hidden rounded-3xl bg-white shadow-lg ring-1 ring-black/5 md:grid-cols-[minmax(0,1fr)_300px]">
        <ReviewTicket receipt demo={demo} movie={show?.Phim || movie} currentSlot={show}
          selectedDateId={show?.NgayChieu || selectedDateId} selectedSeats={seats} formatTime={formatTime}
          amount={booking?.TongTien} />
        <section aria-label="Mã QR đặt vé" className="flex flex-col items-center justify-center gap-2 p-4 text-center md:p-6">
          {qr ? <>
            <QRCodeSVG value={qr} size={214} marginSize={4} level="M" title="Mã QR soát vé vào rạp"
              role="img" className="h-auto w-full max-w-48 md:max-w-56" />
            <button type="button" onClick={copy} aria-label="Sao chép mã QR đặt vé"
              className="flex min-h-10 items-center gap-2 rounded-full bg-stone-100 px-4 text-sm font-semibold hover:bg-stone-200">
              {copied ? <Check size={16} /> : <Copy size={16} />} {copied ? 'Đã sao chép' : 'Sao chép mã QR'}
            </button>
          </> : <p role="status" className="text-sm text-neutral-700">Chưa nhận được mã QR cho đơn này.</p>}
          {(!qr || !tickets.length) && booking?.MaPhieuDat && (
            <button type="button" className="client-secondary-button" onClick={refresh} disabled={loading}>
              <RefreshCw size={16} /> {loading ? 'Đang tải…' : 'Tải lại chi tiết vé'}
            </button>
          )}
          <p role="status" className="text-xs leading-relaxed text-neutral-600 empty:hidden">{notice}</p>
        </section>
      </div>
      <div className="mt-5 flex flex-wrap items-start gap-2 max-sm:[&>*]:w-full">
        <SaveTicket booking={booking} />
        <TicketCalendar booking={booking} className="client-secondary-button" />
        <button type="button" onClick={() => navigate('/profile', { state: { activeTab: 'upcoming' } })}
          className="client-primary-button sm:ml-auto">Xem vé của tôi <ArrowRight size={17} /></button>
      </div>
      <CalendarInvitationHint booking={booking} />
      <details className="mt-5 border-y border-neutral-200 py-1 text-sm">
        <summary className="cursor-pointer py-3 font-semibold">Chi tiết vé</summary>
        <dl className="grid gap-3 pb-4 text-neutral-700">
          <div><dt>Mã đặt vé</dt><dd className="select-all break-all font-mono">{booking?.MaPhieuDat || 'Đang cập nhật'}</dd></div>
          {qr && <div><dt>Mã QR soát vé</dt><dd className="select-all break-all font-mono">{qr}</dd></div>}
          {tickets.map(ticket => (
            <div key={ticket.MaChiTietDat} className="border-t border-dashed border-neutral-300 pt-3">
              <dt className="font-semibold text-neutral-950">Ghế {ticket.Ghe.TenGhe} · {ticket.Ghe.SucChua || 1} người · {formatVND(ticket.GiaVe)}</dt>
              <dd className="mt-1 select-all break-all font-mono text-xs">{ticket.MaChiTietDat}</dd>
            </div>
          ))}
        </dl>
      </details>
      <button type="button" onClick={onHome} className="mt-3 min-h-11 px-1 text-sm font-semibold text-neutral-700 hover:underline">Về trang chủ</button>
    </div>
  );
};

export default TicketConfirmation;
