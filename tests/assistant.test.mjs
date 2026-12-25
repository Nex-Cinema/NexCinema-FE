import assert from 'node:assert/strict';
import { test, before, after } from 'node:test';
import { createServer } from 'vite';
import { reviewRequest, verifiedSelection, criteriaFor, verifyCallOffer, matchesHold } from '../src/utils/assistantHelper.js';
import { cinemaNow, dateLabel, upcoming, dayMonth } from '../src/utils/cinemaCalendar.js';

const offer = {
  movie: { id: 'm', title: 'Film' }, showtimeId: 's', date: '2027-01-01', time: '19:30', total: 190000,
  seats: [{ id: 'd', capacity: 2, price: 190000, label: 'E3–E4' }],
};

const map = {
  SuatChieu: { MaSuatChieu: 's', NgayChieu: '2027-01-01T00:00:00.000Z', GioChieu: '1970-01-01T19:30:00.000Z' },
  Phim: { MaPhim: 'm' },
  Ghe: [{ MaGheSuatChieu: 'd', TenGhe: 'E3–E4', SucChua: 2, GiaVeTinhToan: 190000, TrangThai: 'TRONG' }],
};

test('calendar uses Vietnam time for a visitor in another timezone and across a year boundary', () => {
  assert.equal(cinemaNow(new Date('2026-12-31T17:00:00Z')), '2027-01-01 00:00');
  assert.equal(dayMonth(offer.date), '01/01');
  assert.equal(dateLabel(offer.date, '2026-12-31'), 'Ngày mai');
  assert.equal(upcoming(map.SuatChieu, '2027-01-01 19:29'), true);
  assert.equal(upcoming(map.SuatChieu, '2027-01-01 19:30'), false);
  assert.equal(upcoming(map.SuatChieu, '2027-01-02 00:01'), false);
});

test('review uses current seat objects, not the summary returned by the assistant', () => {
  const selection = reviewRequest(offer);
  assert.equal(selection.people, 2);
  assert.equal(selection.ids.length, 1);
  assert.equal(verifiedSelection(selection, map)[0], map.Ghe[0]);
  assert.deepEqual(verifiedSelection(null, map), []);
  assert.deepEqual(verifiedSelection(selection, {}), []);
});

test('refuses changed prices, dates, times, capacity, rerouted film and missing or duplicate IDs', () => {
  const selection = reviewRequest(offer);
  for (const change of [
    { ids: ['missing'] }, { ids: ['d', 'd'], total: 380000, people: 4, labels: ['E3–E4', 'E3–E4'] },
    { labels: ['E5–E6'] }, { movieId: 'another' }, { date: '2027-02-01' },
    { time: '19:31' }, { people: 1 }, { total: 10 }, { showtimeId: 'changed' },
  ]) assert.deepEqual(verifiedSelection({ ...selection, ...change }, map), []);
});

test('an in-call review binds the quoted room, seat types, age rating, times and price', () => {
  const now = '2027-01-01 19:29';
  const quote = { ...offer, movie: { ...offer.movie, duration: 120, rating: 'C13' }, room: '01', format: '2D',
    endsAt: '21:30', seats: [{ ...offer.seats[0], type: 'Đôi' }] };
  const current = { ...map, SuatChieu: { ...map.SuatChieu, GioKetThuc: '21:30:00' },
    Phim: { ...map.Phim, TenPhim: 'Film', ThoiLuong: 120, GioiHanTuoi: 'C13' },
    Ghe: [{ ...map.Ghe[0], TenLoaiGhe: 'Đôi' }], PhongChieu: { TenPhong: '01' }, LoaiPhong: { TenLoaiPhong: '2D' } };
  assert.equal(verifyCallOffer(quote, current, now)[0], current.Ghe[0]);
  assert.deepEqual(verifyCallOffer(quote, current, '2027-01-01 19:30'), []);
  for (const change of [
    { room: '02' }, { format: 'IMAX' }, { endsAt: '22:30' }, { movie: { ...quote.movie, rating: 'P' } },
    { seats: [{ ...quote.seats[0], type: 'VIP' }] }, { seats: [{ ...quote.seats[0], price: 189999 }] },
  ]) assert.deepEqual(verifyCallOffer({ ...quote, ...change }, current, now), []);
});

test('a hold must match every confirmed seat and a future server deadline', () => {
  const result = { MaSuatChieu: 's', ThoiGianHetHan: '2027-01-01T00:10:00Z',
    DanhSachGhe: ['a', 'b'].map(MaGheSuatChieu => ({ MaGheSuatChieu, TrangThai: 'DANG_GIU' })) };
  const now = Date.parse('2027-01-01T00:00:00Z');
  assert(matchesHold(result, 's', ['b', 'a'], now));
  assert(!matchesHold(result, 's', ['a'], now));
  assert(!matchesHold(result, 's', ['a', 'c'], now));
  assert(!matchesHold(result, 'r', ['a', 'b'], now));
  assert(!matchesHold(result, 's', ['a', 'b'], now + 600000));
  assert(!matchesHold({ ...result, ThoiGianHetHan: 'bad' }, 's', ['a', 'b'], now));
  result.DanhSachGhe[1].TrangThai = 'TRONG';
  assert(!matchesHold(result, 's', ['a', 'b'], now));
});

test('one unavailable seat invalidates the whole suggestion', () => {
  const second = { ...map.Ghe[0], MaGheSuatChieu: 'e', TenGhe: 'E5–E6' };
  const selection = { ...reviewRequest(offer), ids: ['d','e'], labels: ['E3–E4','E5–E6'], total: 380000, people: 4 };
  for (const status of ['BAO_TRI','DANG_GIU','DA_DAT',null]) {
    const updated = { ...map, Ghe: [...map.Ghe, { ...second, TrangThai: status }] };
    assert.deepEqual(verifiedSelection(selection, updated), []);
  }
});

