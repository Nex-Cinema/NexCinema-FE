import { Component, lazy, Suspense, useLayoutEffect, useRef } from 'react';
import { Armchair, AudioLines, Box, ChevronLeft, Grid2X2, RefreshCw, RotateCcw, Ticket } from 'lucide-react';
import SeatMap2D from '../Seats/SeatMap2D';
import MovieImage from '../Client/MovieImage';
import { isCustomer } from '../../api/authApi';
import { dayMonth, dateLabel } from '../../utils/cinemaCalendar';
import { formatVND } from '../../utils/formatHelper';
import { sampleCinema } from '../../utils/hostedPreview';
import { getMovieVisuals } from '../../utils/visualHelper';
import { previewConflict, viewFacts } from '../../services/voice/seatView';

const SeatMap3D = lazy(() => import('../Seats/SeatMap3D'));

// A graphics or chunk failure must never unmount the WebRTC session.
class SeatViewBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.fallback(); }
  render() { return this.state.failed ? null : this.props.children; }
}

const CallSeats = ({ seating, plan, showSeats, voice, onBack, pending, onPrepare }) => {
  const { room, tap, edit, setView } = seating;
  const { offer, map, selected, error, notice, offline, issue, loading } = room;
  const heading = useRef(null);
  const labels = selected.map(s => s.TenGhe).join(', ');
  const types = [...new Set(selected.map(s => s.TenLoaiGhe))].join(', ');
  const people = selected.reduce((n, s) => n + s.SucChua, 0);
  const busy = pending || loading;
  const view = room.view;
  const comparing = viewFacts(room)?.comparison;
  const conflict = previewConflict(room);
  const ready = !busy && map && selected.length && !issue && !error && !conflict;
  const fallback = () => setView(map, null, true);
  const openView = () => edit(view ? 'show' : selected.length ? 'preview' : 'overview');
  const warning = pending || error ? '' : offline ? 'Mất kết nối với sơ đồ. Đang thử lại…'
    : notice || (selected.length ? issue : '');
  const active = voice.status !== 'off';
  const changed = labels !== room.source.seats.map(s => s.label).join(', ');
  const multiFilm = plan.offers.some(item => item.movie.title !== offer.movie.title);
  const speak = active && voice.cloudCall && sampleCinema && isCustomer() && !voice.muted && !offline;
  useLayoutEffect(() => { heading.current?.focus({ preventScroll: true }); }, []);
  return (
    <section className="call-seating" data-theatre={view ? '3d' : undefined} aria-label="Chọn ghế trong cuộc gọi">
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
          {map && !room.noWebGL && <button type="button" disabled={busy} onClick={openView}
            className="room-view-toggle" aria-pressed={Boolean(view)}
            aria-label={view ? 'Về sơ đồ 2D' : 'Xem góc nhìn 3D'}>
            {view ? <Grid2X2 size={16} /> : <Box size={16} />}
            {view ? '2D' : 'Xem 3D'}
          </button>}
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
          </div> : map && view ? <>
            {comparing && <div role="group" aria-label="So sánh góc nhìn" className="room-view-compare">
              {comparing.map(point => (
                <button key={point.seat} type="button" disabled={busy} aria-pressed={point.seat === view.label}
                  onClick={() => setView(map, { ...view, label: point.seat })}>
                  <strong>{point.seat}</strong> {point.screenAngleDeg}° · Lệch {point.offCenterDeg}°
                </button>
              ))}
            </div>}
            <div className="room-theatre" inert={pending}>
              <SeatViewBoundary fallback={fallback}>
                <Suspense fallback={<div className="map-message" role="status">Đang mở phòng chiếu…</div>}>
                  <SeatMap3D data={map} selectedSeats={selected} moviePoster={getMovieVisuals({
                    ...offer.movie, HinhAnh: offer.movie.image,
                  }).backdrop} onSeatClick={tap} onWebGLUnavailable={fallback}
                    cameraView={view} onViewChange={next => setView(map, next)} embedded />
                </Suspense>
              </SeatViewBoundary>
            </div>
          </> : map ? <>
            <div className="room-seats" inert={pending}>
              <SeatMap2D data={map} selectedSeats={selected} onSeatClick={tap} />
            </div>
            <div className="room-key">
              <span><i />Trống</span><span><i />Đang chọn</span><span><i />Đã đặt</span>
            </div>
          </> : <div role="status" className="map-message"><span className="client-loader" />Đang tải sơ đồ ghế…</div>}
        </div>
        <div className="room-tools">
          <span role="status">{pending ? 'Nex đang tìm suất…' : view?.label ? 'Đang xem thử ' + view.label
            : view ? 'Kéo để xoay phòng chiếu.' : map ? 'Chạm ghế để chọn hoặc bỏ chọn.' : ''}</span>
          {conflict && selected.length > 0 ? <button type="button" disabled={busy} onClick={() => edit('preview', [selected[0].TenGhe])}>
            <RotateCcw size={14} />Về ghế đã chọn
          </button> : map && <button type="button" disabled={busy} onClick={() => edit(changed ? 'restore' : 'clear')}>
            <RotateCcw size={14} />{changed ? 'Gợi ý cũ' : 'Bỏ chọn'}
          </button>}
        </div>
      </div>
      <footer className="room-stub">
        <div className="room-selection" aria-live="polite" aria-atomic="true">
          <div>
            <strong><Armchair size={20} />{labels || 'Chọn ghế'}</strong>
            <small>{labels ? (view ? 'Đã chọn' : types) + ' · ' + people + ' người' : 'Chưa giữ chỗ'}</small>
          </div>
          <div><small>Tổng tiền</small><strong>{labels ? formatVND(offer.total) : '—'}</strong></div>
        </div>
        <button className="client-primary-button" type="button" onClick={onPrepare} disabled={!ready}>
          <Ticket size={19} /> Chốt suất này
        </button>
        {warning ? <p role="status" className="room-warning">{warning}</p> : active && <p><AudioLines size={15} />{conflict ? 'Góc nhìn chỉ để xem thử. Chọn ghế trước khi chốt.' :
          view ? 'Thử nói “xem sang phải một ghế”' : speak && ready ? 'Nói “đặt đi” để giữ ghế và mở QR' :
          voice.cloudCall ? 'Bạn có thể nói “đổi sang hàng D”' : 'Bạn có thể nói “chốt suất này”'}</p>}
      </footer>
    </section>
  );
};

export default CallSeats;
