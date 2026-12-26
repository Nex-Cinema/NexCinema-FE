import test from 'node:test';
import assert from 'node:assert/strict';
import { answerTool, canChat, carryConversation, dialogueContext, requestedPeriod, reviewOffer, ticketFacts } from '../src/services/voice/dialogue.js';

const show = {
  showtimeId: 'private-showtime', movie: { title: 'Phim A', id: 'private-movie' },
  date: '2026-12-24', time: '20:30', seats: [{ id: 'private-seat', label: 'D1–D2', capacity: 2 }],
  total: 180000, layout: { rows: [] }, remaining: 20, room: 'Phòng 1',
};
test('a live call only sees recent messages and a deliberately selected public film', () => {
  const previous = Array.from({ length: 20 }, (_, i) => ({ role: 'user', text: 'Lượt ' + i, token: 'private' }));
  previous.push({ role: 'assistant', text: 'unheard', interrupted: true });
  const context = dialogueContext(previous, { offers: [{ ...show, showtimeId: 'other', movie: { title: 'Phim B' } }, show], selectedShowtimeId: show.showtimeId });
  assert.equal(context.film, 'Phim A');
  assert.equal(context.history.length, 8);
  assert.equal(context.history[0].text, 'Lượt 12');
  assert.doesNotMatch(JSON.stringify(context), /private|unheard|token|layout|D1/);
  const sent = [];
  carryConversation(value => sent.push(value), { history: [] });
  assert.equal(sent.length, 0);
  carryConversation(value => sent.push(value), context);
  assert.equal(sent[0].item.role, 'user');
  assert.equal(sent[0].item.content[0].type, 'input_text');
});
test('a read-only tool passes facts, never a script or a booking payload', async () => {
  const data = ticketFacts({ message: 'sales pitch', offers: [show], audio: 'private' });
  assert.doesNotMatch(JSON.stringify(data), /sales pitch|private|layout|showtimeId/);
  assert.equal(data.offers[0].partySize, 2);
  assert.equal(data.offers[0].remaining, 20);
  assert.equal(data.offers[0].totalVND, 180000);
  const search = () => assert.fail('unexpected ticket lookup');
  const list = day => ({ day });
  assert.deepEqual(await answerTool({ name: 'wait_for_user' }, search, list), { waiting: true });
  assert.deepEqual(await answerTool({ name: 'list_movies', arguments: '{"day":"tomorrow"}' }, search, list), { day: 'tomorrow' });
  assert((await answerTool({ name: 'list_movies', arguments: '{"day":"other"}' }, search, list)).error);
});
test('review is limited to one current offer, including an explicit second or third choice', () => {
  const other = { ...show, showtimeId: 'other' };
  const third = { ...show, showtimeId: 'third' };
  const plan = { offers: [show, other, third] };
  assert.equal(reviewOffer(plan, 'selected'), show);
  assert.equal(reviewOffer({ ...plan, selectedShowtimeId: 'other' }, 'selected'), other);
  assert.equal(reviewOffer({ ...plan, comparison: true }, 'selected'), undefined);
  assert.equal(reviewOffer({ ...plan, comparison: true }, 'second'), other);
  assert.equal(reviewOffer(plan, 'third'), third);
  assert.equal(reviewOffer({ ...plan, selectedShowtimeId: 'missing' }, 'selected'), undefined);
  assert.equal(reviewOffer({ ...plan, automatic: true }, 'first'), undefined);
  assert.equal(reviewOffer({ offers: [show] }, 'second'), undefined);
  assert.equal(reviewOffer(plan, '__proto__'), undefined);
});

test('a call can request a review but cannot supply a price, seat ID or permission to hold', async () => {
  const lookup = () => assert.fail('no lookup expected');
  const call = args => ({ name: 'prepare_booking', arguments: JSON.stringify(args) });
  const reject = () => assert.fail('invalid request reached the UI');
  for (const args of [null, [], {}, { choice: 'fourth' }, { choice: 'first', total: 1 },
    { choice: 'selected', confirm: true }, { choice: 'first', ids: ['d'] }, { choice: ['first'] }]) {
    assert.deepEqual(await answerTool(call(args), lookup, lookup, '', reject), { status: 'missing' });
  }
  const result = await answerTool(call({ choice: 'second' }), lookup, lookup, '', choice => {
    assert.equal(choice, 'second');
    return { status: 'review', offer: show, signInRequired: true, accessToken: 'private' };
  });
  assert.equal(result.signInRequired, true);
  assert.equal(result.offer.totalVND, 180000);
  assert.equal(result.offer.partySize, 2);
  assert.deepEqual(result.offer.seats, ['D1–D2']);
  assert.doesNotMatch(JSON.stringify(result), /private|layout|showtimeId|accessToken/);
  assert.deepEqual(await answerTool(call({ choice: 'first' }), lookup, lookup, '',
    () => ({ status: 'held', offer: show })), { status: 'held' });
  assert((await answerTool({ name: 'hold_seats', arguments: '{}' }, lookup, lookup, '', reject)).error);
});

