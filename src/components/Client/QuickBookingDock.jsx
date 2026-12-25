import { ArrowUp, CalendarDays, Clock, Film, Mic, Ticket, AudioLines, ArrowRight } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { dateLabel, dayMonth } from '../../utils/cinemaCalendar';

const QuickBooking = ({ movies, showtimes }) => {
  const navigate = useNavigate();
  const first = movies.find(movie => showtimes.some(slot => slot.MaPhim === movie.MaPhim));
  const [choice, setMovie] = useState('');
  const movieId = movies.some(movie => movie.MaPhim === choice) ? choice : first?.MaPhim || movies[0]?.MaPhim || '';
  const [date, setDate] = useState('');
  const [chosenSlot, setShowtime] = useState('');
  const movieSlots = showtimes.filter(slot => slot.MaPhim === movieId);
  const dates = [...new Set(movieSlots.map(slot => slot.NgayChieu.slice(0, 10)))];
  const selectedDate = dates.includes(date) ? date : dates[0];
  const slots = movieSlots.filter(slot => slot.NgayChieu.startsWith(selectedDate));
  const showtimeId = slots.some(slot => slot.MaSuatChieu === chosenSlot) ? chosenSlot : '';
  const book = () => navigate(showtimeId ? `/booking/${showtimeId}` : `/movie/${movieId}`);

  return (
    <div className="manual-ticket">
      <label><Film size={17} /><select aria-label="Chọn phim" disabled={!movies.length} value={movieId} onChange={event => { setMovie(event.target.value); setDate(''); setShowtime(''); }}>
        {!movies.length && <option value="">Chưa có phim</option>}
        {movies.map(movie => <option key={movie.MaPhim} value={movie.MaPhim}>{movie.TenPhim}</option>)}
      </select></label>
      <label><CalendarDays size={17} /><select aria-label="Chọn ngày" disabled={!dates.length} value={selectedDate || ''} onChange={event => { setDate(event.target.value); setShowtime(''); }}>
        {!dates.length && <option value="">Chưa có lịch</option>}
        {dates.map(day => <option key={day} value={day}>{dateLabel(day)} · {dayMonth(day)}</option>)}
      </select></label>
      <label><Clock size={17} /><select aria-label="Chọn suất chiếu" disabled={!slots.length} value={showtimeId} onChange={event => setShowtime(event.target.value)}>
        <option value="">Chọn suất chiếu</option>
        {slots.map(slot => <option key={slot.MaSuatChieu} value={slot.MaSuatChieu}>{slot.GioChieu} · {slot.TenPhong}</option>)}
      </select></label>
      <button type="button" disabled={!movieId} onClick={book} className="client-primary-button">
        {showtimeId ? 'Chọn ghế' : 'Chi tiết phim'} <ArrowRight size={18} />
      </button>
    </div>
  );
};

const QuickBookingDock = ({ movies, showtimes, onOpenAssistant }) => {
  const [manual, setManual] = useState(false);
  const [text, setText] = useState('');
  const submit = event => {
    event.preventDefault();
    onOpenAssistant({ message: text.trim() });
    setText('');
  };
  return (
    <section className="cinema-width ticket-dock" aria-label="Tìm vé">
      <div className="ticket-dock-body" data-manual={manual}>
        <div className="ticket-dock-mode">
          <button type="button" aria-pressed={!manual} onClick={() => setManual(false)}><AudioLines size={19} />Trợ lý Nex AI</button>
          <button type="button" aria-pressed={manual} onClick={() => setManual(true)}><Ticket size={17} />Đặt vé nhanh</button>
        </div>
        <div className="dock-fields">
          <div className="manual-fields" inert={!manual}>
            <div><QuickBooking movies={movies} showtimes={showtimes} /></div>
          </div>
          <form className="ask-ticket" inert={manual} onSubmit={submit}>
            <div className="ticket-input">
              <input value={text} maxLength={320} aria-label="Nhập yêu cầu cho Nex AI" autoComplete="off"
                onChange={event => setText(event.target.value)} placeholder="Hai vé tối nay dưới 250k…" />
              <button type="submit" className="icon-control" aria-label="Gửi yêu cầu cho Nex AI"><ArrowUp size={19} /></button>
            </div>
            <button type="button" className="client-primary-button" aria-label="Nói với Nex" title="Gọi Nex AI · Có thể xử lý âm thanh và ngữ cảnh trên đám mây" onClick={() => onOpenAssistant({ listen: true })}>
              <Mic size={19} /><span>Nói<span> với Nex</span></span>
            </button>
          </form>
        </div>
      </div>
    </section>
  );
};

export default QuickBookingDock;
