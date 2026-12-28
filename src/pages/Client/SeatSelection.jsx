import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, AudioLines, Box, CalendarDays, ChevronLeft, Grid2x2, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { cancelHeldSeats, getSeatMap, holdSeats } from '../../api/bookingApi';
import { SeatLegend } from '../../components/Seats/SeatVisuals';
import AuditoriumKey from '../../components/Seats/AuditoriumKey';
import { getMovieVisuals } from '../../utils/visualHelper';
import SeatMap2D from '../../components/Seats/SeatMap2D';
import useLiveSeats from '../../hooks/customer/useLiveSeats';
import { refreshSeats } from '../../utils/seatRefresh';
import { canAddSeatWithinCapacity, findSingleSeatGapViolations, getSelectedCapacity, MAX_CAPACITY_PER_BOOKING } from '../../utils/seatSelectionRules';
import { seatOrder } from '../../utils/checkout';
import { verifiedSelection } from '../../utils/assistantHelper';
import { dayMonth, dateLabel } from '../../utils/cinemaCalendar';
import { normalizeTimestampMs } from '../../utils/paymentFlowHelper';
import { formatVND } from '../../utils/formatHelper';

const SeatMap3D = lazy(() => import('../../components/Seats/SeatMap3D'));
const Loading = () => <div role="status" className="map-message"><span className="client-loader" />Đang tải sơ đồ ghế…</div>;

