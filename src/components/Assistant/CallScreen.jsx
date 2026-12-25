import { useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowUp, ArrowUpRight, AudioLines, ChevronDown, ChevronRight, MessageCircle, Mic, MicOff, Phone, SlidersHorizontal,
  Volume2, VolumeX,
} from 'lucide-react';
import MovieImage from '../Client/MovieImage';
import { formatVND } from '../../utils/formatHelper';
import { dayMonth } from '../../utils/cinemaCalendar';
import { activeCaption, stateLabel } from '../../services/voice/presentation';
import SoundWave from './SoundWave';

const source = voice => {
  if (voice.status === 'speaking') return voice.quiet ? 'idle' : 'speaker';
  return !voice.muted && (voice.status === 'listening' || voice.cloudCall) ? 'mic' : 'idle';
};

const CallTime = ({ since }) => {
  const [elapsed, setElapsed] = useState(0);
  useLayoutEffect(() => {
    if (!since) return;
    const tick = () => setElapsed(Math.floor((Date.now() - since) / 1000));
    const timer = setInterval(tick, 1000);
    tick();
    return () => clearInterval(timer);
  }, [since]);
  return <span role="timer" className="call-time">
    {since ? [Math.floor(elapsed / 60), elapsed % 60].map(n => String(n).padStart(2, '0')).join(':') : '···'}
  </span>;
};

// The avatar follows the speaker. This small readout always follows the
// microphone, including while the other party is speaking. No audio routing.
const MicActivity = ({ meter }) => {
  const indicator = useRef(null);
  useLayoutEffect(() => {
    if (!meter) return;
    const node = indicator.current;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame, last = 0;
    const sample = time => {
      frame = requestAnimationFrame(sample);
      if (time - last < (motion.matches ? 180 : 55)) return;
      last = time;
      const values = meter.read('mic');
      if (!values?.length) {
        node.hidden = true;
        return;
      }
      node.hidden = false;
      let energy = 0;
      for (let i = 0; i < values.length; i++) energy += values[i] * values[i];
      const rms = Math.sqrt(energy / values.length);
      const level = Math.min(1, Math.log1p(Math.max(0, rms - 0.002) * 80) / 3);
      node.style.setProperty('--mic-level', level.toFixed(2));
      node.dataset.active = String(level > 0.07);
    };
    frame = requestAnimationFrame(sample);
    return () => cancelAnimationFrame(frame);
  }, [meter]);
  return <i ref={indicator} className="mic-activity" aria-hidden="true" hidden><i /><i /><i /></i>;
};

const CallControls = ({ voice, minimize, hangUp }) => (
  <div className="call-actions">
    <button type="button" disabled={!voice.meter} onClick={voice.toggleMute} className={voice.muted ? 'is-muted' : ''}>
      <span>{voice.muted ? <MicOff size={24} /> : <Mic size={24} />}
        {voice.cloudCall && !voice.muted && voice.micIssue !== 'blocked' && <MicActivity meter={voice.meter} />}
      </span>{voice.muted ? 'Bật mic' : 'Tắt mic'}
    </button>
    <button type="button" onClick={hangUp} className="call-end" aria-label="Dừng" title="Kết thúc cuộc gọi">
      <span><Phone size={28} fill="currentColor" /></span>Kết thúc
    </button>
    <button type="button" onClick={minimize}>
      <span><MessageCircle size={24} /></span>Hội thoại
    </button>
  </div>
);

const CallOffer = ({ offer, onClick }) => (
  <button type="button" className="call-ticket" onClick={onClick}>
    <MovieImage movie={offer.movie} src={offer.movie.image} alt="" priority />
    <span>
      <strong>{offer.movie.title}</strong>
      <small>{offer.time} · {dayMonth(offer.date)} · {offer.seats.map(s => s.label).join(', ')}</small>
    </span>
    <b>{formatVND(offer.total)}</b><ChevronRight size={17} />
  </button>
);

const CallMessage = ({ voice }) => {
  const field = useRef(null);
  const [draft, setDraft] = useState('');
  const [blocked, setBlocked] = useState(false);
  useLayoutEffect(() => { field.current?.focus({ preventScroll: true }); }, []);
  const send = event => {
    event.preventDefault();
    if (!draft.trim()) return;
    if (!voice.sendText(draft.trim())) return setBlocked(true);
    setDraft('');
    setBlocked(false);
    if (window.matchMedia('(pointer: coarse)').matches) field.current?.blur();
  };
  return (
    <form className="call-message" aria-label="Tin nhắn trong cuộc gọi" onSubmit={send}>
      <input ref={field} type="text" aria-label="Nhắn cho Nex" placeholder="Nhắn cho Nex…" maxLength={320}
        enterKeyHint="send" autoComplete="off" value={draft} onChange={event => { setDraft(event.target.value); setBlocked(false); }} />
      <button type="submit" aria-label="Gửi tin nhắn" disabled={!draft.trim() || ['starting', 'reconnecting'].includes(voice.status)}>
        <ArrowUp size={20} />
      </button>
      {blocked && <small role="status">Chờ hết lượt nói rồi gửi lại nhé.</small>}
    </form>
  );
};