test('filter removal clears dependent criteria and distinguishes strict bounds', () => {
  const filters = criteriaFor({ preferences: { after: 1140, strictAfter: true, perPerson: 100000, maxTotal: 200000, date: offer.date } });
  assert.deepEqual(filters.find(item => item[0] === 'after'), ['after','Sau 19:00','strictAfter']);
  assert.ok(filters.find(item => item[0] === 'maxTotal').includes('perPerson'));
  assert.ok(filters.find(item => item[0] === 'date').includes('showtimeId'));
  assert.deepEqual(criteriaFor({ preferences: { after: 1230, before: 1231 } }), [['after', '20:30', 'strictAfter', 'before']]);
});

let server, realtime, capture, api, visuals;
before(async () => {
  server = await createServer({
    server: { middlewareMode: true, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true }, appType: 'custom',
  });
  realtime = await server.ssrLoadModule('/src/services/voice/realtime.js');
  capture = await server.ssrLoadModule('/src/services/voice/capture.js');
  api = (await server.ssrLoadModule('/src/api/axiosClient.js')).default;
  visuals = await server.ssrLoadModule('/src/utils/visualHelper.js');
});
after(async () => server?.close());

test('artwork never assigns an unrelated film to an unknown catalog entry', () => {
  assert.equal(visuals.getMovieVisuals({ title: 'unknown', HinhAnh: 'https://example.com/fake.jpg' }).poster, '');
  const sample = { TenPhim: 'Inception', HinhAnh: 'https://example.com/sample.jpg' };
  assert.equal(visuals.getMovieVisuals(sample, true).backdrop, '/films/inception-scene.jpg');
  assert.equal(visuals.getMovieVisuals(sample, false).poster, '');
  assert.equal(visuals.getMovieVisuals({ ...sample, poster_path: '/catalog.jpg' }, true).poster, '/catalog.jpg');
  const admin = { ...sample, HinhAnh: ' https://cinema.test/admin.jpg ', poster_path: '/old.jpg' };
  const visualsForAdmin = visuals.getMovieVisuals(admin, true);
  assert.equal(visualsForAdmin.poster, 'https://cinema.test/admin.jpg');
  assert.equal(visualsForAdmin.backdrop, visualsForAdmin.poster);
  assert.equal(visuals.getMovieVisuals({ ...admin, backdrop_path: '/wide.jpg' }, true).backdrop, '/wide.jpg');
});

test('voice tool accepts one read operation and strips internal IDs and audio', async () => {
  let calls = 0;
  const lookup = async text => {
    calls++;
    assert.equal(text, 'hai vé');
    return { message: 'thử', audio: 'private', offers: [offer] };
  };
  const args = { name: 'find_tickets', arguments: '{"message":"hai vé"}' };
  for (const bad of [{ ...args, name: 'holdSeats' }, { ...args, arguments: '{' }, { ...args, arguments: '{"message":23}' }]) {
    assert((await realtime.answerTool(bad, lookup)).error);
  }
  const result = await realtime.answerTool(args, lookup);
  assert.equal(calls, 1);
  assert.deepEqual(result.offers[0].seats, ['E3–E4']);
  assert.equal(result.offers[0].totalVND, 190000);
  assert.doesNotMatch(JSON.stringify(result), /private|showtimeId|movieId|audio/);
});

const openMockCall = async (t, lookup, overrides = {}) => {
  const events = [], sent = [], searches = [], messages = [], captions = [];
  const mic = { stop: t.mock.fn() };
  const channel = { readyState: 'open', close: t.mock.fn(), send: payload => sent.push(JSON.parse(payload)) };
  const peer = {
    addTrack: t.mock.fn(), createDataChannel: () => channel, close: t.mock.fn(),
    createOffer: async () => ({ sdp: 'v=0' }), setLocalDescription: t.mock.fn(), setRemoteDescription: t.mock.fn(),
  };
  const player = { pause: t.mock.fn() };
  const saved = ['window','navigator','RTCPeerConnection'].map(key => [key,Object.getOwnPropertyDescriptor(globalThis,key)]);
  const put = (key, value) => Object.defineProperty(globalThis, key, { configurable: true, value });
  const controller = new AbortController();
  t.after(() => {
    controller.abort();
    for (const [key, desc] of saved) {
      if (desc) Object.defineProperty(globalThis,key,desc);
      else delete globalThis[key];
    }
  });
  put('window', { isSecureContext: true, setTimeout, clearTimeout });
  put('navigator', { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [mic], getAudioTracks: () => [mic] }) } });
  put('RTCPeerConnection', class { constructor() { return peer; } });
  t.mock.method(api, 'post', async path => {
    assert.equal(path, '/assistant/realtime');
    return { sdp: 'v=0 test answer' };
  });
  const typeMessage = await realtime.openRealtime({
    signal: controller.signal, player, stage: status => events.push(status),
    transcript: (role, text) => messages.push({ role, text }), partial: text => captions.push(text),
    fail: err => assert.fail(err), search: lookup || (async msg => { searches.push(msg); return { message: 'ok', offers: [] }; }),
    ...overrides,
  });
  assert.deepEqual(peer.setRemoteDescription.mock.calls[0].arguments[0], { type: 'answer', sdp: 'v=0 test answer' });
  channel.onopen();
  const event = data => channel.onmessage({ data: JSON.stringify(data) });
  return { event, events, sent, searches, messages, captions, controller, mic, peer, channel, player, typeMessage };
};

