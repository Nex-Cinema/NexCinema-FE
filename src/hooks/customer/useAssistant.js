import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { capabilities, discuss, planVisit } from '../../api/assistantApi';
import { insertMessage } from '../../services/voice/recognition';
import { voiceControl } from '../../services/voice/commands';
import { canChat, dialogueContext, reviewOffer } from '../../services/voice/dialogue';
import { clearAssistantSession, loadAssistantSession, saveAssistantSession } from '../../utils/assistantStorage';
import useVoiceSession from './useVoiceSession';
import useCallBooking from './useCallBooking';
import useCallSeats from './useCallSeats';
import { previewConflict } from '../../services/voice/seatView';
import { explicitHold, seatFacts } from '../../services/voice/seatSelection';
import { sampleCinema } from '../../utils/hostedPreview';
import { isCustomer } from '../../api/authApi';

const empty = { preferences: {}, offers: [] };

/** A single finite conversation shared across typing, local speech and WebRTC. */
const useAssistant = (request, history) => {
  const fresh = Boolean(request.preferences || request.message);
  const initialSession = fresh ? { messages: [], plan: { ...empty, preferences: request.preferences || {} } }
    : (history?.messages?.length ? history : loadAssistantSession());
  const [messages, setMessages] = useState(() => initialSession.messages || []);
  const [plan, setPlan] = useState(() => initialSession.plan || empty);
  const [editable, setEditable] = useState(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [modes, setModes] = useState(null);
  const config = useRef(null);
  const getModes = useCallback(() => config.current, []);
  useEffect(() => {
    const controller = new AbortController();
    config.current = capabilities(controller.signal).catch(() => ({ local: false, realtime: false }));
    config.current.then(value => { if (!controller.signal.aborted) setModes(value); });
    return () => controller.abort();
  }, []);
  const latest = useRef(plan);
  const reservation = useCallBooking();
  const { present, dismiss, booking, requestHold, readBooking, editable: canEdit } = reservation;
  const seating = useCallSeats(Boolean(booking));
  const { open, clear, read, edit, room } = seating;
  const painted = useRef(null);
  const latestStatus = useRef(null);
  const usable = useRef(true);
  const choose = useCallback(showtimeId => {
    latest.current = { ...latest.current, selectedShowtimeId: showtimeId };
    setPlan(latest.current);
  }, []);
  const showSeats = useCallback(async (offer, reload = false) => {
    if (!offer || !canEdit()) return;
    dismiss();
    choose(offer.showtimeId);
    return open(offer, reload);
  }, [choose, dismiss, canEdit, open]);

  const selectSeats = useCallback(async (action, labels, signal) => {
    if (!canEdit()) return { status: readBooking()?.phase === 'held' ? 'held' : 'busy' };
    const offer = usable.current && reviewOffer(latest.current, 'selected');
    if (!offer || signal?.aborted) return { status: 'missing' };
    const active = await showSeats(offer);
    if (signal?.aborted || !active?.map || active !== read() || !canEdit()) return { status: 'unavailable' };
    return edit(action, labels);
  }, [canEdit, showSeats, read, edit, readBooking]);

  const beginTurn = useCallback(() => {
    const active = readBooking();
    if (active?.phase === 'held') {
      const seconds = Math.max(0, Math.ceil((active.until - Date.now()) / 1000));
      latestStatus.current?.('Cập nhật màn hình. Giữ chỗ còn ' + seconds + ' giây. Chưa thanh toán.');
    }
    if (!sampleCinema || !isCustomer() || !painted.current || !usable.current) return;
    return { shown: painted.current, account: localStorage.getItem('userCode') };
  }, [readBooking]);

  const prepare = useCallback((choice, intent = 'review', evidence) => {
    if (!canEdit()) return { status: readBooking()?.phase === 'held' ? 'held' : 'busy' };
    const original = usable.current && reviewOffer(latest.current, choice);
    if (!original) return { status: 'missing' };
    const draft = read();
    const matching = draft?.source.showtimeId === original.showtimeId;
    const conflict = matching && previewConflict(draft);
    if (conflict) return { status: 'preview_only', issue: conflict };
    if (matching && (!draft.map || draft.issue || draft.loading)) {
      if (!draft.visible && !draft.loading) showSeats(original);
      return { status: 'selection_changed', issue: draft.issue || 'Đang kiểm tra sơ đồ. Hãy xem lại lựa chọn.' };
    }
    const offer = matching ? draft.offer : original;
    const fromVoice = intent === 'hold' && evidence && choice === 'selected';
    // Do not convert a stale spoken confirmation into a hold for another
    // show or a newly selected seat. The user can always review it again.
    if (fromVoice && (evidence.shown !== offer || painted.current !== offer)) return { status: 'selection_changed' };
    const result = present(offer);
    if (result.status !== 'review') return result;
    choose(offer.showtimeId);
    if (fromVoice && sampleCinema && matching && !draft.offline && !result.signInRequired
      && evidence.account && evidence.account === localStorage.getItem('userCode')
      && evidence.current() && explicitHold(evidence.heard, draft)) {
      return requestHold(offer, evidence);
    }
    return result;
  }, [present, choose, read, canEdit, readBooking, requestHold, showSeats]);
  const recent = useRef(messages);
  useEffect(() => { recent.current = messages; }, [messages]);
  const getContext = useCallback(() => dialogueContext(recent.current, latest.current, 16), []);
  useEffect(() => {
    saveAssistantSession({ messages, plan });
  }, [messages, plan]);
  const readTopic = useCallback(() => {
    const plan = latest.current;
    const current = read()?.offer || reviewOffer(plan, 'selected');
    const tickets = Boolean(current || plan.offers.length || plan.movieTitle || plan.preferences.movieId || plan.preferences.similarTo);
    return {
      locked: !canEdit(), tickets, title: current?.movie.title, genres: current?.movie.genres,
      engaged: tickets || recent.current.some(message => message.role === 'user'),
    };
  }, [canEdit, read]);
  const current = useRef(null);
  const lastInput = useRef(null);

  const transcript = useCallback((role, text, spoken = true, details = {}) => {
    const { turn, uncertain, correcting } = details;
    if (turn && role === 'user') {
      setEditable(spoken ? { text, turn, previous: latest.current } : null);
    }
    setMessages(previous => {
      const last = correcting ? previous.findLastIndex(item => item.role === 'user') : -1;
      const before = last >= 0 && previous[last].spoken ? previous.slice(0, last) : previous;
      return insertMessage(before, { role, text, spoken, turn, uncertain });
    });
  }, []);

  const ask = useCallback(async (message, options = {}) => {
    current.current?.abort();
    const controller = new AbortController();
    current.current = controller;
    const cancel = () => controller.abort();
    if (options.signal?.aborted) return;
    options.signal?.addEventListener('abort', cancel, { once: true });
    const keepBooking = !canEdit();
    if (!keepBooking) dismiss();
    usable.current = false;
    if (options.genre && !keepBooking) {
      // Expire the old show immediately, including its hold evidence. A
      // failed or interrupted search must not bring the rejected seats back.
      const preferences = { ...latest.current.preferences, genre: options.genre };
      for (const key of ['movieId', 'unknownTitle', 'showtimeId', 'similarTo', 'theme', 'places', 'row']) delete preferences[key];
      latest.current = { preferences, offers: [] };
      painted.current = null;
      clear();
      setPlan(latest.current);
    }
    const previous = options.previous || latest.current;
    const preferences = options.preferences || previous.preferences;
    if (!options.retry && !options.fromTool) setEditable(options.spoken ? { text: message, previous } : null);
    const context = options.context || (options.typed ? getContext() : null);
    lastInput.current = { message, preferences, previous, context };
    const display = options.label || message;
    if (!options.fromTool && !options.retry && display && !options.silent) transcript('user', display, options.spoken || false);
    setError('');
    setPending(true);
    try {
      const input = {
        message, preferences, choices: previous.offers.map(offer => offer.showtimeId),
        focus: previous.selectedShowtimeId, narrate: Boolean(options.narrate), period: options.period,
      };
      const modes = context && await config.current;
      controller.signal.throwIfAborted();
      const result = canChat(modes)
        ? await discuss(input, context, controller.signal, modes.privateVoice)
        : await planVisit(input, controller.signal);
      if (controller.signal.aborted) return;
      usable.current = true;
      // Do not retain audio buffers in conversation history.
      if (!result.replyOnly && !keepBooking && canEdit()) {
        latest.current = { ...result, audio: undefined };
        setPlan(latest.current);
        const picked = reviewOffer(latest.current, 'selected');
        // Start the map in parallel. Speaking the result never waits for it.
        if ((options.fromTool || options.inCall) && picked) open(picked, true);
        else clear();
      }
      if (!options.fromTool && !options.silent && result.message) {
        const cardData = {
          ...(!result.replyOnly && result.offers?.length ? { offers: result.offers } : {}),
          ...(result.alternatives?.length ? { alternatives: result.alternatives } : {}),
          ...(result.cards?.length ? { cards: result.cards } : {}),
          ...(result.heading ? { heading: result.heading } : {}),
          ...(result.semantic ? { semantic: true } : {}),
          ...(result.comparison ? { comparison: true } : {}),
          ...(result.preferences ? { preferences: result.preferences } : {}),
        };
        setMessages(prev => insertMessage(prev, { role: 'assistant', text: result.message, spoken: false, ...cardData }));
      }
      return result;
    } catch {
      if (!controller.signal.aborted && !options.fromTool) setError(context
        ? 'Đường truyền vừa gián đoạn. Bạn thử gửi lại nhé.' : 'Chưa kiểm tra được lịch và giá ghế. Vui lòng thử lại.');
    } finally {
      options.signal?.removeEventListener('abort', cancel);
      if (current.current === controller) {
        // Barge-in cancels only the requested search. The last rendered
        // draft and its seat controls remain valid for the next turn.
        if (controller.signal.aborted && latest.current === previous) usable.current = true;
        setPending(false);
      }
    }
  }, [transcript, getContext, dismiss, open, clear, canEdit]);
  const handleCommand = useCallback(text => {
    const action = voiceControl(text, latest.current.offers, latest.current.selectedShowtimeId);
    if (!action) return false;
    if (action.type === 'stop' || action.type === 'mute') return action.type;
    if (action.type === 'view') {
      transcript('user', text);
      selectSeats(action.action, action.labels).then(result => {
        if (result.status === 'missing') transcript('assistant', 'Chọn suất chiếu trước khi xem phòng 3D nhé.', false);
      });
      return 'continue';
    }
    if (action.type === 'prepare') {
      transcript('user', text);
      if (prepare(action.choice).status === 'missing') {
        transcript('assistant', 'Bạn chọn một suất trong các gợi ý giúp mình nhé.', false);
      }
      return 'continue';
    }
    if (action.type === 'review' && usable.current && canEdit()) {
      transcript('user', text);
      showSeats(action.offer).then(active => {
        if (active?.view && active === read()) edit('show');
      });
      return 'continue';
    }
    transcript('user', text);
    transcript('assistant', 'Chưa có suất này trên màn hình. Hãy tìm vé hoặc chọn một trong các suất đang hiện nhé.', false);
    return 'continue';
  }, [transcript, prepare, showSeats, canEdit, selectSeats, read, edit]);
  const voice = useVoiceSession(ask, transcript, handleCommand, request.listen, getContext, modes, getModes, prepare, selectSeats, beginTurn, readTopic);
  const inform = voice.inform;
  useLayoutEffect(() => {
    latestStatus.current = inform;
    const visible = booking ? booking.phase === 'review' && !booking.login && booking.offer === room?.offer : room?.visible;
    painted.current = visible && !pending && room?.map && !room.issue && !room.offline && !room.error && !previewConflict(room)
      ? room.offer : null;
  }, [inform, booking, room, pending]);

  const facts = room?.visible && room.map && !booking && !pending
    ? JSON.stringify(seatFacts(room)) : '';
  useEffect(() => {
    if (!facts || !voice.cloudCall || !voice.connectedAt) return;
    inform('Cập nhật màn hình. Sơ đồ ghế, chưa giữ chỗ. ' + facts);
  }, [facts, inform, voice.cloudCall, voice.connectedAt]);

  const announced = useRef(null);
  useEffect(() => {
    if (!booking || !voice.cloudCall || !voice.connectedAt) return;
    if (booking.phase === 'held') {
      const fresh = announced.current?.seats !== booking.seats;
      if (!fresh && announced.current.call === voice.connectedAt) return;
      announced.current = { seats: booking.seats, call: voice.connectedAt };
      const labels = booking.offer.seats.map(seat => seat.label).join(', ');
      const qr = sampleCinema ? ' QR giữ chỗ chỉ để xem thông tin.' : '';
      const remaining = Math.max(0, Math.ceil((booking.until - Date.now()) / 1000));
      const screening = booking.offer.movie.title + ', ' + booking.offer.date + ' ' + booking.offer.time;
      inform('Cập nhật màn hình. Rạp đã giữ tạm ghế ' + labels + ' cho ' + screening + ', tổng ' + booking.offer.total + ' đồng. Còn ' + remaining + ' giây. Chưa thanh toán hay xuất vé.' + qr,
        fresh && !booking.byVoice && booking.confirmedAt >= voice.connectedAt);
      return;
    }
    const status = {
      review: booking.login ? 'Đang đăng nhập. Mic tạm tắt.' : 'Đang xem lại vé, chưa giữ ghế. ' +
        booking.offer.seats.map(s => s.label).join(', ') + ', ' + booking.offer.total + ' đồng.',
      payment: 'Đang ở bước thanh toán. Chưa có xác nhận thu tiền.',
      ticket: booking.result?.demo ? 'Đã nhận vé thử, không có giá trị vào rạp.' : 'Đã hoàn tất đơn, xem vé trong Vé của tôi.',
      released: 'Khách vừa trả ghế. Không còn giữ chỗ.',
      expired: 'Đã hết thời gian giữ chỗ.',
      changed: 'Suất, ghế hoặc giá đã thay đổi. Hãy tìm lại trước khi chốt.',
    }[booking?.phase];
    if (status) inform('Cập nhật từ ứng dụng, chỉ để tham khảo cho lượt sau. ' + status);
  }, [booking, inform, voice.cloudCall, voice.connectedAt]);

  const startVoice = voice.start;
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (request.listen) startVoice(true);
      else if (request.message || request.preferences) ask(request.message || '', { preferences: request.preferences, typed: Boolean(request.message && !request.preferences) });
    }, 0);
    return () => {
      window.clearTimeout(timer);
      current.current?.abort();
      current.current = null;
    };
  }, [ask, request, startVoice]);

  const send = (text, preferences, label, typed = false) => {
    voice.clearError();
    return ask(text, { preferences, label, typed, inCall: voice.status !== 'off' });
  };

  const amend = text => {
    if (!editable || pending) return;
    voice.clearError();
    setMessages(history => history.slice(0, history.findLastIndex(item => item.role === 'user')));
    // Re-interpret against the previous turn. A mistaken time, film or seat must
    // not survive the correction or override the original search criteria.
    if (editable.turn) {
      const previous = recent.current.slice(0, recent.current.findLastIndex(item => item.role === 'user'));
      return ask(text, { typed: true, previous: editable.previous, context: dialogueContext(previous, editable.previous) });
    }
    return ask(text, { previous: editable.previous });
  };

  const reset = () => {
    setMessages([]);
    clear();
    latest.current = empty;
    setPlan(empty);
    setError('');
    voice.clearError();
    current.current?.abort();
    setEditable(null);
    clearAssistantSession();
  };
  const retry = () => {
    if (!lastInput.current) return;
    return ask(lastInput.current.message, { ...lastInput.current, retry: true });
  };
  const displayed = room?.map && room.offer.seats.length
    ? { ...plan, offers: plan.offers.map(o => o.showtimeId === room.offer.showtimeId ? room.offer : o) } : plan;
  return { plan: displayed, pending, messages, voice, error, send, reset, retry, choose, amend, editable,
    reservation, prepare, seating, showSeats };
};

export default useAssistant;
