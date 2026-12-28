import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Eye,
  Grid2X2,
  Hash,
  Lightbulb,
  LightbulbOff,
  Maximize2,
  Minimize2,
  Minus,
  Monitor,
  Plus,
  RotateCcw,
  RotateCw,
  ScanEye,
  UsersRound,
  View,
  Wrench,
  X,
} from 'lucide-react';
import { buildSeatMap3DLayout, getSeatPovCamera, defaultSeatView, seatViewPositions } from '../../utils/seatMap3DHelper';
import { adjacentSeat } from '../../utils/seatNavigation';
import { formatVND } from '../../utils/formatHelper';
import AuditoriumFilm from './AuditoriumFilm';
import YouTubeProjection from './YouTubeProjection';
import { projectionFor } from '../../utils/projection';
import { youtubeId } from '../../utils/video';
import { createViewer } from './theatre/viewer';
import '../../styles/auditorium.css';

const views = [
  ['left', 'Góc trái', RotateCcw],
  ['center', 'Tổng quan', View],
  ['top', 'Từ trên', Grid2X2],
  ['back', 'Từ màn', Monitor],
  ['right', 'Góc phải', RotateCw],
];
const statusText = { sold: 'Đã đặt', held: 'Đang giữ', maintenance: 'Không mở bán' };
const typeText = { standard: 'Thường', vip: 'VIP', couple: 'Ghế đôi' };

const Control = ({ icon: Icon, label, active, className = '', children, ...props }) => (
  <button
    type="button"
    className={`aud-control ${className}`}
    aria-label={label}
    title={label}
    aria-pressed={active}
    {...props}
  >
    <Icon size={17} aria-hidden="true" />
    {children}
  </button>
);

function useExpanded(room) {
  const [native, setNative] = useState(false);
  const [full, setFull] = useState(false);
  useEffect(() => {
    const change = () => setNative(document.fullscreenElement === room.current);
    document.addEventListener('fullscreenchange', change);
    return () => document.removeEventListener('fullscreenchange', change);
  }, [room]);
  useEffect(() => {
    if (!full) return;
    const saved = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = saved;
    };
  }, [full]);
  const toggle = async () => {
    if (full) return setFull(false);
    if (native) return document.exitFullscreen().catch(() => setNative(false));
    if (room.current?.requestFullscreen) {
      try {
        await room.current.requestFullscreen();
        return;
      } catch {
        /* Embedded or mobile browser without fullscreen permission. */
      }
    }
    setFull(true);
  };
  return { expanded: native || full, full, toggle };
}

function Markers({ layout, selected, current, choose, focus }) {
  return (
    <div className="aud-markers">
      {layout.seats.map(({ id, label, kind, seat, state }, index) => {
        const available = state === 'available';
        const picked = available && selected.has(id);
        const status = statusText[state] || formatVND(seat.GiaVeTinhToan);
        return (
          <button
            type="button"
            key={id}
            data-index={index}
            data-seat={label}
            data-kind={kind}
            className={`aud-marker is-${picked ? 'selected' : state}`}
            disabled={!available}
            aria-label={`Ghế ${label}, ${typeText[kind]}, ${status}`}
            aria-pressed={picked}
            tabIndex={current === id ? 0 : -1}
            onFocus={event => {
              if (event.currentTarget.matches(':focus-visible')) focus(id);
            }}
            onClick={event => {
              if (event.detail === 0) choose(id);
            }}
          >
            {picked && <Check size={11} strokeWidth={3} />}
            {state === 'held' ? (
              <Clock3 size={12} />
            ) : state === 'sold' ? (
              <X size={12} />
            ) : state === 'maintenance' ? (
              <Wrench size={11} />
            ) : (
              label
            )}
          </button>
        );
      })}
    </div>
  );
}