export const CallBar = ({ voice, expand, pickMic, hangUp, privateInput, companion, caption, wide }) => {
  const [typing, setTyping] = useState(false);
  const canType = companion && voice.cloudCall && !privateInput;
  const open = canType && typing;
  const resume = useRef(null);
  const close = () => {
    setTyping(false);
    resume.current?.focus({ preventScroll: true });
  };
  const label = canType ? open ? 'Ẩn ô nhắn tin' : 'Nhắn với Nex AI'
    : expand ? 'Mở màn hình cuộc gọi' : 'Cuộc gọi Nex AI';
  return (
    <div className="mini-call" data-typing={open || undefined} onKeyDown={event => {
      if (!open || event.key !== 'Escape' || event.nativeEvent.isComposing) return;
      event.stopPropagation();
      event.preventDefault();
      close();
    }}>
      <button ref={resume} className="mini-resume" type="button" onClick={canType ? open ? close : () => setTyping(true) : expand}
        disabled={!expand && !canType} aria-label={label} aria-expanded={canType ? open : undefined} title={label}>
        <SoundWave meter={voice.meter} source={source(voice)} compact={!wide} />
        <span>
          <strong role="status">{stateLabel(voice)}</strong>
          <span className="mini-detail">
            <CallTime since={voice.connectedAt} />
            {canType && <span className="mini-chat">{open ? <ChevronDown size={14} /> : <MessageCircle size={13} />}
              <span>{open ? 'Thu gọn' : 'Nhắn tin'}</span>
            </span>}
          </span>
        </span>
        {expand && !companion && <ArrowUpRight size={16} />}
      </button>
      {companion && <p className="companion-caption">{privateInput ? 'Mic tạm tắt khi đăng nhập' : caption}</p>}
      {companion && voice.meter && !privateInput &&
        <button type="button" onClick={voice.toggleSound} aria-label={voice.quiet ? 'Bật tiếng Nex AI' : 'Tắt tiếng Nex AI'}>
          {voice.quiet ? <VolumeX size={19} /> : <Volume2 size={19} />}
        </button>}
      {voice.meter && !privateInput && <>
        <button type="button" onClick={pickMic} aria-label="Chọn mic" data-warning={voice.micIssue || undefined}><SlidersHorizontal size={18} /></button>
        <button type="button" onClick={voice.toggleMute} aria-label={voice.muted ? 'Bật mic' : 'Tắt mic'}>
          {voice.muted ? <MicOff size={19} /> : <Mic size={19} />}
        </button>
      </>}
      <button type="button" className="call-end" onClick={hangUp} aria-label="Dừng"><Phone size={19} fill="currentColor" /></button>
      {open && <CallMessage voice={voice} />}
    </div>
  );
};

const CallScreen = ({ voice, minimize, pickMic, hangUp, plan, messages, pending, error, onPrepare, onMap }) => {
  const title = useRef(null);
  useLayoutEffect(() => { title.current?.focus({ preventScroll: true }); }, []);
  const offer = plan.offers.find(item => item.showtimeId === plan.selectedShowtimeId) || plan.offers[0];
  const last = messages.at(-1);
  const transcript = activeCaption(voice, last?.text);
  const speaker = voice.cloudCall && !voice.micIssue && !['speaking', 'searching', 'reconnecting'].includes(voice.status) && {
    heard: voice.line?.uncertain ? 'Lời bạn · Có thể chưa rõ' : 'Lời bạn · Chép tự động',
    typed: 'Bạn', said: 'Nex vừa nói',
  }[voice.line?.state];
  const showOffer = offer && voice.ticketVisible && !pending && !error;
  const listening = voice.status === 'listening';
  const hint = voice.muted && listening ? 'Bật mic để tiếp tục trò chuyện.' : voice.cloudCall
    ? 'Cứ nói khi bạn muốn, kể cả khi mình đang nói.' : 'Bạn muốn xem phim gì?';
  return (
    <section className="call-screen" aria-label="Cuộc gọi Nex AI" data-stage={voice.status}>
      <header className="call-head">
        <button type="button" aria-label="Thu nhỏ cuộc gọi" onClick={minimize}><ChevronDown size={24} /></button>
        <div className="call-duration" data-live={!!voice.connectedAt}>
          <Phone size={14} /><CallTime since={voice.connectedAt} />
        </div>
        <button type="button" disabled={!voice.meter} onClick={voice.toggleSound}
          aria-label={voice.quiet ? 'Bật tiếng Nex AI' : 'Tắt tiếng Nex AI'} className={voice.quiet ? 'is-muted' : ''}>
          {voice.quiet ? <VolumeX size={21} /> : <Volume2 size={21} />}
        </button>
      </header>
      <div className="call-identity">
        <div className="call-visual"><SoundWave source={source(voice)} meter={voice.meter} /></div>
        <div className="call-contact">
          <h2 tabIndex={-1} ref={title}>Nex AI</h2>
          <div role="status" className="call-status"><span key={stateLabel(voice)}>{stateLabel(voice)}</span></div>
        </div>
      </div>
      <div className="call-detail">
        {showOffer ? <>
          {voice.cloudCall && voice.status === 'speaking' && <p className="offer-subtitle">{transcript}</p>}
          <CallOffer offer={offer} onClick={onMap ? () => onMap(offer) : minimize} />
          {onPrepare && (!plan.comparison || plan.selectedShowtimeId) &&
            <button type="button" className="call-prepare" onClick={onPrepare}>
              <AudioLines size={16} /> Chốt suất này <ChevronRight size={15} />
            </button>}
        </> :
          <>
            {speaker && !(voice.muted && listening) && <span className="caption-speaker">{speaker}</span>}
            <p className="call-caption">{(voice.muted && listening ? hint : transcript) || error || hint}</p>
          </>}
      </div>
      <div className="call-footer">
        <button className="call-device" disabled={!voice.meter} type="button" aria-label="Chọn mic" onClick={pickMic}>
          <SlidersHorizontal size={16} /><span key={voice.micLabel}>{voice.micIssue && !voice.muted ? 'Kiểm tra mic' : voice.micLabel || 'Mic mặc định'}</span><ChevronDown size={16} />
        </button>
        <CallControls voice={voice} minimize={minimize} hangUp={hangUp} />
        <p>{voice.source}</p>
      </div>
    </section>
  );
};

export default CallScreen;