test('WebRTC signaling, tool deduplication and cancellation, without a provider call', async t => {
  const { event, events, sent, searches, controller, mic, peer, channel, player } = await openMockCall(t);
  const response = status => event({ type: 'response.done', response: { status, output: [
    { type: 'function_call', name: 'find_tickets', arguments: '{"message":"hai vé"}', call_id: 'id-1' },
  ] } });
  await event({ type: 'input_audio_buffer.speech_stopped' });
  await response('cancelled');
  await response('completed');
  await response('completed');
  assert.deepEqual(searches,['hai vé']);
  assert.deepEqual(events,['listening','thinking','listening','searching','listening']);
  assert.deepEqual(sent.map(e => e.type), ['conversation.item.create', 'response.create']);
  assert.equal(sent[1].response.tool_choice, 'none');
  await event({ type: 'response.done', response: { status: 'completed', output: [
    { type: 'function_call', name: 'wait_for_user', call_id: 'pause', arguments: '{}' },
  ] } });
  assert.equal(sent.length, 3, 'a pause never prompts another reply');
  assert.equal(sent[2].item.call_id, 'pause');
  assert.equal(events.at(-1), 'listening');
  await event({ type: 'error', error: { code: 'response_cancel_not_active' } });
  assert.equal(peer.close.mock.callCount(), 0);
  peer.connectionState = 'disconnected';
  peer.onconnectionstatechange();
  assert.equal(events.at(-1), 'reconnecting');
  peer.connectionState = 'connected';
  peer.onconnectionstatechange();
  assert.equal(events.at(-1), 'listening');
  assert.equal(sent.filter(e => e.type === 'response.create').length, 1);
  controller.abort();
  for (const close of [mic.stop, peer.close, channel.close, player.pause]) assert.equal(close.mock.callCount(), 1);
});

const beginLookup = async (event) => {
  await event({ type: 'input_audio_buffer.speech_stopped' });
  await event({ type: 'response.created', response: { id: 'check' } });
  await event({ type: 'response.output_item.added', response_id: 'check', item: { id: 'note', type: 'message', phase: 'commentary' } });
  await event({ type: 'output_audio_buffer.started', response_id: 'check' });
  await event({ type: 'response.output_audio_transcript.done', response_id: 'check', item_id: 'note', transcript: 'Để mình xem.' });
  return event({ type: 'response.done', response: { id: 'check', status: 'completed', output: [
    { type: 'message', phase: 'commentary', id: 'note' },
    { type: 'function_call', name: 'find_tickets', call_id: 'find', arguments: '{"message":"hai vé"}' },
  ] } });
};

test('a tool read runs during the spoken update and only the played answer enters chat', async t => {
  const { event, events, sent, messages, searches, captions } = await openMockCall(t);
  await beginLookup(event);
  assert.deepEqual(searches, ['hai vé']);
  assert.equal(events.at(-1), 'speaking');
  assert.deepEqual(sent.map(e => e.type), ['conversation.item.create', 'response.create']);
  await event({ type: 'response.created', response: { id: 'answer' } });
  await event({ type: 'response.output_item.added', response_id: 'answer', item: { id: 'price', type: 'message', phase: 'final_answer' } });
  await event({ type: 'response.output_audio_transcript.delta', response_id: 'answer', item_id: 'price', delta: 'Tổng là ' });
  await new Promise(resolve => setTimeout(resolve, 95));
  assert.equal(captions.at(-1), 'Để mình xem.');
  // The service can move directly from an update to the answer without a stop.
  await event({ type: 'output_audio_buffer.started', response_id: 'answer' });
  await event({ type: 'output_audio_buffer.stopped', response_id: 'check' });
  assert.equal(events.at(-1), 'speaking');
  await event({ type: 'response.output_audio_transcript.delta', response_id: 'answer', item_id: 'price', delta: '190 nghìn.' });
  await event({ type: 'output_audio_buffer.stopped', response_id: 'answer' });
  assert.deepEqual(messages, [{ role: 'assistant', text: 'Tổng là 190 nghìn.' }]);
  assert.equal(events.at(-1), 'listening');
});

test('a caller can interrupt a slow lookup after hearing the update without a stale answer', async t => {
  const gate = Promise.withResolvers();
  let lookupSignal;
  const { event, events, sent, messages } = await openMockCall(t, (_, signal) => {
    lookupSignal = signal;
    return gate.promise;
  });
  const reading = beginLookup(event);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(lookupSignal.aborted, false);
  await event({ type: 'output_audio_buffer.stopped', response_id: 'check' });
  assert.equal(events.at(-1), 'searching');
  assert.deepEqual(messages, []);
  await event({ type: 'input_audio_buffer.speech_started', item_id: 'caller' });
  assert.equal(lookupSignal.aborted, true);
  gate.resolve({ offers: [offer] });
  await reading;
  assert.deepEqual(sent, []);
  assert.equal(events.at(-1), 'listening');
});

test('interrupting while both the update and answer are buffered clears both', async t => {
  const { event, events, messages, captions } = await openMockCall(t);
  await beginLookup(event);
  await event({ type: 'response.created', response: { id: 'answer' } });
  await event({ type: 'input_audio_buffer.speech_started', item_id: 'caller' });
  await event({ type: 'input_audio_buffer.speech_stopped' });
  for (const response_id of ['answer', 'check']) {
    await event({ type: 'output_audio_buffer.started', response_id });
    await event({ type: 'response.output_audio_transcript.done', response_id, transcript: 'Câu đã bị ngắt.' });
    await event({ type: 'output_audio_buffer.stopped', response_id });
  }
  assert.deepEqual(messages, []);
  assert.equal(captions.at(-1), '');
  assert.equal(events.at(-1), 'thinking');
});

