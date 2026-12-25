import { useEffect, useState } from 'react';
import { ArrowRight, MonitorPlay } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { cinemaDay, dateLabel, dayMonth } from '../../utils/cinemaCalendar';
import MovieImage from './MovieImage';

const TodayShowtimes = ({ showtimes, scheduleError, refreshing, reload }) => {
  const today = cinemaDay();
  const available = [...new Set(showtimes.map(slot => slot.NgayChieu.slice(0, 10)))].sort();
  const dates = available[0] === today ? available : [today, ...available];
  const [chosen, setSelected] = useState(null);
  // After the last show, lead with the next open date. Preserve an explicit
  // day choice even when its last screening has just started.
  const explicit = dates.includes(chosen);
  const next = available[0];
  const selected = explicit ? chosen : next || today;
  const groups = new Map();
  for (const slot of showtimes.filter(slot => slot.NgayChieu.startsWith(selected))) {
    if (!groups.has(slot.MaPhim)) groups.set(slot.MaPhim, []);
    groups.get(slot.MaPhim).push(slot);
  }
  const location = useLocation();
  useEffect(() => {
    if (location.hash === '#lich-chieu-section') document.getElementById('lich-chieu-section')?.scrollIntoView();
  }, [location]);
  return (
    <section id="lich-chieu-section" className="cinema-width schedule-list">
      <h2 className="client-section-title">Lịch chiếu</h2>
      {scheduleError ? <div className="client-empty-state">Không thể tải lịch chiếu. <button type="button" disabled={refreshing} onClick={reload}>{refreshing ? 'Đang tải…' : 'Thử lại'}</button></div> : <>
        {!explicit && next && next !== today && <p className="next-day-note" role="status">
          Hôm nay đã hết suất. Lịch gần nhất là ngày {dayMonth(next)}.
        </p>}
        <div className="schedule-days">
          {dates.map(day => <button key={day} type="button" aria-pressed={selected === day} onClick={() => setSelected(day)}>
            <span>{dateLabel(day, today)}</span><strong>{dayMonth(day)}</strong>
          </button>)}
        </div>
        {groups.size === 0 && <div className="client-empty-state">
          <MonitorPlay className="mx-auto mb-3" />Không còn suất chiếu nào trong ngày này.
          {next && <button type="button" onClick={() => setSelected(next)}>Xem lịch {dayMonth(next)}</button>}
        </div>}
        {[...groups.entries()].map(([id, slots]) => (
          <article key={`${selected}-${id}`}>
            <Link to={`/movie/${id}`}>
              <MovieImage movie={slots[0]} src={slots[0].HinhAnh} alt="" />
              <span><strong>{slots[0].TenPhim}</strong>{slots[0].ThoiLuong > 0 && <small>{slots[0].ThoiLuong} phút</small>}</span>
            </Link>
            <div>
              {slots.map(slot => <Link key={slot.MaSuatChieu} to={`/booking/${slot.MaSuatChieu}`}>
                <strong>{slot.GioChieu}</strong><small>{slot.LoaiPhong || slot.TenPhong}</small><ArrowRight size={15} />
              </Link>)}
            </div>
          </article>
        ))}
      </>}
    </section>
  );
};

export default TodayShowtimes;
