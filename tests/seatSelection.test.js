import test from 'node:test';
import assert from 'node:assert/strict';
import { changeSeats, explicitHold, gapAt, resolveLabel, seatFacts, seatOffer, selectionIssue,
  validSeatAction } from '../src/services/voice/seatSelection.js';
import { countdown, holdLink, parseHold, readHold } from '../src/utils/holdCode.js';
import { answerTool } from '../src/services/voice/dialogue.js';
import { nextCallView } from '../src/services/voice/seatView.js';

const show = '12345678-1234-abcd-b123-123456789abc';
const source = {
  movie: { title: 'Phim A', id: 'private-film' }, room: 'Phòng 02',
  date: '2027-01-01', time: '19:00', showtimeId: show,
  seats: [{ id: 'private-C3', label: 'C3', capacity: 1 }, { id: 'private-C4', label: 'C4', capacity: 1 }],
};
const chair = (line, i) => {
  const w = line === 'E' ? 2 : 1;
  const start = i * w + 1, name = line + start;
  return {
    MaGheSuatChieu: 'private-' + name, TenGhe: name + (w === 2 ? '–' + line + (start + 1) : ''),
    SoThuTu: start, SucChua: w, DoRongCot: w, TenLoaiGhe: line === 'E' ? 'Đôi' : 'Thường',
    TrangThai: name === 'B1' ? 'DA_DAT' : 'TRONG', GiaVeTinhToan: w === 2 ? 160000 : 90000,
  };
};
const map = {
  SoDoGhe: { TongCot: 6 }, Phim: { TenPhim: source.movie.title }, PhongChieu: { TenPhong: source.room },
  SuatChieu: { MaSuatChieu: show, NgayChieu: source.date },
  Ghe: Array.from('ABCDE').flatMap(row => Array.from({ length: row === 'E' ? 3 : 6 }, (_, i) => chair(row, i))),
};
const draft = (...names) => {
  const selected = names.map(label => resolveLabel(map, label));
  return { source, map, selected, offer: seatOffer(source, map, selected), issue: selectionIssue(map, selected) };
};
const room = draft('C3', 'C4');
const move = (name, ...args) => changeSeats(room, name, args);
const labels = result => result.selected.map(s => s.TenGhe);

test('graphics failure after a live refresh falls back with the latest draft even while checkout is paused', () => {
  const current = { ...room, visible: true, map: structuredClone(map), view: { label: 'C4' } };
  const view = { label: 'B4' };
  for (const paused of [false, true]) {
    const fallback = nextCallView(current, map, null, true, paused);
    assert.equal(fallback.view, null);
    assert.equal(fallback.noWebGL, true);
    assert.equal(fallback.map, current.map);
    assert.equal(fallback.selected, current.selected);
    assert.equal(nextCallView(fallback, current.map, view, false, false), null);
  }
  const other = { ...map, SuatChieu: { MaSuatChieu: 'other-show' } };
  assert.equal(nextCallView(current, other, null, true, false), null);
  assert.equal(nextCallView(current, map, view, false, false), null);
  assert.equal(nextCallView(current, current.map, view, false, true), null);
  assert.equal(nextCallView(current, current.map, view, false, false).view, view);
});

test('a double seat has two positions, one price and one identity', () => {
  const pair = move('replace', 'e 03', 'E4', 'E3-E4', 'E3–4');
  assert.deepEqual(labels(pair), ['E3–E4']);
  assert.equal(seatOffer(source, map, pair.selected).total, 160000);
  assert.equal(seatFacts(draft('E3')).partySize, 2);
  assert.equal(changeSeats(draft('E3'), 'right').selected[0].TenGhe, 'E5–E6');
  for (const label of ['E1–E4', 'A1-B1', 'B3-B4', 'C0', 'C8', 'F3', 'C3&', 3, null]) {
    assert.equal(resolveLabel(map, label), undefined, String(label));
  }
});