test('a microphone granted after the user has closed the assistant is immediately stopped', async t => {
  const controller = new AbortController();
  const original = ['window','navigator'].map(key => [key,Object.getOwnPropertyDescriptor(globalThis,key)]);
  t.after(() => {
    for (const [key, desc] of original) {
      if (desc) Object.defineProperty(globalThis,key,desc);
      else delete globalThis[key];
    }
  });
  const stop = t.mock.fn();
  const granted = Promise.resolve({ getTracks: () => [{ stop }] });
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { isSecureContext: true } });
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { mediaDevices: { getUserMedia: () => granted } } });
  const result = capture.captureMicrophone(controller.signal);
  controller.abort();
  await assert.rejects(result, { name: 'AbortError' });
  assert.equal(stop.mock.callCount(), 1);
});
const speaking = async (event, item_id, transcript) => {
  await event({ type: 'input_audio_buffer.speech_started', item_id });
  await event({ type: 'input_audio_buffer.speech_stopped', item_id });
  if (transcript) await event({ type: 'conversation.item.input_audio_transcription.completed', item_id, transcript });
};
const finishTool = (event, id, name = 'end_call', args = {}) => event({
  type: 'response.done', response: { id, status: 'completed',
    output: [{ type: 'function_call', call_id: id, name, arguments: JSON.stringify(args) }] },
});

test('a mistaken end_call never hangs up on silence, an unconfirmed transcript or a request to wait', async t => {
  const onEnd = t.mock.fn();
  const { event, sent, peer } = await openMockCall(t, null, { onEnd });
  await finishTool(event, 'orphan');
  const keep = ['Đừng gác máy nha.', 'Chờ mình một chút', 'Đợi tí nhé.', 'Chưa xong đâu', 'Khoan đã',
    'Vậy thôi nhé? Mình còn một câu nữa', 'Cảm ơn bạn nhiều nhé', 'Được rồi', 'Chào bạn',
    'Tắt mic đi', 'Trong phim ai gác máy trước', 'Mình không muốn kết thúc', 'Xin chào!', 'Giữ máy giúp mình', 'Nếu mình nói tạm biệt'];
  for (const [i, words] of keep.entries()) {
    await speaking(event, 'voice-' + i, words);
    await finishTool(event, 'end-' + i);
  }
  await speaking(event, 'v', 'Tạm biệt nhé');
  await finishTool(event, 'injected', 'end_call', { immediate: true });
  assert.equal(sent.length, keep.length + 2);
  for (const message of sent) {
    const out = JSON.parse(message.item.output);
    assert.equal(out.ending, false, message.item.call_id);
    assert.equal(out.status, 'connected');
  }
  assert.equal(onEnd.mock.callCount(), 0);
  assert.equal(peer.close.mock.callCount(), 0);
});

test('the call outlasts five minutes and hangs up only after the remote sign-off finishes playing', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const onEnd = t.mock.fn();
  const { event, sent, peer, mic } = await openMockCall(t, null, { onEnd });
  t.mock.timers.tick(360000);
  assert.equal(peer.close.mock.callCount(), 0);
  assert.equal(mic.stop.mock.callCount(), 0);
  await speaking(event, 'v1', 'Thôi mình về đây, hẹn gặp lại nha!');
  await event({ type: 'response.created', response: { id: 'bye' } });
  await event({ type: 'response.output_item.added', response_id: 'bye', item: { id: 'c', type: 'message', phase: 'commentary' } });
  await finishTool(event, 'bye');
  assert(!sent.some(e => e.item?.call_id === 'bye'), 'hold the result until playback finishes');
  // Generation may finish before the first frame reaches the speaker.
  t.mock.timers.tick(1000);
  assert.equal(onEnd.mock.callCount(), 0);
  await event({ type: 'output_audio_buffer.started', response_id: 'bye' });
  t.mock.timers.tick(2600);
  assert.equal(onEnd.mock.callCount(), 0);
  await event({ type: 'output_audio_buffer.stopped', response_id: 'bye' });
  t.mock.timers.tick(200);
  assert.equal(onEnd.mock.callCount(), 0);
  await speaking(event, 'v2', 'À khoan, còn một điều');
  const outcome = id => sent.filter(e => e.item?.call_id === id).map(e => JSON.parse(e.item.output));
  assert.deepEqual(outcome('bye').map(result => result.status), ['connected']);
  assert.equal(outcome('bye')[0].ending, false);
  t.mock.timers.tick(1800);
  assert.equal(onEnd.mock.callCount(), 0);
  await speaking(event, 'v3', 'Mình muốn kết thúc cuộc gọi.');
  await finishTool(event, 'bye-later');
  t.mock.timers.tick(480);
  assert.equal(onEnd.mock.callCount(), 1);
  assert.deepEqual(outcome('bye-later'), [{ ending: true }]);
  await finishTool(event, 'bye-later');
  t.mock.timers.tick(500);
  assert.equal(onEnd.mock.callCount(), 1);
});

test('a late transcript may only confirm its own utterance, never a typed or replayed request', async t => {
  const prepare = t.mock.fn(() => ({ status: 'missing' }));
  const { event, typeMessage } = await openMockCall(t, null, { prepare, beginTurn: () => ({ shown: offer }) });
  const hold = id => finishTool(event, id, 'prepare_booking', { choice: 'selected', intent: 'hold' });
  await speaking(event, 'one');
  const first = hold('h1');
  await event({ type: 'conversation.item.input_audio_transcription.completed', item_id: 'old', transcript: 'Đặt đi.' });
  await speaking(event, 'two', 'Khoan đã!');
  await first;
  assert.equal(prepare.mock.callCount(), 0);
  await speaking(event, 'three');
  const second = hold('h2');
  await event({ type: 'conversation.item.input_audio_transcription.completed', item_id: 'three', transcript: 'Giữ chỗ cho mình.' });
  await second;
  const [choice, intent, evidence] = prepare.mock.calls[0].arguments;
  assert.equal(choice, 'selected');
  assert.equal(intent, 'hold');
  assert.equal(evidence.heard, 'Giữ chỗ cho mình.');
  assert.equal(evidence.shown, offer);
  await hold('h3');
  assert.deepEqual(prepare.mock.calls[1].arguments, ['selected', 'review']);
  assert(typeMessage('Đặt đi.'));
  await hold('h4');
  assert.deepEqual(prepare.mock.calls[2].arguments, ['selected', 'review']);
});

