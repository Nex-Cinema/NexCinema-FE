import { ReceiptText } from 'lucide-react';
import MovieImage from '../../../components/Client/MovieImage';
import { formatVND } from '../../../utils/formatHelper';
import { getRefundStatusLabel } from '../../../utils/statusHelper';
import { formatCinemaDateTime } from '../../../utils/cinemaCalendar';
import { getShowtimeStartFromBooking } from '../../../utils/showtimeHelper';

const RefundRequestsTab = ({ history, onViewDetail }) => (
  <section className="grid gap-5" aria-busy={history.loading}>
    <h1 className="wallet-heading">Yêu cầu hoàn tiền</h1>
    {history.items.map(refund => {
      const booking = refund.PhieuDatVe;
      const movie = booking?.Movie;
      const start = getShowtimeStartFromBooking({ Phim: movie });
      const paid = refund.TrangThai === 'DA_HOAN';
      return (
        <article key={refund.MaHoanTien} className="wallet-entry wallet-request">
          <div className="wallet-film">
            <MovieImage movie={movie} alt="" className="wallet-poster" />
            <div>
              <span className={`wallet-status ${paid ? 'paid' : 'demo'}`}>
                {getRefundStatusLabel(refund.TrangThai).text} · {formatVND(refund.SoTienHoan)}
              </span>
              <h2>{movie?.TenPhim || 'Yêu cầu hoàn tiền'}</h2>
              {start && <time dateTime={start.toISOString()}>{formatCinemaDateTime(start)}</time>}
              {refund.NgayTao && <p>Đã gửi lúc {formatCinemaDateTime(new Date(refund.NgayTao))}</p>}
              {paid && refund.NgayHoanTien && <p>Đã hoàn lúc {formatCinemaDateTime(new Date(refund.NgayHoanTien))}</p>}
              {refund.LyDo && <p>Lý do yêu cầu · {refund.LyDo}</p>}
              {refund.LyDoTuChoi && <p>Phản hồi từ rạp · {refund.LyDoTuChoi}</p>}
              <p>Mã yêu cầu · <code>{refund.MaHoanTien}</code></p>
            </div>
          </div>
          {booking?.MaPhieuDat && (
            <div className="wallet-actions">
              <button type="button" onClick={() => onViewDetail(booking.MaPhieuDat)} className="client-primary-button">
                <ReceiptText size={17} />Xem chi tiết vé
              </button>
            </div>
          )}
        </article>
      );
    })}
    {history.loading ? <p className="client-empty-state" role="status">Đang tải yêu cầu…</p>
      : history.error ? <div role="alert" className="client-empty-state">
        {history.error} <button type="button" onClick={history.more}>Thử lại</button>
      </div>
      : !history.items.length ? <p className="client-empty-state">Bạn chưa có yêu cầu hoàn tiền.</p>
      : history.next && <button type="button" className="client-secondary-button" onClick={history.more}>Xem thêm yêu cầu</button>}
  </section>
);

export default RefundRequestsTab;