test('the caller’s daypart overrides conflicting words and the tool filter together', async () => {
  const heard = 'Chiều mai có suất phim Kẻ đánh cắp giấc mơ lúc mấy giờ vậy? Mình đi hai người.';
  const request = { name: 'find_tickets', arguments: JSON.stringify({
    message: 'Tìm suất phim Kẻ Đánh Cắp Giấc Mơ tối mai cho 2 người, cho mình biết các giờ chiếu.', period: 'evening',
  }) };
  const output = await answerTool(request, (message, period) => {
    assert.equal(message, 'Tìm suất phim Kẻ Đánh Cắp Giấc Mơ chiều mai cho 2 người, cho mình biết các giờ chiếu.');
    assert.equal(period, 'afternoon');
    return { offers: [show] };
  }, undefined, heard);
  assert.equal(output.callerPeriod, 'chiều');
  const query = { name: 'find_tickets', arguments: JSON.stringify({ message: '2 vé buổi chiều lúc 19h', period: 'afternoon' }) };
  await answerTool(query, (message, period) => {
    assert.equal(message, '2 vé buổi tối lúc 19h');
    assert.equal(period, 'evening');
    return { offers: [] };
  }, undefined, 'Tối mai cho mình hai vé.');
});

test('an omitted evening in a paraphrase is recovered without changing a negated preference', async () => {
  assert.equal(requestedPeriod('Tối mai có suất nào không?', 'unspecified'), 'evening');
  assert.equal(requestedPeriod('Sáng nay chiếu gì?', 'unspecified'), 'morning');
  assert.equal(requestedPeriod('Thế tuổi Mai có hai vé không?', 'unspecified'), 'evening');
  assert.equal(requestedPeriod('Không xem tối mai, cho mình buổi chiều', 'afternoon'), 'afternoon');
  assert.equal(requestedPeriod('Thế giá sao?', 'unspecified'), undefined);
  let request;
  await answerTool({ name: 'find_tickets', arguments: '{"message":"ngày mai 2 người","period":"unspecified"}' },
    (message, period) => { request = [message, period]; return { offers: [] }; }, undefined, 'Tối mai hai người nhé');
  assert.deepEqual(request, ['ngày mai 2 người', 'evening']);
});

test('canChat opens LLM text chat to guests and customers while blocking admin', () => {
  const prev = globalThis.localStorage;
  const store = new Map();
  globalThis.localStorage = { getItem: k => store.get(k) ?? null };
  try {
    assert.equal(canChat({ realtime: false }), false);
    assert.equal(canChat({ realtime: true }), true);
    store.set('userRole', 'CUSTOMER');
    assert.equal(canChat({ realtime: true }), true);
    store.set('userRole', 'ADMIN');
    assert.equal(canChat({ realtime: true }), false);
    assert.equal(canChat({ realtime: true, privateVoice: true }), true);
  } finally {
    if (prev === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = prev;
  }
  const longHistory = Array.from({ length: 20 }, (_, i) => ({ role: 'user', text: `${i}:` + 'a'.repeat(700) }));
  const ctx = dialogueContext(longHistory, { offers: [] }, 16);
  assert.equal(ctx.history.length, 16);
  assert.equal(ctx.history[0].text.length, 702);
});

test('personal voice tools enforce strict read-only args, require auth, and strip UI cards', async () => {
  const unexpected = () => assert.fail('unexpected call');
  const bookingCall = args => ({ name: 'get_my_bookings', arguments: JSON.stringify(args) });
  const summaryCall = args => ({ name: 'get_my_account_summary', arguments: JSON.stringify(args) });

  // Unauthenticated / preview mode returns authRequired without calling API.
  const noAuthBookings = await answerTool(bookingCall({ filter: 'latest_paid' }), unexpected, unexpected);
  assert.equal(noAuthBookings.authRequired, true);
  const noAuthSummary = await answerTool(summaryCall({}), unexpected, unexpected);
  assert.equal(noAuthSummary.authRequired, true);

  // Forged identifiers or invalid filters are rejected before hitting the API.
  const personal = {
    bookings: async params => {
      assert.deepEqual(params, { filter: 'latest_paid', movieTitle: 'Inception' });
      return {
        llmData: { filter: 'latest_paid', count: 1, bookings: [{ title: 'Inception', paymentMethod: 'PayOS' }] },
        cards: [{ type: 'booking', bookingId: 'secret-uuid' }],
      };
    },
    summary: async () => ({ paidBookings: 2, totalSpentVND: 240000 }),
  };

  for (const bad of [
    { filter: 'latest_paid', userId: 'other-user' },
    { filter: 'all', accountId: 'other-account' },
    { filter: 'all', bookingId: 'other-booking' },
    { filter: 'delete_all' },
  ]) {
    const res = await answerTool(bookingCall(bad), unexpected, unexpected, '', undefined, undefined, personal);
    assert.ok(res.error);
  }
  const badSummary = await answerTool(summaryCall({ userId: 'other-user' }), unexpected, unexpected, '', undefined, undefined, personal);
  assert.ok(badSummary.error);

  const okBookings = await answerTool(
    bookingCall({ filter: 'latest_paid', movieTitle: 'Inception' }),
    unexpected, unexpected, '', undefined, undefined, personal,
  );
  assert.equal(okBookings.bookings[0].title, 'Inception');
  assert.doesNotMatch(JSON.stringify(okBookings), /secret-uuid|cards|bookingId/);

  const okSummary = await answerTool(summaryCall({}), unexpected, unexpected, '', undefined, undefined, personal);
  assert.deepEqual(okSummary, { paidBookings: 2, totalSpentVND: 240000 });
});