function Auditorium({
  layout, selectedSeats, moviePoster, whiteScreen, onSeatClick, onWebGLUnavailable,
  cameraView, onViewChange, embedded = false, film, movie, projectFilm = true,
}) {
  const { source, trailer } = projectionFor(film, movie);
  const [requestedPlayer, setRequestedPlayer] = useState('');
  const youtube = projectFilm && youtubeId(trailer) && (!source || requestedPlayer === trailer);
  const projection = useRef(null);
  const stage = useRef(null);
  const wrapper = useRef(null);
  const viewer = useRef(null);
  const initial = useRef(layout);
  const { expanded, full, toggle } = useExpanded(wrapper);
  const [ready, setReady] = useState(false);
  // In a call, manual movement and voice commands share one camera state.
  const [localView, setLocalView] = useState(defaultSeatView);
  const view = cameraView ?? localView;
  const { preset, dim, audience } = view;
  const changeView = patch => (onViewChange ?? setLocalView)({ ...view, ...patch });
  const [labels, setLabels] = useState(true);
  const [hovered, hover] = useState(null);
  const [focused, setFocused] = useState(null);
  const focusId = focused?.id;
  const focus = (id, side = -1) => setFocused({ id, side });
  const selected = useMemo(() => new Set(selectedSeats.map(s => s.MaGheSuatChieu)), [selectedSeats]);
  const byId = useMemo(() => new Map(layout.seats.map(item => [item.id, item])), [layout]);
  const positions = useMemo(() => seatViewPositions(layout), [layout]);
  const povIndex = positions.findIndex(p => p.label === view.label);
  const eye = positions[povIndex] ?? null;
  const recommended = useMemo(() => {
    const score = s => Math.abs(s.position.x) + Math.abs(s.rowIndex - (layout.totalRows - 1) * 0.55);
    return (
      layout.seats.filter(s => s.state === 'available').sort((a, b) => score(a) - score(b))[0] || layout.seats[0]
    );
  }, [layout]);
  const last = byId.get(selectedSeats.at(-1)?.MaGheSuatChieu);
  const active = byId.get(eye?.id || focusId) || last || recommended;
  const info = (!eye && byId.get(hovered?.id)) || active;
  const picked = selected.has(active.id) && active.state === 'available';
  const angles = eye && getSeatPovCamera(active, layout.screen, eye.side);

  const choose = (id, side = -1) => {
    const item = byId.get(id);
    if (!item) return;
    focus(id, side);
    if (item.state === 'available') onSeatClick(item.seat);
  };
  const sit = index => {
    const next = positions[index];
    if (!next) return;
    hover(null);
    focus(next.id, next.side);
    changeView({ label: next.label });
  };
  const positionIndex = (item, side = -1) =>
    positions.findIndex(s => s.id === item.id && (!s.side || s.side === side));
  const sitAt = (item, side) => sit(positionIndex(item, side));
  const activeIndex = positionIndex(active, focused?.side || -1);
  const hoverLabel = hovered && positions[positionIndex(info, hovered.side)]?.label;
  const tap = useEffectEvent(choose);
  const peek = useEffectEvent((id, side) => sitAt(byId.get(id), side));
  const freeOrbit = useEffectEvent(() => changeView({ preset: '' }));
  const unavailable = useEffectEvent(() => onWebGLUnavailable?.());
  useEffect(() => {
    let instance;
    try {
      instance = createViewer(stage.current, initial.current, {
        ready: () => setReady(true),
        fallback: () => unavailable(),
        freeOrbit: () => freeOrbit(),
        hover,
        tap: (id, side) => tap(id, side),
        peek: (id, side) => peek(id, side),
      });
    } catch {
      unavailable();
      return;
    }
    viewer.current = instance;
    return () => {
      viewer.current = null;
      instance.dispose();
    };
  }, []);
  useEffect(() => {
    viewer.current?.setScreen(moviePoster, whiteScreen);
  }, [moviePoster, whiteScreen]);
  useEffect(() => {
    viewer.current?.update(byId, selected, labels, audience);
  }, [byId, selected, labels, audience]);
  useEffect(() => {
    viewer.current?.setDim(dim);
  }, [dim]);

  const applied = useRef('center');
  const pose = eye ? 'seat-' + eye.label : preset;
  const applyView = useEffectEvent(() => {
    if (eye) viewer.current?.viewFrom(eye);
    else if (preset) viewer.current?.changePreset(preset);
  });
  useEffect(() => {
    if (!ready || applied.current === pose) return;
    applied.current = pose;
    applyView();
  }, [ready, pose]);
  const overview = next => {
    if (eye) focus(eye.id, eye.side);
    if (!eye && preset === next) viewer.current?.changePreset(next);
    changeView({ label: null, preset: next, compare: [] });
    hover(null);
  };
  const refocusScreen = () => {
    const height = stage.current.clientHeight;
    if (!expanded && height < 214) toggle();
    if (eye) viewer.current?.viewFrom(eye);
    else if (height < 480) sit(activeIndex);
    else overview('center');
  };
  const escape = useEffectEvent(() => {
    if (eye) overview(preset || 'center');
    else if (full) toggle();
  });
  useEffect(() => {
    const handle = event => {
      if (!event.defaultPrevented && event.key === 'Escape' && (full || eye)) escape();
    };
    if (full || eye) document.addEventListener('keydown', handle);
    return () => document.removeEventListener('keydown', handle);
  }, [eye, full]);

  const step = delta => sit((povIndex + delta + positions.length) % positions.length);
  const navigate = event => {
    if (embedded && eye && event.key === 'Escape' && !event.nativeEvent.isComposing) {
      event.preventDefault();
      event.stopPropagation();
      overview(preset || 'center');
      return;
    }
    if (event.target.closest('input,select,button:not(.aud-marker),dialog')) return;
    const { key } = event;
    if (eye && ['ArrowLeft', 'ArrowRight'].includes(key)) {
      event.preventDefault();
      step(key === 'ArrowLeft' ? -1 : 1);
      return;
    }
    if (key === 'Enter' || key === ' ') {
      event.preventDefault();
      if (!event.repeat) {
        if (key === 'Enter' && !eye) sit(activeIndex);
        else choose(active.id);
      }
      return;
    }
    if (key === '+' || key === '-') {
      event.preventDefault();
      viewer.current?.zoomBy(key === '+' ? 1.18 : 1 / 1.18);
      return;
    }
    if (!key.startsWith('Arrow') && key !== 'Home' && key !== 'End') return;
    event.preventDefault();
    const coords = layout.seats.map(item => ({
      id: item.id,
      row: item.rowIndex,
      column: item.colIndex,
      width: item.span,
      disabled: item.state !== 'available',
    }));
    const next = adjacentSeat(
      key,
      coords.find(s => s.id === active.id),
      coords,
    );
    if (!next) return;
    if (eye) sitAt(byId.get(next.id));
    else {
      focus(next.id);
      const marker = stage.current.querySelector(`[data-index="${coords.indexOf(next)}"]`);
      if (marker?.style.visibility === 'hidden') overview('top');
      if (labels) marker?.focus({ preventScroll: true });
    }
  };

  return (
    <section
      ref={wrapper}
      aria-label="Phòng chiếu 3D"
      className={`auditorium${full ? ' auditorium--expanded' : ''}${eye ? ' is-seated' : ''}${!labels ? ' no-numbers' : ''}${youtube ? ' has-youtube' : ''}`}
      data-ready={ready}
      data-dim={dim || undefined}
      data-view={eye ? 'seat' : preset || 'orbit'}
      onKeyDown={navigate}
    >
      <div className="aud-scene">
        <div
          ref={stage}
          className="aud-stage"
          role="group"
          tabIndex={0}
          aria-label="Sơ đồ ghế 3D. Dùng phím mũi tên để di chuyển, phím cách để chọn, Enter để xem từ ghế."
        >
          <Markers layout={layout} selected={selected} current={active.id} choose={choose} focus={focus} />
        </div>
        {youtube && <div className="aud-projection" ref={projection} hidden />}
        <div className="aud-peek" aria-hidden="true">
          <canvas width="420" height="222" />
          {hoverLabel && (
            <div>
              <strong>Ghế {hoverLabel}{info.span === 2 && ' · Đôi'}</strong>
              <span>{statusText[info.state] || formatVND(info.seat.GiaVeTinhToan)}</span>
            </div>
          )}
        </div>
        {!ready && (
          <div className="aud-loader" role="status">
            <span className="client-loader" />
            Đang mở phòng chiếu…
          </div>
        )}
        <div className="aud-tools">
          {eye ? (
            <Control
              icon={ArrowLeft}
              className="aud-return"
              label="Về sơ đồ ghế"
              onClick={() => overview(preset || 'center')}
            >
              Sơ đồ
            </Control>
          ) : (
            <div className="aud-group aud-presets" role="group" aria-label="Góc máy">
              {views.map(([id, name, Icon]) => (
                <Control key={id} icon={Icon} label={name} active={preset === id} onClick={() => overview(id)}>
                  {!['left', 'right'].includes(id) && <span>{name}</span>}
                </Control>
              ))}
            </div>
          )}
          <div className="aud-group">
            {eye && active.rowIndex > 0 && (
              <Control
                icon={UsersRound}
                label="Mô phỏng khán giả"
                active={audience}
                onClick={() => changeView({ audience: !audience })}
              />
            )}
            {!eye && (
              <Control icon={Hash} label="Hiện số ghế" active={labels} onClick={() => setLabels(!labels)} />
            )}
            <Control
              icon={dim ? LightbulbOff : Lightbulb}
              label={dim ? 'Bật đèn rạp' : 'Tắt đèn rạp'}
              active={dim}
              onClick={() => changeView({ dim: !dim })}
            />
            {(!embedded || expanded) && <Control
              icon={expanded ? Minimize2 : Maximize2}
              label={expanded ? 'Thoát toàn màn hình' : 'Toàn màn hình'}
              onClick={toggle}
            />}
          </div>
        </div>
        {!eye && (
          <div className="aud-group aud-zoom" role="group" aria-label="Thu phóng">
            <Control icon={Plus} label="Phóng to" onClick={() => viewer.current?.zoomBy(1.2)} />
            <Control icon={Minus} label="Thu nhỏ" onClick={() => viewer.current?.zoomBy(1 / 1.2)} />
          </div>
        )}
        {eye && (
          <div className="aud-angle">
            <span>Góc nhìn mô phỏng</span>
            <strong>{angles.screenAngle}°</strong>
            <span>Lệch tâm {angles.offCenter}°</span>
          </div>
        )}
      </div>

      {projectFilm && !ready && <div className="aud-film" aria-hidden="true" />}
      {ready && projectFilm && (youtube ? (
        <YouTubeProjection key={trailer} viewer={viewer} screen={projection} trailer={trailer}
          title={film?.TenPhim || movie?.title} embedded={embedded}
          refocus={refocusScreen}
          onDirect={source ? () => setRequestedPlayer('') : null} />
      ) : (
        <AuditoriumFilm key={source} viewer={viewer} source={source} trailer={trailer} embedded={embedded}
          onYouTube={() => setRequestedPlayer(trailer)} />
      ))}
      <div className="aud-dock">
        {eye ? (
          <>
            <div className="aud-seek">
              <Control icon={ChevronLeft} label="Vị trí trước" onClick={() => step(-1)} />
              <label>
                <span>
                  <strong>Ghế {eye.label}</strong>
                  <small>{statusText[active.state] || formatVND(active.seat.GiaVeTinhToan)}</small>
                </span>
                <ChevronDown size={14} aria-hidden="true" />
                <select
                  aria-label="Đổi góc nhìn theo ghế"
                  value={povIndex}
                  onChange={e => sit(Number(e.target.value))}
                >
                  {positions.map((p, i) => (
                    <option key={p.label} value={i}>
                      Ghế {p.label} ·{' '}
                      {statusText[byId.get(p.id).state] || formatVND(byId.get(p.id).seat.GiaVeTinhToan)}
                    </option>
                  ))}
                </select>
              </label>
              <Control icon={ChevronRight} label="Vị trí sau" onClick={() => step(1)} />
            </div>
            <p className="aud-view-detail" aria-live="polite">
              {typeText[active.kind]} {active.span === 2 ? active.label : ''} ·{' '}
              {statusText[active.state] || formatVND(active.seat.GiaVeTinhToan)}
            </p>
            <button
              className="aud-action"
              type="button"
              disabled={active.state !== 'available'}
              aria-pressed={picked}
              onClick={() => choose(active.id, eye.side)}
            >
              {picked ? <Check size={16} /> : null}
              {statusText[active.state] || `${picked ? 'Bỏ' : embedded && selected.size ? 'Thêm' : 'Chọn'} ${active.label}`}
            </button>
          </>
        ) : (
          <>
            <div className="aud-info" aria-live="polite">
              {hovered || last || focusId ? (
                <>
                  <strong>
                    Ghế {info.label} · {typeText[info.kind]}
                  </strong>
                  <span>
                    {statusText[info.state] || `${info.capacity} người · ${formatVND(info.seat.GiaVeTinhToan)}`}
                  </span>
                </>
              ) : (
                <>
                  <strong>Kéo để xoay</strong>
                  <span className="aud-touch">Nhấn giữ để xem</span>
                  <span className="aud-mouse">Rê chuột để xem từ ghế</span>
                </>
              )}
            </div>
            <button type="button" className="aud-action" disabled={!ready} onClick={() => sit(activeIndex)}>
              {last || focusId ? <Eye size={17} /> : <ScanEye size={17} />}
              Xem từ {positions[activeIndex]?.label}
            </button>
          </>
        )}
      </div>
    </section>
  );
}

// Availability and prices update independently of the physical room. Keep one
// canvas and one set of GPU buffers for as long as that room stays the same.
export default function SeatMap3D({ data, selectedSeats = [], ...props }) {
  const layout = useMemo(() => buildSeatMap3DLayout(data), [data]);
  if (!layout.seats.length)
    return (
      <p className="map-message" role="status">
        Suất này chưa có sơ đồ ghế.
      </p>
    );
  const key = [
    data?.SuatChieu?.MaSuatChieu,
    data?.Phim?.MaPhim,
    layout.totalRows,
    layout.totalColumns,
    ...layout.seats.map(s => `${s.id}:${s.rowIndex},${s.colIndex},${s.span}`),
  ].join('|');
  return <Auditorium key={key} layout={layout} film={data.Phim} selectedSeats={selectedSeats} {...props} />;
}