test('a session limit has its own reason, distinct from a network failure or an intentional goodbye', async t => {
  const fail = t.mock.fn();
  const onEnd = t.mock.fn();
  const { event } = await openMockCall(t, null, { fail, onEnd });
  await event({ type: 'error', error: { code: 'response_cancel_not_active' } });
  assert.equal(fail.mock.callCount(), 0);
  await event({ type: 'error', error: { code: 'session_expired' } });
  assert.match(fail.mock.calls[0].arguments[0], /hết thời gian/);
  assert.equal(onEnd.mock.callCount(), 0);
});
test('late mobile recognition cannot replace a playing caption or jump below its answer', async t => {
  const { insertMessage } = await import('../src/services/voice/recognition.js');
  let history = [], line;
  const { event } = await openMockCall(t, null, {
    onLine: value => { line = value; },
    transcript: (role, text, spoken, details) => {
      history = insertMessage(history, { role, text, spoken, ...details });
    },
  });
  await speaking(event, 'turn');
  assert.equal(line.state, 'received');
  await event({ type: 'response.created', response: { id: 'r' } });
  await event({ type: 'output_audio_buffer.started', response_id: 'r' });
  await event({ type: 'response.output_audio_transcript.done', response_id: 'r', transcript: 'Hoạt hình nhé.' });
  assert.equal(line.state, 'playing');
  await event({ type: 'response.done', response: { id: 'r', status: 'completed', output: [] } });
  await event({ type: 'output_audio_buffer.stopped', response_id: 'r' });
  const completed = { type: 'conversation.item.input_audio_transcription.completed',
    item_id: 'turn', transcript: 'Mình thích phim hoạt hình.' };
  await event(completed);
  await event(completed);
  assert.deepEqual(line, { state: 'said', text: 'Hoạt hình nhé.' });
  assert.deepEqual(history.map(m => m.text), ['Mình thích phim hoạt hình.', 'Hoạt hình nhé.']);
  await event({ type: 'input_audio_buffer.speech_started', item_id: 'next' });
  await event({ type: 'input_audio_buffer.speech_stopped', item_id: 'turn' });
  await event(completed);
  assert.equal(line.state, 'hearing');
  assert.equal(history.length, 2);
});

test('failed, uncertain, ambient and implausibly long ASR never authorize holds or hangups', async t => {
  const prepare = t.mock.fn(() => ({ status: 'review' }));
  const onEnd = t.mock.fn();
  const { event, messages } = await openMockCall(t, null, { prepare, onEnd, beginTurn: () => ({ shown: offer }) });
  const dictation = 'Phim, suất chiếu, ghế đôi, sáng mai, chiều mai, tối nay, tối mai, sơ đồ ghế, hàng A, B, C, D, E, ghế giữa, ghế đôi, giữ chỗ, xem lại vé. ' +
    'Joker, Interstellar, The Lion King, Spirited Away, Inception, Inside Out 2, Avengers: Endgame, Parasite, Dune: Part Two.';
  for (const [id, result] of [
    ['ambient', { transcript: dictation }],
    ['broken', { type: 'conversation.item.input_audio_transcription.failed' }],
    ['uncertain', { transcript: 'Giữ ghế đi.', logprobs: [{ logprob: -4.2 }] }],
  ]) {
    await speaking(event, id);
    await event({ type: 'conversation.item.input_audio_transcription.completed', item_id: id, ...result });
    await finishTool(event, 'tool-' + id, 'prepare_booking', { choice: 'selected', intent: 'hold' });
  }
  assert.deepEqual(prepare.mock.calls.map(row => row.arguments[1]), ['review', 'review', 'review']);
  assert.deepEqual(messages, [{ role: 'user', text: 'Giữ ghế đi.' }]);
  await speaking(event, 'other', 'Phim hoạt hình cho gia đình.');
  await finishTool(event, 'not-a-goodbye');
  assert.equal(onEnd.mock.callCount(), 0);
  await speaking(event, 'noise', 'Tiếng ở xa.');
  await finishTool(event, 'quiet', 'wait_for_user');
  assert(!messages.some(m => m.text === 'Tiếng ở xa.'));
});

test('a probable speaker echo cannot create a user bubble or an automatic hangup', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const onEnd = t.mock.fn();
  const { event, messages, sent } = await openMockCall(t, null, { onEnd });
  await event({ type: 'response.created', response: { id: 'speaker' } });
  await event({ type: 'output_audio_buffer.started', response_id: 'speaker' });
  const words = 'Hẹn gặp lại bạn lần sau nhé.';
  await event({ type: 'response.output_audio_transcript.done', response_id: 'speaker', transcript: words });
  t.mock.timers.tick(1450);
  await speaking(event, 'echo', words);
  await finishTool(event, 'bye-echo');
  t.mock.timers.tick(2500);
  assert.equal(onEnd.mock.callCount(), 0);
  assert.equal(JSON.parse(sent.at(-1).item.output).ending, false);
  assert.deepEqual(messages, []);
});

