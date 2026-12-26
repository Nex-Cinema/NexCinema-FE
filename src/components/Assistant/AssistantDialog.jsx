import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUp, ArrowUpRight, AudioLines, Mic, Pencil, PhoneCall, RotateCcw, SlidersHorizontal, UsersRound, X } from 'lucide-react';
import useAssistant from '../../hooks/customer/useAssistant';
import { isCustomer } from '../../api/authApi';
import { criteriaFor, reviewRequest } from '../../utils/assistantHelper';
import { changeSurface } from '../../utils/viewMotion';
import BaseModal from '../common/BaseModal';
import ChatMarkdown from './ChatMarkdown';
import ChatInlineCards from './ChatInlineCards';
import CallScreen, { CallBar } from './CallScreen';
import MicrophonePicker from './MicrophonePicker';
import CallBooking from './CallBooking';
import CallCompanion from './CallCompanion';
import CallSeats from './CallSeats';

const BookingFlow = lazy(() => import('../../pages/Client/MovieDetails/BookingFlow'));

const llmStarters = [
  'Rạp mình đang chiếu & sắp chiếu phim gì?',
  'Tìm 2 vé tối nay, ghế giữa, dưới 250k',
  'Chính sách giữ ghế và hoàn tiền thế nào?',
  'Inception có khó hiểu không? Đừng kể kết nhé.',
];
const basicStarters = [
  'Phim sắp chiếu',
  'Rạp đang chiếu phim gì?',
  'Hai vé tối nay dưới 250k',
  'Chính sách giữ ghế và hoàn tiền',
];
const refinements = ['Rẻ nhất', 'Ghế giữa', 'Nội dung phim', 'Ghế đôi', 'Phim tương tự', 'Ghế VIP', 'Phim khác', 'Gần lối đi'];

