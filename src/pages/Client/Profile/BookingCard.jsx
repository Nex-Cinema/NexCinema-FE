import PendingPaymentActions from './PendingPaymentActions';
import { BadgeCheck, MessageSquare, QrCode, ReceiptText } from 'lucide-react';
import MovieImage from '../../../components/Client/MovieImage';
import DownloadReceipt from '../../../components/Client/DownloadReceipt';
import TicketCalendar from '../../../components/Client/TicketCalendar';
import { formatVND } from '../../../utils/formatHelper';
import { ticketActions } from '../../../utils/ticketActions';
import { formatCinemaDateTime } from '../../../utils/cinemaCalendar';
import { getBookingStatusLabel, getRefundStatusLabel } from '../../../utils/statusHelper';

import { hostedPreview } from '../../../utils/hostedPreview';

const BookingCard = ({
  booking, now, refundRequests, activeTab, onViewDetail, onCancelBooking, onRefundRequest, onReview, ...pendingActions
}) => {
  const { MaPhieuDat: id, TrangThai: status, Phim: movie, GiaLap: demo, DaCheckIn: used } = booking;
  const paid = status === 'DA_THANH_TOAN';
  const { start: showtimeStart, refund, cancel, resubmit } = ticketActions(booking, refundRequests, now);
  const upcoming = activeTab === 'upcoming';
  const statusText = used ? 'Đã soát vé' : getBookingStatusLabel(status).text;

  return (
    <article className="wallet-entry">
      <div className="wallet-film">
        <MovieImage movie={movie} alt="" className="wallet-poster" />
        <div>
          <span className={`wallet-status ${demo ? 'demo' : paid ? 'paid' : ''}`}>
            {paid && !demo && <BadgeCheck size={15} />}
            {demo ? 'Vé thử · Không thu tiền' : statusText}
            {refund && ` · ${getRefundStatusLabel(refund.TrangThai).text}`}
          </span>
          <h2>{movie?.TenPhim || 'Thông tin vé'}</h2>
          <time dateTime={showtimeStart?.toISOString()}>{formatCinemaDateTime(showtimeStart)}</time>
          <p>{[movie?.TenPhong, booking.DanhSachGhe?.length && `Ghế ${booking.DanhSachGhe.join(', ')}`].filter(Boolean).join(' · ')}</p>
          <p>{booking.SoLuongKhach ? `${booking.SoLuongKhach} người` : `${booking.SoLuongVe} vé`} · <strong>{formatVND(booking.TongTien)}</strong></p>
        </div>
      </div>
      <div className="wallet-actions">
        <button type="button" onClick={() => onViewDetail(id)} className="client-primary-button">
          {upcoming && paid ? <QrCode size={17} /> : <ReceiptText size={17} />}Xem chi tiết
        </button>
        <PendingPaymentActions booking={booking} now={now} start={showtimeStart} refund={refund} {...pendingActions} />
        <DownloadReceipt booking={booking} />
        {upcoming && paid && <TicketCalendar booking={booking} />}
        {!hostedPreview && cancel && <button type="button" className="wallet-danger" onClick={() => onCancelBooking(id)}>Hủy vé &amp; hoàn tiền</button>}
        {!hostedPreview && resubmit && <button type="button" onClick={() => onRefundRequest(id)}>Gửi lại yêu cầu hoàn tiền</button>}
        {!hostedPreview && !upcoming && paid && movie?.MaPhim && (
          <button type="button" onClick={() => onReview(movie)}><MessageSquare size={15} />Đánh giá phim</button>
        )}
      </div>
    </article>
  );
};

export default BookingCard;
