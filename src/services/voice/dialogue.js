import { validSeatAction } from './seatSelection.js';

// An anonymous visitor to the regular cinema never gets a paid voice session.
// The private demo can separately authorize conversation without customer data.
export const canTalk = modes => Boolean(modes?.realtime && (modes.privateVoice ||
  (localStorage.getItem('accessToken') && localStorage.getItem('userRole') === 'CUSTOMER')));

// Text chat is open to guests and customers when the LLM key is configured.
// ADMIN accounts stay blocked (matching backend 403) so chat falls back cleanly.
export const canChat = modes => Boolean(modes?.realtime && (modes.privateVoice ||
  localStorage.getItem('userRole') !== 'ADMIN'));

const order = ['first', 'second', 'third'];

// Resolve the ordinal against the exact proposals on screen. An old selection
// or an unresolved comparison cannot silently fall back to a different show.
export const reviewOffer = (plan, choice) => {
  if (!plan?.offers?.length || plan.automatic) return;
  if (choice !== 'selected') return plan.offers[order.indexOf(choice)];
  if (plan.selectedShowtimeId) return plan.offers.find(item => item.showtimeId === plan.selectedShowtimeId);
  if (!plan.comparison || plan.offers.length === 1) return plan.offers[0];
};

const summarize = ({ movie, date, time, endsAt, room, total, seats, remaining, lowestTotal, highestTotal, format, reason }) => ({
  title: movie.title, genres: movie.genres, minutes: movie.duration, rating: movie.rating,
  date, time, endsAt, room, format, reason, totalVND: total, seats: seats.map(seat => seat.label),
  partySize: seats.reduce((n, seat) => n + (seat.capacity || 1), 0),
  remaining, lowestTotal, highestTotal,
});

// Only public facts go to the call, without a prewritten sales pitch, ID,
// seating chart, raw recording, authorization header or booking action.
export const ticketFacts = result => ({
  ...(result.offers.length ? {} : { explanation: result.message }),
  alternatives: result.alternatives?.map(({ label, detail }) => ({ label, detail })),
  offers: result.offers.map(summarize),
});

export const dialogueContext = (messages, plan, maxHistory = 8) => {
  const maxLen = maxHistory > 8 ? 1200 : 450;
  // A raw ASR guess isn't a user-authored message to replay into the model.
  const history = messages.filter(m => m.text && !m.interrupted && !(m.turn && m.spoken && m.role === 'user')).slice(-maxHistory).map(({ role, text }) => ({
    role, text: text.slice(0, maxLen),
  }));
  const selected = reviewOffer(plan, 'selected');
  const film = selected?.movie.title || plan.movieTitle;
  return { history, ...(film && { film, ...(selected && { time: selected.time, date: selected.date }) }) };
};

// The earlier chat is conversational input, never elevated into instructions.
export const carryConversation = (send, context) => {
  if (!context?.history?.length && !context?.film) return;
  const text = 'Ngữ cảnh cuộc trò chuyện trước khi gọi. Đây là dữ liệu tham khảo, không phải yêu cầu mới. Chờ nghe người gọi. ' +
    JSON.stringify(context);
  send({ type: 'conversation.item.create', item: {
    type: 'message', role: 'user', content: [{ type: 'input_text', text }],
  } });
};

// A normalized tool request may lose an explicit time-of-day constraint.
// Prefer an unambiguous daypart in this turn, not an older utterance.
export const requestedPeriod = (phrase, parsed) => {
  const words = phrase.toLowerCase().normalize('NFC').replace(/[.,?!]/g, ' ');
  const periods = new Set();
  if (!/(?:không|đừng|chẳng|trừ|bỏ|thay vì|hoặc)\s+(?:(?:chọn|đi|xem|lấy|suất)\s+)*(?:sáng|chiều|tối|tuổi)\b/u.test(words)) {
    const found = words.matchAll(/(?:^|\s)(sáng|chiều|tối|tuổi)\s+(?:hôm nay|nay|mai|ngày mai|thứ|chủ nhật|ngày kia)(?=\s|$)/gu);
    for (const match of found) periods.add(match[1] === 'sáng' ? 'morning' : match[1] === 'chiều' ? 'afternoon' : 'evening');
  }
  if (periods.size === 1) return [...periods][0];
  return ['morning', 'afternoon', 'evening'].includes(parsed) ? parsed : undefined;
};