test('a correction is a typed turn on the open connection, never spoken consent', async t => {
  const prepare = t.mock.fn(() => ({ status: 'review' }));
  const { event, typeMessage, sent, messages } = await openMockCall(t, null, {
    prepare, beginTurn: () => ({ shown: offer }),
  });
  await speaking(event, 'speaking', 'Phim tâm lý.');
  assert(typeMessage('Phim hoạt hình.', true));
  await event({ type: 'conversation.item.input_audio_transcription.completed', item_id: 'speaking', transcript: 'Giữ ghế ngay.' });
  await finishTool(event, 'review-only', 'prepare_booking', { choice: 'selected', intent: 'hold' });
  assert.deepEqual(prepare.mock.calls[0].arguments, ['selected', 'review']);
  assert.match(sent[0].item.content[0].text, /sửa câu vừa nói.*Phim hoạt hình/);
  assert.deepEqual(messages, [{ role: 'user', text: 'Phim hoạt hình.' }]);
});

test('screen updates are coalesced during playback and never impersonate a new speaking turn', async t => {
  let inform;
  const { event, sent } = await openMockCall(t, null, { onContext: fn => { inform = fn; } });
  await speaking(event, 'talk', 'Ghế nào còn trống?');
  inform('Ghế A1.');
  await event({ type: 'response.created', response: { id: 'voice' } });
  await event({ type: 'output_audio_buffer.started', response_id: 'voice' });
  inform('Ghế C3.');
  await event({ type: 'response.done', response: { id: 'voice', status: 'completed', output: [] } });
  assert.equal(sent.length, 0);
  await event({ type: 'output_audio_buffer.stopped', response_id: 'voice' });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].item.content[0].text, 'Ghế C3.');
});

test('private call metrics distinguish real packet stalls from silence and never send raw stats', async () => {
  const { callHealth } = await server.ssrLoadModule('/src/services/voice/health.js');
  const controller = new AbortController();
  const issues = [], reports = [];
  const track = { label: 'private device', muted: false, getSettings: () => ({ echoCancellation: true }) };
  const input = { muted: false, stream: { getAudioTracks: () => [track] } };
  const peer = { connectionState: 'connected', getStats: async () => [
    { type: 'outbound-rtp', kind: 'audio', packetsSent: 25, id: 'private-id', address: 'private address' },
  ] };
  let value = 0;
  const monitor = callHealth({ peer, input, meter: { read: () => [value] }, signal: controller.signal,
    onIssue: issue => issues.push(issue), report: async report => { reports.push(report); } });
  monitor.start({ key: 'ephemeral', code: 'private-not-sent' });
  for (let i = 0; i < 4; i++) await monitor.sample();
  assert.deepEqual(issues, []);
  value = 0.1;
  for (let i = 0; i < 3; i++) await monitor.sample();
  assert.equal(issues.at(-1), 'stalled');
  track.muted = true;
  await monitor.sample();
  assert.equal(issues.at(-1), 'blocked');
  track.muted = false;
  monitor.mark('starts');
  assert.equal(issues.at(-1), '');
  monitor.mark('stops');
  monitor.mark('replies');
  monitor.mark('arbitrary words ignored');
  monitor.finishAs('network');
  controller.abort();
  await monitor.sample();
  assert.deepEqual(reports.map(r => r.state), ['connected', 'network']);
  assert.equal(reports.at(-1).metrics.blocked, 1);
  assert.equal(reports.at(-1).metrics.stalled, 1);
  assert.equal(reports.at(-1).echo, 'on');
  assert.doesNotMatch(JSON.stringify(reports), /private|arbitrary|audio|packetsSent/);
});
const activeActionFilm = () => ({ engaged: true, tickets: true, genres: 'Hành động, Khoa học viễn tưởng' });
const animation = { ...offer, movie: { id: 'private-film-id', title: 'Spirited Away', genres: 'Hoạt hình, Kỳ ảo' } };

test('a clear correction retires a stale response and its seat tools, preserving the open peer', async t => {
  const selectSeats = t.mock.fn(), prepare = t.mock.fn();
  const search = t.mock.fn(async () => ({ offers: [animation] }));
  const { event, sent, messages, peer, captions } = await openMockCall(t, search, { readTopic: activeActionFilm, selectSeats, prepare });
  await speaking(event, 'change');
  await event({ type: 'response.created', response: { id: 'wrong' } });
  await event({ type: 'output_audio_buffer.started', response_id: 'wrong' });
  await event({ type: 'response.output_audio_transcript.delta', response_id: 'wrong', delta: 'Endgame' });
  const correction = { type: 'conversation.item.input_audio_transcription.completed', item_id: 'change', transcript: 'PHIM HOẠT HÌNH' };
  await event(correction);
  await event(correction);
  assert.equal(search.mock.callCount(), 1);
  assert.equal(search.mock.calls[0].arguments[0], 'Phim hoạt hình');
  assert.equal(search.mock.calls[0].arguments[3], 'Hoạt hình');
  assert.deepEqual(sent.map(e => e.type), ['response.cancel', 'output_audio_buffer.clear', 'response.create']);
  const next = sent.at(-1).response;
  assert.equal(next.tool_choice, 'none');
  assert.match(JSON.stringify(next.input), /Spirited Away/);
  assert.doesNotMatch(JSON.stringify(next.input), /Endgame|private-film-id|showtimeId/);
  assert.equal(captions.at(-1), '');
  await finishTool(event, 'wrong', 'select_seats', { action: 'show', labels: [] });
  await finishTool(event, 'stale', 'prepare_booking', { choice: 'selected', intent: 'hold' });
  assert.equal(selectSeats.mock.callCount(), 0);
  assert.equal(prepare.mock.callCount(), 0);
  await event({ type: 'response.created', response: { id: 'correct', metadata: next.metadata } });
  await event({ type: 'output_audio_buffer.started', response_id: 'correct' });
  await event({ type: 'response.output_audio_transcript.done', response_id: 'correct', transcript: 'Spirited Away hợp đấy.' });
  await event({ type: 'output_audio_buffer.stopped', response_id: 'wrong' });
  await event({ type: 'response.done', response: { id: 'correct', status: 'completed', output: [] } });
  await event({ type: 'output_audio_buffer.stopped', response_id: 'correct' });
  assert.deepEqual(messages, [{ role: 'user', text: 'PHIM HOẠT HÌNH' }, { role: 'assistant', text: 'Spirited Away hợp đấy.' }]);
  assert.equal(peer.close.mock.callCount(), 0);
});

