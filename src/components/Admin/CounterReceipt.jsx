import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { FileDown, Printer } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import toast from 'react-hot-toast';
import AdminButton from './Common/AdminButton';
import useReceipt from '../../hooks/useReceipt';
import { formatCinemaDateTime } from '../../utils/cinemaCalendar';
import { formatVND } from '../../utils/formatHelper';
import '../../styles/counterReceipt.css';

export const ReceiptPaper = ({ receipt }) => (
  <article className="counter-receipt-paper" lang="vi" aria-label="Biên nhận tại quầy">
    <header>
      <strong>NexCinema</strong>
      <p>Biên nhận thanh toán · #{receipt.paymentId.slice(0, 8).toUpperCase()}</p>
    </header>
    <section>
      <h2>{receipt.title}</h2>
      <p>{formatCinemaDateTime(new Date(receipt.start))}</p>
      <p>{receipt.room} · {receipt.seats.reduce((sum, s) => sum + s.guests, 0)} người</p>
    </section>
    <table>
      <thead><tr><th>Ghế</th><th>Số chỗ</th><th>Giá vé</th></tr></thead>
      <tbody>
        {receipt.seats.map(seat => (
          <tr key={seat.label}><td>{seat.label}</td><td>{seat.guests}</td><td>{formatVND(seat.amount)}</td></tr>
        ))}
      </tbody>
      <tfoot><tr><td colSpan={2}>Tổng đã thu</td><td>{formatVND(receipt.amount)}</td></tr></tfoot>
    </table>
    <p>{receipt.method} · {formatCinemaDateTime(new Date(receipt.paidAt))}</p>
    <p className="counter-receipt-ref">Giao dịch {receipt.paymentId}</p>
    <footer>
      {receipt.qr ? <>
        <QRCodeSVG value={receipt.qr} size={148} marginSize={4} level="M" role="img" title="Mã QR vào rạp" />
        <strong>Một mã QR cho cả nhóm</strong>
      </> : <strong>{receipt.admission === 'used' ? 'Đã soát vé' : 'Vé không còn hiệu lực'}</strong>}
      <p>Không thay thế hóa đơn GTGT.</p>
    </footer>
  </article>
);

const CounterReceipt = ({ bookingId, reprint = false, disabled = false }) => {
  const { busy, download, print, message } = useReceipt(bookingId, true);
  const [paper, setPaper] = useState(null);
  const printing = Boolean(paper) || busy === 'print';
  const unavailable = disabled || Boolean(busy) || printing;

  useEffect(() => {
    if (!paper) return undefined;
    const finish = () => setPaper(null);
    const frame = requestAnimationFrame(() => {
      try {
        window.print();
      } catch {
        finish();
        toast.error('Không mở được hộp thoại in. Hãy tải PDF để in.');
      }
    });
    // Browsers with a non-blocking dialog still need the paper mounted until afterprint.
    window.addEventListener('afterprint', finish);
    const timeout = window.setTimeout(finish, 120000);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('afterprint', finish);
      window.clearTimeout(timeout);
    };
  }, [paper]);

  return <>
    <AdminButton variant={reprint ? 'outline' : 'primary'} icon={Printer}
      disabled={unavailable} aria-busy={printing} onClick={() => print(setPaper)}
      title={reprint ? 'In lại biên nhận tại quầy' : 'In biên nhận khổ 80 mm'}>
      {printing ? 'Đang in…' : reprint ? 'In lại' : 'In biên nhận'}
    </AdminButton>
    {!reprint && <AdminButton variant="outline" icon={FileDown} disabled={unavailable}
      aria-busy={busy === 'download'} onClick={download}>
      {busy === 'download' ? 'Đang tải…' : 'Tải PDF'}
    </AdminButton>}
    {message && <span role="status" className="basis-full text-xs leading-relaxed text-(--admin-text-muted)">{message}</span>}
    {paper && createPortal(<ReceiptPaper receipt={paper} />, document.body)}
  </>;
};

export default CounterReceipt;
