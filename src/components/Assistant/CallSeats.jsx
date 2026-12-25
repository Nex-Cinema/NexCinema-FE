import { useLayoutEffect, useRef } from 'react';
import { Armchair, AudioLines, ChevronLeft, RefreshCw, RotateCcw, Ticket } from 'lucide-react';
import SeatMap2D from '../Seats/SeatMap2D';
import MovieImage from '../Client/MovieImage';
import { isCustomer } from '../../api/authApi';
import { dayMonth, dateLabel } from '../../utils/cinemaCalendar';
import { formatVND } from '../../utils/formatHelper';
import { sampleCinema } from '../../utils/hostedPreview';

const CallSeats = ({ seating, plan, showSeats, voice, onBack, pending, onPrepare }) => {
  const { room, tap, edit } = seating;
  const { offer, map, selected, error, notice, offline, issue, loading } = room;
  const heading = useRef(null);
  const labels = selected.map(s => s.TenGhe).join(', ');
  const types = [...new Set(selected.map(s => s.TenLoaiGhe))].join(', ');
  const people = selected.reduce((n, s) => n + s.SucChua, 0);
  const busy = pending || loading;
  const ready = !busy && map && selected.length && !issue && !error;
  const warning = pending || error ? '' : offline ? 'Mất kết nối với sơ đồ. Đang thử lại…'
    : notice || (selected.length ? issue : '');
  const active = voice.status !== 'off';
  const changed = labels !== room.source.seats.map(s => s.label).join(', ');
  const multiFilm = plan.offers.some(item => item.movie.title !== offer.movie.title);
  const speak = active && voice.cloudCall && sampleCinema && isCustomer() && !voice.muted && !offline;
  useLayoutEffect(() => { heading.current?.focus({ preventScroll: true }); }, []);
  return (
    <section className="call-seating" aria-label="Chọn ghế trong cuộc gọi">
      <div className="room-scroll">
        <header className="room-heading">
          <button type="button" aria-label={active ? 'Quay lại cuộc gọi' : 'Quay lại hội thoại'} onClick={onBack}>
            <ChevronLeft size={22} />
          </button>
          <MovieImage movie={offer.movie} src={offer.movie.image} alt="" priority />
          <div>
            <h2 ref={heading} tabIndex={-1}>{offer.movie.title}</h2>
            <p>{dateLabel(offer.date)}, {dayMonth(offer.date)} · {offer.time} – {offer.endsAt}{offer.nextDay && ' (+1)'}</p>
            <p>{offer.room} · {offer.format}</p>
          </div>
        </header>
        {plan.offers.length > 1 && <div className="room-times" role="group" aria-label="Chọn suất chiếu">
          {plan.offers.map((item, i) =>
            <button type="button" key={item.showtimeId} disabled={pending}
              title={item.movie.title} aria-label={'Suất ' + (i + 1) + ', ' + item.movie.title + ', ' + item.time + ' ngày ' + dayMonth(item.date)}
              aria-pressed={item.showtimeId === offer.showtimeId}
              onClick={() => { if (item.showtimeId !== offer.showtimeId) showSeats(item, true); }}>
              <strong>{item.time}</strong><span>{dayMonth(item.date)}</span>
              {multiFilm && <small>{item.movie.title}</small>}
            </button>)}
        </div>}
        <div className="room-floor" aria-busy={busy || undefined}>
          {error ? <div className="map-message"><p role="alert">{error}</p>
            <button type="button" onClick={() => showSeats(room.source, true)}><RefreshCw size={16} />Thử lại</button>
          </div> : map ? <>
            <div className="room-seats" inert={pending}>
              <SeatMap2D data={map} selectedSeats={selected} onSeatClick={tap} />
            </div>
            <div className="room-key">
              <span><i />Trống</span><span><i />Đang chọn</span><span><i />Đã đặt</span>
            </div>
          </> : <div role="status" className="map-message"><span className="client-loader" />Đang tải sơ đồ ghế…</div>}
        </div>
        <div className="room-tools">
          <span role="status">{pending ? 'Nex đang tìm suất…' : map ? 'Chạm ghế để chọn hoặc bỏ chọn.' : ''}</span>
          {map && <button type="button" disabled={busy} onClick={() => edit(changed ? 'restore' : 'clear')}>
            <RotateCcw size={14} />{changed ? 'Gợi ý cũ' : 'Bỏ chọn'}
          </button>}
        </div>
      </div>
      <footer className="room-stub">
        <div className="room-selection" aria-live="polite" aria-atomic="true">
          <div>
            <strong><Armchair size={20} />{labels || 'Chọn ghế'}</strong>
            <small>{labels ? types + ' · ' + people + ' người' : 'Chưa giữ chỗ'}</small>
          </div>
          <div><small>Tổng tiền</small><strong>{labels ? formatVND(offer.total) : '—'}</strong></div>
        </div>
        <button className="client-primary-button" type="button" onClick={onPrepare} disabled={!ready}>
          <Ticket size={19} /> Chốt suất này
        </button>
        {warning ? <p role="status" className="room-warning">{warning}</p> : active && <p><AudioLines size={15} />{speak && ready ? 'Nói “đặt đi” để giữ ghế và mở QR' :
          voice.cloudCall ? 'Bạn có thể nói “đổi sang hàng D”' : 'Bạn có thể nói “chốt suất này”'}</p>}
      </footer>
    </section>
  );
};

export default CallSeats;