test('new speech beats a pending corrected lookup, a delayed native response and late transcription', async t => {
  let resolve;
  const search = t.mock.fn(() => new Promise(done => { resolve = done; }));
  const { event, sent } = await openMockCall(t, search, { readTopic: activeActionFilm });
  await speaking(event, 'one');
  const changed = event({ type: 'conversation.item.input_audio_transcription.completed', item_id: 'one', transcript: 'Không phải Endgame, phim hoạt hình cơ' });
  await event({ type: 'response.created', response: { id: 'late-native' } });
  assert.deepEqual(sent, [{ type: 'response.cancel', response_id: 'late-native' }]);
  await speaking(event, 'two', 'Ngày mai nhé.');
  assert.equal(search.mock.calls[0].arguments[1].aborted, true);
  resolve({ offers: [animation] });
  await changed;
  await event({ type: 'conversation.item.input_audio_transcription.completed', item_id: 'one', transcript: 'Phim kinh dị.' });
  assert.equal(search.mock.callCount(), 1);
  assert(!sent.some(e => e.type === 'response.create'));
});

test('a typed topic correction can discuss film without looking up seats or replaying the old discussion', async t => {
  const { typeMessage, sent, searches } = await openMockCall(t, null, { readTopic: () => ({ engaged: true }) });
  assert(typeMessage('Phim hoạt hình.', true));
  const reply = sent.at(-1).response;
  assert.equal(reply.tool_choice, 'none');
  assert.match(JSON.stringify(reply.input), /hoạt hình/);
  assert.doesNotMatch(JSON.stringify(reply.input), /cinema|offers|totalVND/);
  assert.deepEqual(searches, []);
});

test('uncertain words and a locked booking never change a show or automatically trigger a fresh lookup', async t => {
  let locked = false;
  const { event, sent, searches } = await openMockCall(t, null, { readTopic: () => ({ ...activeActionFilm(), locked }) });
  await speaking(event, 'uncertain');
  await event({ type: 'conversation.item.input_audio_transcription.completed', item_id: 'uncertain',
    transcript: 'Phim hoạt hình', logprobs: [{ logprob: -4.3 }] });
  locked = true;
  await speaking(event, 'held', 'Phim hoạt hình');
  assert.deepEqual(searches, []);
  assert.deepEqual(sent, []);
});
test('ordinary film talk stays native, but an incompatible title from the current cinema guide is stopped', async t => {
  const movies = (await server.ssrLoadModule('/src/api/axiosPublic.js')).default;
  t.mock.method(movies, 'get', async path => {
    assert.equal(path, '/assistant/movies');
    return { count: 2, movies: [{ title: 'Avengers: Endgame', genres: 'Hành động' }, animation.movie] };
  });
  const { event, sent, searches, messages } = await openMockCall(t, null, { readTopic: () => ({ engaged: true }) });
  await speaking(event, 'program', 'Rạp đang có gì?');
  await finishTool(event, 'list', 'list_movies', { day: 'upcoming' });
  sent.length = 0;
  await speaking(event, 'animation', 'Phim hoạt hình.');
  await event({ type: 'response.created', response: { id: 'natural' } });
  await event({ type: 'output_audio_buffer.started', response_id: 'natural' });
  await event({ type: 'response.output_audio_transcript.done', response_id: 'natural', transcript: 'Spirited Away thì sao?' });
  await event({ type: 'response.done', response: { id: 'natural', status: 'completed', output: [] } });
  await event({ type: 'output_audio_buffer.stopped', response_id: 'natural' });
  assert.deepEqual(sent, []);
  assert.equal(messages.at(-1).text, 'Spirited Away thì sao?');
  await speaking(event, 'again', 'Không phải Endgame, hoạt hình cơ mà.');
  await event({ type: 'response.created', response: { id: 'drift' } });
  await event({ type: 'response.output_audio_transcript.delta', response_id: 'drift', delta: 'Với End' });
  await event({ type: 'response.output_audio_transcript.delta', response_id: 'drift', delta: 'game thì' });
  assert.deepEqual(sent.map(event => event.type), ['response.cancel', 'output_audio_buffer.clear', 'response.create']);
  assert.match(JSON.stringify(sent.at(-1).response.input), /hoạt hình/);
  assert.doesNotMatch(JSON.stringify(sent.at(-1).response.input), /Endgame|offers/);
  assert.deepEqual(searches, []);
});

test('a clearly recognized topic cannot be lost to a wait that finished before recognition', async t => {
  const { event, sent, searches, messages } = await openMockCall(t, null, { readTopic: () => ({ engaged: true }) });
  await speaking(event, 'correction');
  await finishTool(event, 'pause', 'wait_for_user');
  await event({ type: 'conversation.item.input_audio_transcription.completed', item_id: 'correction', transcript: 'Hoạt hình cơ.' });
  assert.deepEqual(messages, [{ role: 'user', text: 'Hoạt hình cơ.' }]);
  assert.equal(sent.at(-1).response.tool_choice, 'none');
  assert.deepEqual(searches, []);
});