test('moving, inspecting, clearing and restoring keep the original draft intact', () => {
  assert.deepEqual(labels(move('left')), ['C2', 'C3']);
  assert.deepEqual(labels(move('right')), ['C4', 'C5']);
  assert.deepEqual(labels(move('forward')), ['B3', 'B4']);
  assert.deepEqual(labels(move('back')), ['D3', 'D4']);
  assert.deepEqual(labels(move('add', 'B4', 'C3')), ['B4', 'C3', 'C4']);
  assert.deepEqual(labels(move('remove', 'C3')), ['C4']);
  assert.deepEqual(labels(move('clear')), []);
  assert.deepEqual(labels(changeSeats(draft(), 'restore')), ['C3', 'C4']);
  assert.deepEqual(labels(changeSeats(draft(), 'center')), ['C3', 'C4']);
  assert.deepEqual(labels(changeSeats(draft('A3', 'A4'), 'center')), ['C3', 'C4']);
  assert(changeSeats(draft('D3', 'D4'), 'back').error, 'moving must not change the seat type to a couple');
  assert(changeSeats(draft('A2'), 'forward').error);
  assert(move('remove', 'C6').error);
  assert(move('replace', 'C5', 'B1').error);
  assert(move('add', 'D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'E2').error);
  const facts = seatFacts(room, move('inspect', 'B1', 'C5').inspect);
  assert.deepEqual(facts.inspected.map(s => s.available), [false, true]);
  assert.equal(facts.inspected[0].priceVND, undefined);
  assert.equal(facts.inspected[1].priceVND, 90000);
  assert.deepEqual(facts.selected.map(s => s.position), ['giữa', 'giữa']);
  assert.equal(facts.totalVND, 180000);
  assert.equal(facts.partySize, 2);
  assert.doesNotMatch(JSON.stringify(facts), /private|12345678|MaGhe|showtimeId/);
  assert.deepEqual(labels(room), ['C3', 'C4']);
});

test('gaps between a selection and the aisle, a taken seat or another selection are surfaced', () => {
  assert.equal(gapAt(map, room.selected), undefined);
  assert.equal(gapAt(map, draft('A2', 'A3').selected), 'A1');
  assert.equal(gapAt(map, draft('B3', 'B4').selected), 'B2');
  assert.equal(gapAt(map, draft('C1', 'C3').selected), 'C2');
  assert.equal(gapAt(map, draft('E3').selected), undefined);
  assert.match(draft('C5').issue, /C6/);
  assert.match(draft('B1').issue, /trống/);
  assert.match(draft().issue, /Chưa chọn/);
});

test('a seat tool cannot add identity, price, actions, order fields or malformed labels', async () => {
  const reject = () => assert.fail('invalid tool passed validation');
  for (const args of [undefined, {}, null, { action: 'pay', labels: [] }, { action: 'replace', labels: [] },
    { action: 'add', labels: [123] }, { action: 'show', labels: [], account: 'abc' },
    { action: 'replace', labels: ['C3'], total: 1 }, { action: 'left', labels: ['D2'] },
    { action: 'replace', labels: [' '] }, { action: 'replace', labels: Array(9).fill('C2') }]) {
    assert.equal(validSeatAction(args), false);
    const call = { name: 'select_seats', arguments: JSON.stringify(args) };
    const result = await answerTool(call, reject, reject, '', reject, reject);
    assert(result.error || result.status === 'missing');
  }
});

test('only direct requests about the highlighted selection allow the demo hold shortcut', () => {
  for (const text of ['Okay cái ghế giữa này ổn đó, đặt đi.', 'Ừ, đặt đi!', 'Xác nhận giữ ghế.',
    'Giữ chỗ này cho mình nhé.', 'Đặt luôn giúp mình', 'Đặt vé đi.', 'Giữ hai ghế này cho mình']) {
    assert.equal(explicitHold(text, room), true, text);
  }
  for (const text of [null, '', 'Đặt', 'Ghế này đẹp', 'Được rồi', 'Ừ, chốt suất này.', 'Đặt đi?',
    'Đừng đặt đi', 'Chưa đặt', 'Không cần đặt', 'Nếu đặt đi thì sao', 'Giả sử mình nói đặt đi',
    'Khoan đặt đi', 'Đặt đi, à thôi', 'Đặt đi nhưng đổi suất mới', 'Đổi ghế rồi đặt đi',
    'Đặt D3 đi', 'Mình nói đặt đi', 'Mình muốn hỏi', 'Đặt vé được không', 'Thử đặt đi',
    'Đặt cho ba người', 'Đặt hai ghế này giúp mình và thanh toán luôn']) {
    assert.equal(explicitHold(text, room), false, text);
  }
  assert(!explicitHold('Ghế giữa này ổn đó đặt đi', draft('C1', 'C2')));
  assert(!explicitHold('Đặt đi', draft()));
  assert(!explicitHold('Giữ hai ghế này cho mình', draft('C3')));
});

test('hold QR displays a current group only and cannot authorize any action', () => {
  const now = 1850000000000;
  const until = now + 600000;
  const { offer } = draft('C3', 'C4', 'E3');
  const url = new URL(holdLink('https://example.com', { offer, until }));
  assert.equal(url.pathname, '/giu-ghe');
  assert.equal(url.search, '');
  assert.doesNotMatch(url.href, /private|token|payment|account|90000/);
  const claim = parseHold(url.hash);
  assert.deepEqual(claim, { show, until, starts: ['C3', 'C4', 'E3'] });
  const live = structuredClone(map);
  for (const label of claim.starts) Object.assign(resolveLabel(live, label), {
    TrangThai: 'DANG_GIU', ThoiGianGiuGhe: new Date(until).toISOString(),
  });
  assert.deepEqual(readHold(claim, live, now), {
    title: 'Phim A', room: 'Phòng 02', date: '2027-01-01', labels: 'C3, C4, E3–E4', total: 340000,
  });
  assert.equal(countdown(600), '10:00');
  assert.equal(countdown(8), '00:08');
  assert.equal(readHold(claim, map, now), undefined);
  assert.equal(readHold(claim, live, until), undefined);
  assert.equal(readHold({ ...claim, show: 'different' }, live, now), undefined);
  assert.equal(readHold({ ...claim, until: until + 1000 }, live, now), undefined);
  resolveLabel(live, 'C4').TrangThai = 'TRONG';
  assert.equal(readHold(claim, live, now), undefined);
  for (const hash of ['', '/', '#bad', '#' + show, url.hash + '.C3', url.hash + '.0',
    url.hash + '.A1.A2.A3.A4.A5.A6', url.hash + '.<tag>', url.hash + '.++', '#'.repeat(123)]) {
    assert.equal(parseHold(hash), undefined, hash);
  }
});
test('voice seat edits respect the two-single-seat exception and multi-letter rows', () => {
  const line = [chair('AA', 0), chair('AA', 1)];
  const room = { ...map, Ghe: [...line, chair('A', 0), chair('Z', 0)] };
  assert.equal(resolveLabel(room, 'AA 1'), line[0]);
  assert.equal(gapAt(room, [line[0]]), undefined);
  assert.equal(selectionIssue(room, [line[0]]), '');
  assert.deepEqual(seatOffer(source, room, line).layout.rows.map(r => r.name), ['A', 'Z', 'AA']);
  assert.ok(selectionIssue(room, [{ ...line[0], MaGheSuatChieu: null }]));
  room.Ghe.push(chair('AA', 2));
  assert.equal(gapAt(room, [line[1]]), 'AA1');
});
test('voice preview compares two real positions without rewriting the draft, price or identity', async () => {
  const before = draft('C3', 'C4');
  const view = changeSeats(before, 'preview', ['a 03', 'D3']).view;
  const active = { ...before, visible: true, view };
  const facts = seatFacts(active);
  assert.deepEqual(facts.selected.map(s => s.seat), ['C3', 'C4']);
  assert.equal(facts.totalVND, 180000);
  assert.equal(facts.preview.seat, 'A3');
  assert.equal(facts.preview.selected, false);
  assert.equal(facts.preview.approximate, true);
  assert(facts.preview.comparison[0].screenAngleDeg > facts.preview.comparison[1].screenAngleDeg);
  assert(!JSON.stringify(facts).includes('private-'));
  assert.equal(explicitHold('Đặt đi', active), false);
  const same = { ...active, view: changeSeats(active, 'preview', ['C4']).view };
  assert.equal(explicitHold('Đặt đi', same), true);
  assert.equal(changeSeats(active, 'view_forward').view, undefined);
  assert.equal(changeSeats(active, 'preview', ['B3', 'X5']).view, undefined);
  assert.equal(changeSeats({ ...active, noWebGL:true }, 'preview', ['A2']).view, undefined);
  const call = { name: 'select_seats', arguments: '{"action":"preview","labels":["D3","E4"]}' };
  const output = await answerTool(call, assert.fail, assert.fail, '', assert.fail, (action, labels) =>
    seatFacts({ ...before, view: changeSeats(before, action, labels).view }));
  assert.deepEqual(output.preview.comparison.map(p => p.seat),['D3','E4']);
});

test('voice can move between two sides of the same double seat without changing its quantity', () => {
  const before = draft('E3');
  const right = { ...before, visible: true, view: changeSeats(before, 'preview', ['E4']).view };
  const left = { ...right, view: changeSeats(right, 'view_left').view };
  assert.equal(seatFacts(right).preview.seat,'E4');
  assert.equal(seatFacts(left).preview.seat,'E3');
  assert.equal(seatFacts(left).preview.unit,'E3–E4');
  assert.equal(seatFacts(right).preview.selected,true);
  assert.equal(seatFacts(left).partySize,2);
  assert.equal(seatFacts(left).totalVND,160000);
  const next = changeSeats(right, 'view_forward').view;
  assert.equal(next.label, 'D4');
  const dimmed = changeSeats({ ...right, view: next }, 'lights_off').view;
  assert.equal(dimmed.label,'D4');
  assert.equal(dimmed.dim,true);
  assert.equal(changeSeats(right, 'audience_off').view.audience,false);
  assert.equal(changeSeats(right, 'overview').view.label,null);
  assert.equal(changeSeats(right, 'top').view.preset,'top');
  assert.equal(changeSeats(right, 'view_right').view.label,'E5');
  assert.equal(changeSeats(draft('D3'), 'view_back').view.label,'E3');
  assert.equal(changeSeats(draft('D3'), 'preview').view.label,'D3');
});

test('a view-only tool never upgrades invalid seats to a selection or accepts unexpected arguments', () => {
  for (const args of [
    {action:'preview',labels:['B1','C4','E3']},
    {action:'preview',labels:[' ']}, {action:'preview',labels:[4]},
    {action:'lights_on',labels:['C2']}, {action:'preview',labels:[],paymentId:'untrusted'},
    {action:'view_back',labels:[],hold:true},
  ]) assert.equal(validSeatAction(args), false);
  const view = changeSeats(room, 'preview', ['B1']).view;
  const result = seatFacts({ ...room, view });
  assert.equal(result.preview.available,false);
  assert.equal(result.preview.selected,false);
  assert(!('priceVND' in result.preview));
  assert.equal(changeSeats(room,'replace',['B1']).selected,undefined);
  assert.deepEqual(labels(move('right')),['C4','C5']);
  assert.equal(changeSeats(room,'view_right').view.label,'C4');
});
