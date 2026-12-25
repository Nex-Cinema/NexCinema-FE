import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import clientService from '../../services/clientService';

const BookingEntry = () => {
  const { showtimeId } = useParams();
  const navigate = useNavigate();
  const [attempt, retry] = useState(0);
  const [failed, setFailed] = useState(null);
  const { state } = useLocation();
  const ticketSelection = state?.ticketSelection?.showtimeId === showtimeId ? state.ticketSelection : undefined;

  useEffect(() => {
    let cancelled = false;

    const enterBookingFlow = async () => {
      const isCustomer = localStorage.getItem('accessToken') && localStorage.getItem('userRole') === 'CUSTOMER';
      if (!isCustomer) {
        navigate('/login', { replace: true, state: { from: `/booking/${showtimeId}`, ticketSelection } });
        return;
      }

      try {
        const showtime = await clientService.getShowtimeById(showtimeId);
        if (!cancelled && showtime.MaPhim) {
          navigate(`/movie/${showtime.MaPhim}`, {
            replace: true,
            state: { preferredShowtimeId: showtimeId, startBooking: true, ticketSelection },
          });
          return;
        }
        if (!cancelled) setFailed(showtimeId);
      } catch {
        if (!cancelled) setFailed(showtimeId);
      }
    };

    enterBookingFlow();
    return () => { cancelled = true; };
  }, [navigate, showtimeId, ticketSelection, attempt]);

  if (showtimeId === failed) return (
    <div className="client-page-state">
      <h1 className="text-xl font-bold">Chưa mở được suất chiếu</h1>
      <p role="alert">Kiểm tra kết nối hoặc chọn một suất khác trong lịch chiếu.</p>
      <div className="flex flex-wrap justify-center gap-3">
        <button type="button" className="client-secondary-button" onClick={() => { setFailed(null); retry(n => n + 1); }}>Thử lại</button>
        <Link to="/#lich-chieu-section" className="client-primary-button">Xem lịch chiếu</Link>
      </div>
    </div>
  );

  return <div className="client-page-state"><span className="client-loader" /><p>Đang mở sơ đồ ghế...</p></div>;
};

export default BookingEntry;
