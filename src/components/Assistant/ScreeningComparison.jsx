import { ChevronRight, Scale } from 'lucide-react';
import MovieImage from '../Client/MovieImage';
import { formatVND } from '../../utils/formatHelper';
import { dateLabel, dayMonth } from '../../utils/cinemaCalendar';

const ScreeningComparison = ({ offers, onSelect, pending }) => {
  const cheapest = Math.min(...offers.map(item => item.total));
  const samePrice = offers.every(item => item.total === cheapest);
  const earliest = offers.map(item => item.date + item.time).sort()[0];
  const people = offers[0].seats.reduce((sum, seat) => sum + seat.capacity, 0);
  return (
    <section className="proposals screening-comparison" aria-label="So sánh suất chiếu" aria-busy={pending} inert={pending}>
      <h3><Scale size={19} /> So sánh {offers.length} suất</h3>
      <p>Tổng giá cho {people} người · Chọn một suất để xem vị trí ghế.</p>
      <div className="comparison-list">
        {offers.map((item, index) => {
          const tags = [
            !samePrice && item.total === cheapest && 'Rẻ nhất',
            item.date + item.time === earliest && 'Sớm nhất',
          ].filter(Boolean);
          return (
            <button key={item.showtimeId} type="button" onClick={() => onSelect(index)}>
              <MovieImage movie={item.movie} src={item.movie.image} alt="" />
              <span className="comparison-film">
                <strong>{item.movie.title}</strong>
                <span>{dateLabel(item.date)}, {dayMonth(item.date)} · {item.time} – {item.endsAt}{item.nextDay && ' (+1)'}</span>
                <small>{item.format} · Ghế {item.seats.map(seat => seat.label).join(', ')}</small>
                <span className="comparison-price">
                  <b>{formatVND(item.total)}</b>
                  {tags.length > 0 && <small>{tags.join(' · ')}</small>}
                </span>
              </span>
              <ChevronRight aria-hidden="true" size={19} />
            </button>
          );
        })}
      </div>
      <p className="review-caption">Chưa giữ ghế. Giá và chỗ trống vừa được kiểm tra lại.</p>
    </section>
  );
};

export default ScreeningComparison;
