import { Link } from 'react-router-dom';
import BookingCard from './BookingCard';

const BookingHistoryTab = ({ activeTab, bookings, history, refunds, ...actions }) => {
  const upcoming = activeTab === 'upcoming';
  return (
    <section className="grid gap-5" aria-busy={history.loading}>
      <h1 className="wallet-heading">{upcoming ? 'Vé sắp xem' : 'Lịch sử đặt vé'}</h1>
      {bookings.map(booking => (
        <BookingCard key={booking.MaPhieuDat} booking={booking} activeTab={activeTab} {...actions} />
      ))}
      {history.loading ? (
        <p role="status" className="py-12 text-center text-sm">Đang tìm vé của bạn…</p>
      ) : history.error ? (
        <div role="alert" className="rounded-2xl bg-white p-6 text-center">
          <p className="mb-3 text-sm">{history.error}</p>
          <button type="button" onClick={history.more} className="client-secondary-button">Thử lại</button>
        </div>
      ) : history.next ? (
        <button type="button" className="client-secondary-button" onClick={history.more}>Tải thêm vé</button>
      ) : !bookings.length && (
        <div className="rounded-2xl border border-dashed border-neutral-300 p-10 text-center text-sm">
          <p className="mb-4">{upcoming ? 'Bạn chưa có vé cho suất chiếu sắp tới.' : 'Bạn chưa có lịch sử đặt vé.'}</p>
          <Link className="client-primary-button" to="/">Chọn phim</Link>
        </div>
      )}
      {bookings.length > 0 && !refunds.loading && (refunds.error || refunds.next) && (
        <p role="status" className="client-empty-state">
          {refunds.error || 'Cần tải đầy đủ lịch sử hoàn tiền để kiểm tra điều kiện hủy vé.'}{' '}
          <button type="button" onClick={refunds.more}>{refunds.error ? 'Thử lại' : 'Tải thêm yêu cầu'}</button>
        </p>
      )}
    </section>
  );
};

export default BookingHistoryTab;