const AssistantDialog = ({ request, history, onClose }) => {
  const navigate = useNavigate();
  const { plan, pending, messages, voice, send: query, reset, error, retry, editable, amend,
    reservation, seating, showSeats, prepare } = useAssistant(request, history);
  const { booking } = reservation;
  const mapVisible = Boolean(seating.room?.visible);
  const [releaseIntent, setReleaseIntent] = useState(null);
  const [draft, setDraft] = useState('');
  const [correction, setCorrection] = useState(null);
  const correcting = editable && correction === editable;
  const field = useRef(null);
  const lastUser = messages.findLastIndex(item => item.role === 'user');
  const log = useRef(null);
  const frame = useRef(null);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const fit = () => frame.current?.style.setProperty('--visible-height', `${Math.round(viewport.height)}px`);
    fit();
    viewport.addEventListener('resize', fit);
    return () => viewport.removeEventListener('resize', fit);
  }, []);
  const inCall = voice.status !== 'off';
  const active = Boolean(messages.length);
  const [picker, setPicker] = useState(null);
  const [collapsed, setCollapsed] = useState(null);
  const fullCall = inCall && (!collapsed || collapsed !== voice.session);
  const prepareVisible = inCall && voice.ticketVisible && !pending && !error
    ? () => prepare('selected') : undefined;
  const pickMic = () => setPicker(inCall ? voice.session : 'before');
  const hideMic = () => changeSurface('mic-close', () => setPicker(null));
  const start = (realtime, browser) => changeSurface('dial', () => {
    if (frame.current?.isConnected && !document.hidden) voice.start(realtime, browser);
  });
  const hangUp = () => voice.stop(resetCall => changeSurface('hangup', resetCall));
  const minimize = () => changeSurface('minimize', () => setCollapsed(voice.session));
  const expand = () => changeSurface('expand', () => setCollapsed(null));
  const { preferences } = plan;
  const send = (...args) => {
    if (correcting) {
      setCorrection(null);
      setDraft('');
    }
    return query(...args);
  };
  const compare = () => send('So sánh', undefined, undefined, true);
  const realTime = voice.liveAvailable;
  const llmChatActive = Boolean(voice.modes?.realtime && localStorage.getItem('userRole') !== 'ADMIN');
  const basicMode = Boolean(voice.modes && !voice.modes.realtime);
  const customerLoggedIn = isCustomer();
  const starters = llmChatActive
    ? (customerLoggedIn
        ? [
            'Vé vừa thanh toán của tôi',
            'Lịch sử đặt vé & thống kê của tôi',
            'Rạp mình đang chiếu & sắp chiếu phim gì?',
            'Tìm 2 vé tối nay, ghế giữa, dưới 250k',
          ]
        : llmStarters)
    : basicStarters;
  const hasFilters = Boolean(plan.offers?.length || plan.movieTitle || criteriaFor(plan).length > 0);

  // Always auto-scroll smoothly to the newest message at the bottom like a chatbot.
  useLayoutEffect(() => {
    if (!log.current || fullCall) return;
    log.current.scrollTop = log.current.scrollHeight;
  }, [messages, pending, error, fullCall]);

  useLayoutEffect(() => {
    if (!fullCall && inCall && !booking && !mapVisible) frame.current?.querySelector('.mini-resume')?.focus({ preventScroll: true });
  }, [fullCall, inCall, booking, mapVisible]);

  const close = () => {
    voice.stop(() => changeSurface('dismiss', () => onClose({ plan, messages })));
  };
  const backFromBooking = () => {
    if (!booking) {
      seating.hide();
      setCollapsed(null);
      return;
    }
    if (booking.login) return reservation.toggleLogin(false);
    if (booking.phase === 'held') return setReleaseIntent(releaseIntent ? null : 'close');
    if (['checking', 'releasing'].includes(booking.phase)) return;
    setReleaseIntent(null);
    reservation.dismiss();
    seating.hide();
    setCollapsed(null);
  };
  const editSpeech = () => {
    setCorrection(editable);
    setDraft(editable.text);
    field.current?.focus();
    requestAnimationFrame(() => field.current?.select());
  };
  const cancelEdit = () => {
    setCorrection(null);
    setDraft('');
    field.current?.focus();
  };
  const restart = () => {
    setCorrection(null);
    setDraft('');
    reset();
  };
  const submit = (event) => {
    event.preventDefault();
    if (!draft.trim()) return;
    if (inCall && voice.cloudCall) {
      if (!voice.sendText(draft.trim(), Boolean(correcting))) return;
    } else if (correcting) amend(draft.trim());
    else send(draft.trim(), undefined, undefined, true);
    setCorrection(null);
    setDraft('');
  };
  function review(offer) {
    if (inCall) {
      showSeats(offer);
      return;
    }
    onClose({ plan, messages });
    navigate(`/booking/${offer.showtimeId}`, { state: { ticketSelection: reviewRequest(offer) } });
  }
  const openMovie = (movieId) => {
    onClose({ plan, messages });
    navigate(`/movie/${movieId}`);
  };
  const openBookings = (tab) => {
    onClose({ plan, messages });
    navigate('/profile', { state: { activeTab: tab } });
  };
  const removeFilter = (fields) => {
    const next = { ...preferences };
    fields.forEach(f => delete next[f]);
    send('', next);
  };

  const companion = (booking || mapVisible) && <CallCompanion voice={voice} messages={messages} pickMic={pickMic}
    hangUp={hangUp} start={start} privateInput={booking?.login} checkout={['ticket', 'payment'].includes(booking?.phase)}
    onExpand={!booking ? backFromBooking : undefined}
    onClose={['checking', 'releasing', 'payment'].includes(booking?.phase) ? undefined :
      booking?.phase === 'ticket' ? close : backFromBooking} />;
  const micPicker = picker && picker === (inCall ? voice.session : 'before') &&
    <MicrophonePicker voice={voice} onClose={hideMic} />;
  if (['payment', 'ticket'].includes(booking?.phase)) {
    const { offer, slot, seats, result, phase } = booking;
    const { timer } = reservation;
    const chooseSeats = async () => {
      if (await reservation.release()) showSeats(offer, true);
    };
    return <BaseModal native isOpen panelClassName="call-checkout" ariaLabel="Hoàn tất đặt vé"
      onClose={() => { if (phase === 'ticket') close(); }}>
      <div ref={frame} className="call-checkout-frame">
        {companion}
        <div className="call-checkout-page" key={phase}>
          <Suspense fallback={<p className="client-page-state" role="status">Đang mở vé…</p>}>
            <BookingFlow stage={phase} movie={offer.movie} selectedDateId={offer.date} currentSlot={slot}
              confirmedSeats={seats} confirmedTotalPrice={offer.total} heldSeatIds={timer.heldSeatIds}
              maSuatChieu={offer.showtimeId} timeLeft={timer.timeLeft} syncDeadline={timer.syncDeadline}
              onClearHold={timer.clearHold} onSetHoldAutoExpirePaused={timer.setHoldAutoExpirePaused}
              onExitCheckout={close}
              bookingResult={result} onBackFromPayment={chooseSeats} onPaymentSuccess={reservation.paid}
              onCallUpdate={voice.inform} onHome={() => { close(); navigate('/'); }} />
          </Suspense>
        </div>
      </div>
      {micPicker}
    </BaseModal>;
  }

  return (
    <BaseModal native isOpen panelClassName={booking || mapVisible ? 'concierge in-call call-workspace' :
      fullCall ? 'concierge in-call' : 'concierge chat-drawer'}
      ariaLabel="Trợ lý đặt vé Nex AI" onClose={booking || mapVisible ? backFromBooking : close}>
      <div ref={frame} className="concierge-frame">
        {booking || mapVisible ? <div className="call-booking">
          {companion}
          {booking ? <CallBooking reservation={reservation} voice={voice} onBack={backFromBooking}
            onMap={() => showSeats(booking.offer, booking.phase !== 'review')}
            onClose={close} releaseIntent={releaseIntent} setReleaseIntent={setReleaseIntent} /> :
            <CallSeats seating={seating} plan={plan} showSeats={showSeats} voice={voice} onBack={backFromBooking}
              pending={pending} onPrepare={() => prepare('selected')} />}
        </div> :
          fullCall ? <CallScreen voice={voice} pickMic={pickMic} minimize={minimize} hangUp={hangUp}
            messages={messages} plan={plan} pending={pending} error={error} onPrepare={prepareVisible} onMap={showSeats} /> : <>
          <header className="concierge-header">
            <div className="assistant-mark"><AudioLines size={21} /></div>
            <div className="drawer-title">
              <h2>Nex AI</h2>
              <p>{llmChatActive ? 'Trợ lý điện ảnh & đặt vé' : basicMode ? 'Chế độ trợ lý cơ bản' : 'Đang kết nối…'}</p>
            </div>
            {(realTime || voice.modes?.local) && !inCall && (
              <button type="button" onClick={() => start(Boolean(realTime))} className="header-call-btn"
                title={realTime ? 'Gọi thoại Nex AI' : voice.source} aria-label="Gọi Nex AI">
                <PhoneCall size={15} /><span>Gọi</span>
              </button>
            )}
            <button type="button" onClick={restart} className="restart-chat" aria-label="Cuộc trò chuyện mới" title="Cuộc trò chuyện mới">
              <RotateCcw size={15} /><span>Mới</span>
            </button>
            <button type="button" className="icon-control" aria-label="Đóng trợ lý" onClick={close}><X size={20} /></button>
          </header>
          {basicMode && (
            <div className="drawer-mode-banner" role="note">
              Chế độ cơ bản · Tra phim đang/sắp chiếu, suất chiếu, giá vé và chính sách rạp.
            </div>
          )}
          <div className="concierge-body drawer-body">
            <div className="conversation">
              <div className="conversation-log" ref={log} tabIndex={0} role="log" aria-label="Hội thoại">
                {!active && !inCall && <div className="conversation-welcome">
                  <h3>Mình giúp gì được cho bạn?</h3>
                  <p>{llmChatActive
                    ? 'Hỏi về phim đang/sắp chiếu, review, chính sách rạp, vé của bạn hoặc tìm suất chiếu nhanh.'
                    : 'Tra phim đang/sắp chiếu, tìm suất & ghế liền nhau, hoặc xem chính sách giữ ghế và hoàn tiền.'}</p>
                  <div>
                    {starters.map(text => <button type="button" key={text} onClick={() => send(text, undefined, undefined, true)}>
                      <span>{text}</span><ArrowUpRight size={16} />
                    </button>)}
                  </div>
                </div>}
                {messages.map((msg, index) => (
                  <div key={index} className={`message ${msg.role}`}>
                    {msg.role === 'assistant' && <AudioLines size={17} aria-label="Nex" />}
                    {msg.role === 'user' && msg.spoken && index === lastUser && editable?.text === msg.text && editable.turn === msg.turn && !pending &&
                      <button type="button" aria-label="Sửa câu vừa nói" className="edit-speech" title="Sửa câu vừa nói" onClick={editSpeech}>
                        <Pencil size={14} />
                      </button>}
                    {msg.role === 'user' ? (
                      <p>
                        {msg.spoken && <Mic size={13} aria-label={msg.turn ? 'Bản chép tự động' : 'Giọng nói'} />}
                        {msg.text}
                        {msg.uncertain && <small className="speech-uncertain">Có thể chưa nghe rõ</small>}
                      </p>
                    ) : (
                      <div className="assistant-bubble">
                        <ChatMarkdown text={msg.text} />
                        <ChatInlineCards
                          message={msg}
                          pending={pending}
                          isCustomer={customerLoggedIn}
                          onReview={review}
                          onAlternative={option => send('', option.preferences, option.label)}
                          onCompare={compare}
                          onOpenMovie={openMovie}
                          onFindShowtimes={title => send(`Tìm suất phim ${title}`, undefined, undefined, true)}
                          onOpenBookings={openBookings}
                        />
                      </div>
                    )}
                  </div>
                ))}
                {error && (
                  <div className="drawer-error" role="alert">
                    <p>{error}</p>
                    <button type="button" onClick={retry}>Thử lại</button>
                  </div>
                )}
                {pending && active && <span role="status" className="plan-loading">Nex AI đang trả lời…</span>}
              </div>
              {hasFilters && <div className="criteria">
                <label><UsersRound size={13} /><select disabled={pending} value={preferences.people || 2} aria-label="Số người"
                  onChange={event => send('', { ...preferences, people: Number(event.target.value) })}>
                  {Array.from({ length: 8 }, (_, i) => <option key={i} value={i + 1}>{i + 1} người</option>)}
                </select></label>
                {criteriaFor(plan).map(([key, label, ...related]) => (
                  <button key={key} type="button" disabled={pending} onClick={() => removeFilter([key, ...related])} aria-label={`Bỏ lọc ${label}`}>
                    <span>{label}</span><X size={12} />
                  </button>
                ))}
              </div>}
            </div>
            <div className="conversation-input">
              {correcting && <div className="editing-speech">
                <span><Pencil size={13} /> Sửa câu vừa nói</span>
                <button type="button" onClick={cancelEdit}>Hủy sửa</button>
              </div>}
              {llmChatActive && customerLoggedIn && !inCall && !correcting && (
                <div className="refinements personal-chips">
                  <button disabled={pending} type="button" onClick={() => send('Vé vừa thanh toán của tôi', undefined, undefined, true)}>Vé vừa thanh toán</button>
                  <button disabled={pending} type="button" onClick={() => send('Lịch sử đặt vé của tôi', undefined, undefined, true)}>Lịch sử đặt vé</button>
                </div>
              )}
              {hasFilters && active && !inCall && !correcting && <div className="refinements">
                {plan.offers?.length > 1 && <button type="button" onClick={compare} disabled={pending}>So sánh</button>}
                {refinements.map(label => <button disabled={pending} key={label} type="button" onClick={() => send(label, undefined, undefined, true)}>{label}</button>)}
              </div>}
              {voice.browserPrompt && (
                <div className="mic-choice" role="group" aria-label="Dùng mic của trình duyệt">
                  <p>Giọng nói của rạp đang tắt. Trình duyệt có thể gửi âm thanh đến dịch vụ nhận dạng của họ. Chỉ bật cho một câu?</p>
                  <div>
                    <button type="button" className="client-primary-button" onClick={() => start(false, true)}>Dùng mic một lần</button>
                    <button type="button" className="client-secondary-button" onClick={voice.stop}>Nhắn tin</button>
                  </div>
                </div>
              )}
              {voice.endedByNex && !inCall && <p role="status" className="nex-ended">Nex AI đã gác máy</p>}
              {voice.error && <p role="alert" className="voice-error">{voice.error}
                {realTime && voice.modes?.local && <button type="button" onClick={() => start(false)}>Tra vé bằng mic của rạp</button>}
              </p>}
              {inCall && <CallBar voice={voice} expand={expand} pickMic={pickMic} hangUp={hangUp} />}
              <form onSubmit={submit} className="conversation-form">
                <input ref={field} autoComplete="off" placeholder={inCall ? 'Nhắn trong cuộc gọi…' : 'Hỏi phim, suất chiếu, chính sách…'} value={draft} maxLength={320}
                  aria-label="Nhắn cho Nex" onChange={event => setDraft(event.target.value)} />
                {draft.trim() ? <button type="submit" className="icon-control" disabled={voice.cloudCall && ['starting', 'reconnecting'].includes(voice.status)} aria-label="Gửi tin nhắn"><ArrowUp size={20} /></button>
                  : !inCall && !voice.browserPrompt && !correcting && <button type="button" className="icon-control" disabled={pending}
                    onClick={() => start(true)} aria-label="Bật mic">
                    <Mic size={19} />
                  </button>}
              </form>
              {!inCall && (realTime || voice.modes?.local) && <div className="speech-source">
                <button type="button" className="choose-mic" aria-label="Chọn mic" onClick={pickMic}>
                  <SlidersHorizontal size={14} /><span>{voice.micLabel || 'Chọn mic'}</span>
                </button>
                <span className="drawer-privacy">Chỉ đọc · Không tự giữ/hủy vé</span>
              </div>}
              {!inCall && voice.health && <details className="call-report">
                <summary>Chi tiết cuộc gọi · {voice.health.code}</summary>
                <p>Nex nhận {voice.health.metrics.starts} lượt nói, phát {voice.health.metrics.replies} lượt âm thanh.
                  {voice.health.metrics.unclear > 0 && ' Có ' + voice.health.metrics.unclear + ' lượt chưa chép rõ.'}</p>
                <p>Chữ có biểu tượng mic là bản chép tự động. Nhật ký kỹ thuật chỉ lưu số liệu cuộc gọi.</p>
              </details>}
            </div>
          </div>
        </>}
      </div>
      {micPicker}
    </BaseModal>
  );
};

export default AssistantDialog;