test('a microphone interruption cancels an in-flight replacement before it can play on a new turn', async t => {
  const { event, sent, messages } = await openMockCall(t, async () => ({ offers: [animation] }), { readTopic: activeActionFilm });
  await speaking(event, 'one', 'Phim hoạt hình');
  const old = sent.at(-1).response.metadata;
  await speaking(event, 'two', 'Mình hỏi chuyện khác nhé.');
  await event({ type: 'response.created', response: { id: 'old', metadata: old } });
  await event({ type: 'output_audio_buffer.started', response_id: 'old' });
  await event({ type: 'response.output_audio_transcript.done', response_id: 'old', transcript: 'Old line' });
  await event({ type: 'output_audio_buffer.stopped', response_id: 'old' });
  assert.deepEqual(sent.at(-1), { type: 'response.cancel', response_id: 'old' });
  assert.deepEqual(messages, [{ role: 'user', text: 'Phim hoạt hình' }]);
});
test('a failed new search retires the rejected screen before the caller asks about another day', async t => {
  const { typeMessage, event, sent } = await openMockCall(t, async () => undefined, { readTopic: activeActionFilm });
  assert(typeMessage('Không phải Endgame, phim hoạt hình cơ.'));
  await new Promise(resolve => setImmediate(resolve));
  const answer = sent.at(-1).response;
  assert.match(JSON.stringify(answer.input), /unavailable/);
  await event({ type: 'response.created', response: { id: 'new', metadata: answer.metadata } });
  await event({ type: 'response.done', response: { id: 'new', status: 'completed', output: [] } });
  assert.match(sent.at(-1).item.content[0].text, /hoạt hình.*chưa chọn suất hay ghế/);
  assert.doesNotMatch(sent.at(-1).item.content[0].text, /Endgame/);
});
test('a safe spoken update and the corrected seat lookup run together, with one read and one final answer', async t => {
  const search = t.mock.fn(async () => ({ offers: [animation] }));
  const { event, sent, messages, events } = await openMockCall(t, search, { readTopic: activeActionFilm });
  await speaking(event, 'switch');
  await event({ type: 'response.created', response: { id: 'update' } });
  await event({ type: 'response.output_item.added', response_id: 'update', item: { type: 'message', phase: 'commentary', id: 'update-audio' } });
  await event({ type: 'response.output_audio_transcript.delta', response_id: 'update', delta: 'Để mình coi.' });
  const redirected = event({ type: 'conversation.item.input_audio_transcription.completed', item_id: 'switch', transcript: 'Phim hoạt hình' });
  assert.equal(search.mock.callCount(), 1);
  assert.equal(search.mock.calls[0].arguments[0], 'Phim hoạt hình');
  await event({ type: 'output_audio_buffer.started', response_id: 'update' });
  assert.equal(events.at(-1), 'speaking');
  assert.deepEqual(sent, []);
  await finishTool(event, 'update', 'find_tickets', { message: 'Endgame' });
  await redirected;
  assert.deepEqual(sent.map(e => e.type), ['conversation.item.create', 'response.create']);
  assert.equal(sent[0].item.call_id, 'update');
  assert.match(sent[0].item.output, /Spirited Away/);
  assert.doesNotMatch(JSON.stringify(sent), /Endgame/);
  await event({ type: 'output_audio_buffer.stopped', response_id: 'update' });
  assert.equal(events.at(-1), 'searching');
  assert.equal(search.mock.callCount(), 1);
  assert.deepEqual(messages, [{ role: 'user', text: 'Phim hoạt hình' }]);
});

test('the caller can interrupt a spoken update during an in-flight genre change without reviving its tool', async t => {
  const search = t.mock.fn(async () => ({ offers: [animation] }));
  const { event, sent } = await openMockCall(t, search, { readTopic: activeActionFilm });
  await speaking(event, 'switch');
  await event({ type: 'response.created', response: { id: 'update' } });
  await event({ type: 'response.output_item.added', response_id: 'update', item: { type: 'message', phase: 'commentary' } });
  const pending = event({ type: 'conversation.item.input_audio_transcription.completed', item_id: 'switch', transcript: 'Phim hoạt hình' });
  await speaking(event, 'new', 'Khoan đã.');
  await pending;
  await finishTool(event, 'update', 'prepare_booking', { choice: 'selected', intent: 'hold' });
  assert.ok(search.mock.calls[0].arguments[1].aborted);
  assert.deepEqual(sent, []);
});
test('if recognition arrives first, a stale film or a full native reply cannot pass as an acknowledgement', async t => {
  const { event, sent, searches } = await openMockCall(t, null, {
    readTopic: () => ({ ...activeActionFilm(), title: 'Avengers: Endgame' }),
  });
  for (const [id, phase, text] of [['wrong-film', 'commentary', 'Endgame nhé'], ['wrong-genre', 'commentary', 'Hành động ha'], ['answer', 'final_answer']]) {
    sent.length = 0;
    await speaking(event, id);
    await event({ type: 'response.created', response: { id } });
    const ready = event({ type: 'conversation.item.input_audio_transcription.completed', item_id: id, transcript: 'Phim hoạt hình' });
    await event({ type: 'response.output_item.added', response_id: id, item: { type: 'message', phase } });
    if (text) await event({ type: 'response.output_audio_transcript.delta', response_id: id, delta: text });
    await ready;
    assert(sent.some(e => e.type === 'response.cancel' && e.response_id === id));
    assert.equal(sent.filter(e => e.type === 'response.create').length, 1);
    assert.doesNotMatch(JSON.stringify(sent.at(-1).response.input), /Endgame/);
  }
  assert.deepEqual(searches, ['Phim hoạt hình', 'Phim hoạt hình', 'Phim hoạt hình']);
});