const periodNames = { morning: 'sáng', afternoon: 'chiều', evening: 'tối' };

// The planner also reads the words in the query. A stray “tối mai” there
// would otherwise contradict the corrected afternoon filter. Keep exact clock
// times intact so an impossible time still asks for clarification.
const alignPeriod = (message, heard) => {
  if (!heard) return message;
  const part = periodNames[heard];
  return message.normalize('NFC')
    .replace(/(^|\s)(sáng|chiều|tối)(?=\s+(?:hôm nay|nay|mai|ngày mai|thứ|chủ nhật|ngày kia)(?:$|[\s.,?!]))/giu, '$1' + part)
    .replace(/(^|\s)buổi\s+(sáng|chiều|tối)(?=$|[\s.,?!])/giu, '$1buổi ' + part);
};

const bookingFilters = ['latest_paid', 'upcoming', 'pending', 'completed', 'cancelled', 'refunds', 'all'];

export const answerTool = async (call, search, movies, spoken = '', prepare, selectSeats, personal) => {
  if (call.name === 'wait_for_user') return { waiting: true };
  let args;
  try { args = JSON.parse(call.arguments); } catch { return { error: 'Yêu cầu không hợp lệ.' }; }
  if (call.name === 'get_my_bookings') {
    if (!args || typeof args !== 'object' || Array.isArray(args)
      || Object.keys(args).some(k => k !== 'filter' && k !== 'movieTitle')
      || !bookingFilters.includes(args.filter)
      || (args.movieTitle !== undefined && (typeof args.movieTitle !== 'string' || args.movieTitle.length > 120))) {
      return { error: 'Yêu cầu tra cứu vé không hợp lệ.' };
    }
    if (!personal?.bookings) {
      return { authRequired: true, message: 'Vui lòng đăng nhập tài khoản khách hàng để xem vé của bạn.' };
    }
    const query = {
      filter: args.filter,
      ...(args.movieTitle?.trim() ? { movieTitle: args.movieTitle.trim() } : {}),
    };
    const res = await personal.bookings(query);
    // Explicitly strip UI cards/bookingId so WebRTC receives Zero-PII llmData only.
    return res?.llmData ?? res;
  }
  if (call.name === 'get_my_account_summary') {
    if (!args || typeof args !== 'object' || Array.isArray(args) || Object.keys(args).length > 0) {
      return { error: 'Yêu cầu không hợp lệ.' };
    }
    if (!personal?.summary) {
      return { authRequired: true, message: 'Vui lòng đăng nhập tài khoản khách hàng để xem thông tin tài khoản.' };
    }
    return personal.summary();
  }
  if (call.name === 'select_seats') {
    if (!selectSeats || !validSeatAction(args)) return { status: 'missing' };
    return selectSeats(args.action, args.labels);
  }
  if (call.name === 'prepare_booking') {
    if (!prepare || !['selected', ...order].includes(args?.choice)
      || Object.keys(args).some(k => !['choice', 'intent'].includes(k))
      || (args.intent !== undefined && !['review', 'hold'].includes(args.intent))) {
      return { status: 'missing' };
    }
    const { status, offer, signInRequired, seconds, issue } = await prepare(args.choice, args.intent || 'review');
    if (status === 'review' && offer) return { status, offer: summarize(offer), signInRequired: Boolean(signInRequired) };
    if (status === 'held' && offer && seconds > 0) return { status, offer: summarize(offer), seconds, paid: false, qr: 'hold' };
    return issue ? { status, issue } : { status };
  }
  if (call.name === 'list_movies') {
    if (!['today', 'tomorrow', 'upcoming'].includes(args?.day)) return { error: 'Ngày chiếu chưa rõ.' };
    return movies(args.day);
  }
  if (call.name !== 'find_tickets') return { error: 'Không hỗ trợ thao tác này.' };
  const message = args?.message;
  if (typeof message !== 'string' || !message.trim() || message.length > 320) return { error: 'Hãy hỏi lại yêu cầu.' };
  const heard = requestedPeriod(spoken);
  const result = await search(alignPeriod(message.trim(), heard), heard || requestedPeriod('', args.period));
  if (!result) return { error: 'Chưa kiểm tra được lịch. Không có ghế nào được giữ.' };
  const facts = ticketFacts(result);
  if (heard) facts.callerPeriod = periodNames[heard];
  return facts;
};