const SeatSelection = ({
  movie, ticketSelection, openAssistant, availableSlots, selectedSlotIndex, setSelectedSlotIndex,
  onBack, formatTime, onConfirmBooking, shouldReloadSeatMap,
}) => {
  const navigate = useNavigate();
  const [selected, setSelected] = useState([]);
  const [map, setMap] = useState(null);
  const [live, setLive] = useState(null);
  const [offline, setOffline] = useState(false);
  const latest = live || map;
  const [notice, setNotice] = useState('');
  const [error, setError] = useState(false);
  const [revision, setRevision] = useState(0);
  const [holding, setHolding] = useState(false);
  const [view3D, setView3D] = useState(() => !window.matchMedia('(max-width: 720px), (prefers-reduced-motion: reduce)').matches);
  const [noWebGL, setNoWebGL] = useState(false);
  const proposal = useRef(ticketSelection);
  const mounted = useRef(false);
  const submitting = useRef(false);
  const slot = availableSlots[selectedSlotIndex];
  const showtimeId = slot?.MaSuatChieu;
  const date = slot?.NgayChieu?.slice(0, 10);
  const total = selected.reduce((sum, seat) => sum + seat.GiaVeTinhToan, 0);
  const people = getSelectedCapacity(selected);
  const gaps = findSingleSeatGapViolations(latest, selected);
  const canHold = people > 0 && people <= MAX_CAPACITY_PER_BOOKING && gaps.isValid
    && selected.every(seat => seat.MaGheSuatChieu && seat.TrangThai === 'TRONG');
  const holdDurationMinutes = Number(latest?.ThoiGianGiuGhePhut);
  const ready = map?.SuatChieu.MaSuatChieu === showtimeId && Boolean(showtimeId);

  useLiveSeats(map, ready && !holding, next => {
    const change = refreshSeats(latest, next, selected);
    if (!change) return;
    if (change.layout) {
      setMap(next);
      setLive(null);
    } else setLive(next);
    if (selected.length && !change.selection.length) {
      setNotice('Chỗ hoặc giá vừa thay đổi. Chọn lại ghế hoặc nhờ Nex tìm vị trí khác.');
    }
    setSelected(change.selection);
  }, setOffline);

  useEffect(() => {
    mounted.current = true;
    const controller = new AbortController();
    if (showtimeId) getSeatMap(showtimeId, controller.signal).then(data => {
      if (controller.signal.aborted) return;
      setMap(data);
      setLive(null);
      setOffline(false);
      if (proposal.current) {
        const seats = verifiedSelection(proposal.current, data);
        proposal.current = null;
        setSelected(seats);
        setNotice(seats.length
          ? 'Ghế Nex gợi ý. Bạn có thể đổi trước khi giữ chỗ.'
          : 'Chỗ ngồi hoặc giá đã thay đổi. Hãy chọn lại hoặc hỏi Nex để tìm ghế mới.');
      }
    }).catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => {
      mounted.current = false;
      controller.abort();
    };
  }, [revision, showtimeId, shouldReloadSeatMap]);

  const changeSlot = index => {
    if (index === selectedSlotIndex || holding) return;
    proposal.current = null;
    setNotice('');
    setError(false);
    setMap(null);
    setLive(null);
    setSelected([]);
    setSelectedSlotIndex(index);
  };
  const toggle = useCallback(seat => {
    if (holding || !seat?.MaGheSuatChieu || seat.TrangThai !== 'TRONG') return;
    const remaining = selected.filter(other => other.MaGheSuatChieu !== seat.MaGheSuatChieu);
    const adding = remaining.length === selected.length;
    if (adding) {
      const check = canAddSeatWithinCapacity(selected, seat);
      if (!check.allowed) {
        toast.error(check.message);
        return;
      }
    }
    setNotice('');
    setSelected(adding ? [...selected, seat].sort(seatOrder) : remaining);
  }, [holding, selected]);

  const fallback = useCallback(() => {
    setNoWebGL(true);
    setView3D(false);
    toast('Đã chuyển sang sơ đồ 2D vì thiết bị không hỗ trợ 3D.');
  }, []);
  const suggest = () => openAssistant({ preferences: { showtimeId, movieId: movie.MaPhim, people: Math.min(MAX_CAPACITY_PER_BOOKING, people || 2) } });

  const confirm = async () => {
    if (!ready || !canHold || submitting.current) return;
    const login = () => navigate('/login', { state: { from: `/booking/${showtimeId}` } });
    if (!localStorage.getItem('accessToken') || localStorage.getItem('userRole') !== 'CUSTOMER') return login();
    const ids = selected.map(seat => seat.MaGheSuatChieu);
    submitting.current = true;
    setHolding(true);
    try {
      const result = await holdSeats(showtimeId, ids, total);
      if (!mounted.current) {
        await cancelHeldSeats(showtimeId, ids);
        return;
      }
      const holdExpiresAt = normalizeTimestampMs(result?.ThoiGianHetHan)
        ?? result?.DanhSachGhe?.[0]?.ThoiGianGiuGhe;
      onConfirmBooking(selected, total, ids, showtimeId, holdExpiresAt);
      window.scrollTo(0, 0);
    } catch (err) {
      if (!mounted.current) return;
      if ((err.status ?? err.response?.status) === 401) return login();
      setNotice(err.response?.data?.message || err.message || 'Chưa thể giữ ghế. Vui lòng chọn lại.');
      setSelected([]);
      setMap(null);
      setRevision(value => value + 1);
    } finally {
      submitting.current = false;
      if (mounted.current) setHolding(false);
    }
  };

  return (
    <section className="seat-studio" aria-labelledby="select-seats">
      <div className="studio-header">
        <button type="button" className="icon-control" onClick={onBack} disabled={holding} aria-label="Quay lại chi tiết">
          <ChevronLeft />
        </button>
        <div className="studio-title">
          <h1 id="select-seats">{movie.title}</h1>
          <p><CalendarDays size={14} />{date && `${dateLabel(date)}, ${dayMonth(date)}`}
            {availableSlots.length === 1 && ` · ${formatTime(slot.GioChieu)}`}
            {ready && ` · ${map.PhongChieu.TenPhong} · ${map.LoaiPhong.TenLoaiPhong}`}</p>
        </div>
        {availableSlots.length > 1 && <div className="studio-times">
          {availableSlots.map((show, index) => <button key={show.MaSuatChieu} disabled={holding}
            aria-pressed={index === selectedSlotIndex} onClick={() => changeSlot(index)}>
            {formatTime(show.GioChieu)}
          </button>)}
        </div>}
      </div>
      <div className="studio-toolbar">
        <h2>Chọn ghế</h2>
        <button type="button" className="studio-ask" onClick={suggest} disabled={!ready || holding}>
          <AudioLines size={17} /> Gợi ý ghế
        </button>
        <div className="studio-mode" role="group" aria-label="Chế độ xem sơ đồ ghế">
          <button disabled={noWebGL} aria-pressed={view3D} onClick={() => setView3D(true)}><Box size={15} />3D</button>
          <button aria-pressed={!view3D} onClick={() => setView3D(false)}><Grid2x2 size={15} />2D</button>
        </div>
      </div>
      <div className={view3D ? 'studio-map is-3d' : 'studio-map'}>
        {!showtimeId || error ? <div role="alert" className="map-message">
          Không thể tải sơ đồ ghế.
          {showtimeId && <button className="client-secondary-button" onClick={() => { setError(false); setRevision(n => n + 1); }}>Thử lại</button>}
        </div> : !ready ? <Loading /> : view3D ? (
          <Suspense fallback={<Loading />}>
            <SeatMap3D moviePoster={getMovieVisuals(movie).backdrop} movie={movie} data={latest} selectedSeats={selected} onSeatClick={toggle} onWebGLUnavailable={fallback} />
          </Suspense>
        ) : <SeatMap2D invalidSeatKeys={gaps.invalidSeatKeys} data={latest} selectedSeats={selected} onSeatClick={toggle} />}
      </div>
      {view3D && ready ? <AuditoriumKey maintenance={latest.Ghe.some(s => s.TrangThai === 'BAO_TRI')} />
        : <SeatLegend className="studio-key" />}
      {ready && offline && (
        <p className="px-5 pb-3 text-xs text-amber-900" role="status">Đang kết nối lại. Rạp sẽ kiểm tra tình trạng và giá ghế khi bạn giữ chỗ.</p>
      )}
      <div className="studio-bottom">
        <div className="studio-picked">
          <div>
            <strong>{people ? `${people} người` : 'Chưa chọn ghế'}</strong>
            {selected.map(seat => <button type="button" key={seat.MaGheSuatChieu} disabled={holding}
              aria-label={`Hủy chọn ghế ${seat.TenGhe}`} onClick={() => toggle(seat)}>
              {seat.TenGhe} <X size={13} />
            </button>)}
          </div>
          <p role="status">{gaps.message || notice ||
            (ready && Number.isFinite(holdDurationMinutes) && holdDurationMinutes > 0 && `Giữ ghế trong ${holdDurationMinutes} phút để thanh toán.`)}</p>
        </div>
        <div className="studio-total" aria-live="polite"><span>Tổng tiền</span><strong>{formatVND(total)}</strong></div>
        <button type="button" className="client-primary-button" disabled={!ready || !canHold || holding} onClick={confirm}>
          {holding ? 'Đang giữ ghế…' : 'Giữ ghế và tiếp tục'}<ArrowRight size={18} />
        </button>
      </div>
    </section>
  );
};

export default SeatSelection;
