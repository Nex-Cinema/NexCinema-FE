import { ArrowUpRight, CalendarDays, Clock3, Armchair } from 'lucide-react';
import MovieImage from '../Client/MovieImage';
import { formatVND } from '../../utils/formatHelper';
import { dateLabel, dayMonth } from '../../utils/cinemaCalendar';
import SeatPreview from './SeatPreview';

const TicketSummary = ({ item, onAlternative, preferences }) => {
  const { movie, seats, layout } = item;
  const labels = seats.map(seat => seat.label).join(', ');
  const people = seats.reduce((sum, seat) => sum + seat.capacity, 0);
  return (
    <div className="ticket-paper" key={`${item.showtimeId}-${labels}`} aria-live="polite" aria-atomic="true">
      <div className="ticket-movie">
        <MovieImage movie={movie} src={movie.image} alt="" priority />
        <div><h3>{movie.title}</h3>
          <div>{[movie.rating, movie.duration && `${movie.duration} phút`, item.format].filter(Boolean).join(' · ')}</div>
          <p>{item.reason || movie.genres}</p>
        </div>
      </div>
      <div className="ticket-slot">
        <div><CalendarDays size={16} />{dateLabel(item.date)}, {dayMonth(item.date)}</div>
        <div><Clock3 size={16} />{item.time} – {item.endsAt}{item.nextDay && ' (+1)'}</div>
      </div>
      <div className="ticket-seats">
        <div><div><Armchair size={17} />{item.room}</div><strong>{labels}</strong>
          <span>{[...new Set(seats.map(s => s.type))].join(', ')} · {people} người</span>
        </div>
        <SeatPreview layout={layout} seats={seats} />
      </div>
      <div className="ticket-sum">
        <div><span>Tổng tiền</span><strong>{formatVND(item.total)}</strong></div>
        {onAlternative && item.lowestTotal < item.total && (
          <button type="button" className="save-on-seat" onClick={() => onAlternative({
            label: 'Ghế rẻ nhất cho suất này', preferences: { ...preferences, showtimeId: item.showtimeId, sort: 'price' },
          })}>Bớt {formatVND(item.total - item.lowestTotal)} nếu đổi ghế <ArrowUpRight size={14} /></button>
        )}
        <small>{seats.every(s => s.price === seats[0].price)
          ? `${seats.length} × ${formatVND(seats[0].price)}`
          : seats.map(s => formatVND(s.price)).join(' + ')}</small>
      </div>
    </div>
  );
};

export default TicketSummary;
