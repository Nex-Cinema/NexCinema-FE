import { QRCodeSVG } from 'qrcode.react';
import { ScanLine } from 'lucide-react';
import MovieImage from '../Client/MovieImage';
import { dayMonth } from '../../utils/cinemaCalendar';
import { formatVND } from '../../utils/formatHelper';
import { holdLink } from '../../utils/holdCode';

const HoldCode = ({ booking }) => {
  const { offer } = booking;
  const link = holdLink(window.location.origin, booking);
  return (
    <article className="hold-code">
      <div className="hold-film">
        <MovieImage movie={offer.movie} src={offer.movie.image} alt="" />
        <div>
          <h3>{offer.movie.title}</h3>
          <p>{offer.time} · {dayMonth(offer.date)} · {offer.room}</p>
        </div>
      </div>
      <div className="hold-summary">
        <div><small>Ghế đã giữ</small><strong>{offer.seats.map(s => s.label).join(', ')}</strong></div>
        <div><small>Tổng tiền</small><strong>{formatVND(offer.total)}</strong></div>
      </div>
      <div className="hold-scan">
        <a href={link} target="_blank" rel="noopener noreferrer" aria-label="Mở thông tin giữ chỗ trong tab mới">
          <QRCodeSVG value={link} title="QR xem thông tin giữ chỗ" size={224} marginSize={4} level="M" role="img" />
        </a>
        <p><ScanLine size={18} />Quét hoặc chạm để xem giữ chỗ</p>
        <small>QR mẫu · Chưa thanh toán · Không dùng vào rạp</small>
      </div>
    </article>
  );
};

export default HoldCode;
