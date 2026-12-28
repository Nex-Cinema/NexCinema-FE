import { changeView, previewConflict, viewActions, viewFacts } from './seatView.js';
import { seatOrder } from '../../utils/checkout.js';
import { compareRows, getSeatColumn as col, getSeatRow as row } from '../../utils/seatMapHelper.js';
import { findSingleSeatGapViolations, getSelectedCapacity as capacity, MAX_CAPACITY_PER_BOOKING } from '../../utils/seatSelectionRules.js';

const width = seat => Number(seat.DoRongCot) || 1;
const end = seat => col(seat) + width(seat) - 1;
const usable = seat => seat?.TrangThai === 'TRONG' && seat.KhaDung !== false && seat.KhaDung !== 0 && Boolean(seat.MaGheSuatChieu)
  && Number.isSafeInteger(seat.GiaVeTinhToan) && seat.GiaVeTinhToan >= 0 && seat.SucChua > 0;
const available = map => map.Ghe.filter(usable);
const sameChair = (a, b) => a.MaGheSuatChieu === b.MaGheSuatChieu;
const findUnit = (map, name, n) => map.Ghe.find(s => row(s) === name && col(s) <= n && n <= end(s));
const distinct = seats => seats.filter((seat, i) => seats.findIndex(s => sameChair(s, seat)) === i);

// A double seat is indivisible, even when a caller names each cushion separately.
export const resolveLabel = (map, label) => {
  if (typeof label !== 'string' || label.length > 20) return;
  const parts = /^([A-Z]{1,2})0?([1-9]\d?)(?:[–-]([A-Z]{1,2})?0?([1-9]\d?))?$/.exec(
    label.toUpperCase().replace(/\s+/g, ''));
  if (!parts) return;
  const seat = findUnit(map, parts[1], Number(parts[2]));
  if (!seat || !parts[4]) return seat;
  if (seat === findUnit(map, parts[3] || parts[1], Number(parts[4]))) return seat;
};

export const gapAt = (map, seats) => findSingleSeatGapViolations(map, seats).violations[0]?.label;

export const selectionIssue = (map, seats) => {
  if (!seats.length) return 'Chưa chọn ghế.';
  if (capacity(seats) > MAX_CAPACITY_PER_BOOKING) return 'Mỗi lần có thể chọn tối đa 8 người.';
  if (seats.some(seat => !usable(seat))) return 'Có ghế không còn trống.';
  const gap = gapAt(map, seats);
  return gap ? 'Ghế ' + gap + ' sẽ bị lẻ. Hãy chọn thêm hoặc đổi vị trí.' : '';
};

export const seatOffer = (source, map, selection) => {
  const seats = [...selection].sort(seatOrder).map(s => ({
    id: s.MaGheSuatChieu, label: s.TenGhe, type: s.TenLoaiGhe, capacity: s.SucChua, price: s.GiaVeTinhToan,
  }));
  const picked = new Set(seats.map(s => s.id));
  const rows = new Map();
  for (const unit of [...map.Ghe].sort(seatOrder)) {
    const name = row(unit);
    if (!rows.has(name)) rows.set(name, []);
    rows.get(name).push([col(unit), width(unit), picked.has(unit.MaGheSuatChieu) ? 2 : usable(unit) ? 1 : 0]);
  }
  return {
    ...source, seats, remaining: capacity(available(map)), total: seats.reduce((sum, s) => sum + s.price, 0),
    layout: { columns: map.SoDoGhe.TongCot, rows: [...rows].map(([name, units]) => ({ name, units })) },
  };
};

const centered = (map, people) => {
  const groups = [];
  const middle = (map.SoDoGhe.TongCot + 1) / 2;
  const rows = [...new Set(map.Ghe.map(row))].sort(compareRows);
  for (const seat of available(map)) {
    const seats = [seat];
    while (capacity(seats) < people) {
      const next = findUnit(map, row(seat), end(seats.at(-1)) + 1);
      if (!usable(next)) break;
      seats.push(next);
    }
    if (capacity(seats) !== people || gapAt(map, seats)) continue;
    const depth = Math.abs(rows.indexOf(row(seat)) - (rows.length - 1) / 2);
    const offset = Math.abs((col(seat) + end(seats.at(-1))) / 2 - middle);
    groups.push({ seats, distance: offset + depth });
  }
  return groups.sort((a, b) => a.distance - b.distance)[0]?.seats;
};

const moved = (map, selection, direction) => {
  const rows = [...new Set(map.Ghe.map(row))].sort(compareRows);
  const positions = { left: [0, -1], right: [0, 1], forward: [-1, 0], back: [1, 0] };
  const [vertical, horizontal] = positions[direction];
  const target = selection.map(seat => {
    const line = rows[rows.indexOf(row(seat)) + vertical];
    return findUnit(map, line, col(seat) + horizontal * width(seat));
  });
  if (!target.length || target.some(s => !usable(s))) return;
  const seats = distinct(target);
  if (capacity(seats) === capacity(selection) && seats.every(s => s.SucChua === 1 || selection.some(t => t.SucChua === 2))) return seats;
};

export const seatActions = ['show', 'inspect', 'replace', 'add', 'remove', 'clear', 'restore', 'center', 'left', 'right', 'forward', 'back', ...viewActions];

export const validSeatAction = args => {
  if (!args || !seatActions.includes(args.action) || !Array.isArray(args.labels) || args.labels.length > 8
    || Object.keys(args).some(k => k !== 'action' && k !== 'labels')) return false;
  if (args.action === 'preview') return args.labels.length <= 2 &&
    args.labels.every(label => typeof label === 'string' && label.length <= 20 && label.trim());
  const named = ['replace', 'add', 'remove'].includes(args.action);
  return (args.action === 'inspect' || named === Boolean(args.labels.length))
    && args.labels.every(s => typeof s === 'string' && s.length <= 20 && s.trim());
};

export const changeSeats = (room, action, labels = []) => {
  const { map, selected, source } = room;
  if (!map || !validSeatAction({ action, labels })) return { error: 'Chưa rõ bạn muốn chọn ghế nào.' };
  if (viewActions.includes(action)) return changeView(room, action, labels);
  let picks = labels.map(label => resolveLabel(map, label));
  if (picks.some(s => !s)) return { error: 'Không tìm thấy vị trí đó trên sơ đồ.' };
  picks = distinct(picks);
  if (action === 'show' || action === 'inspect') return { inspect: picks };
  if (action === 'remove' && picks.some(s => !selected.some(t => sameChair(t, s)))) {
    return { error: 'Ghế cần bỏ chưa được chọn.' };
  }
  let next;
  switch (action) {
    case 'clear': next = []; break;
    case 'restore': next = source.seats.map(s => map.Ghe.find(t => t.MaGheSuatChieu === s.id)); break;
    case 'replace': next = picks; break;
    case 'add': next = distinct([...selected, ...picks]); break;
    case 'remove': next = selected.filter(s => !picks.some(t => sameChair(t, s))); break;
    case 'center': next = centered(map, capacity(selected) || source.seats.reduce((n, s) => n + s.capacity, 0)); break;
    default: next = moved(map, selected, action);
  }
  if (!next || next.some(s => !usable(s))) return { error: 'Vị trí đó không khả dụng. Vẫn giữ nguyên lựa chọn trên màn hình.' };
  if (capacity(next) > MAX_CAPACITY_PER_BOOKING) return { error: 'Chọn tối đa 8 người mỗi lần.' };
  return { selected: next.sort(seatOrder) };
};

const position = (seat, map) => {
  const offset = (col(seat) + end(seat)) / 2 - (map.SoDoGhe.TongCot + 1) / 2;
  return Math.abs(offset) <= 0.5 ? 'giữa' : offset < 0 ? 'trái' : 'phải';
};

// Share only the public seat labels, prices and geometry. Account, QR and
// internal seat/show identifiers never leave the browser via the call.
export const seatFacts = (room, inspect = []) => {
  const { offer, selected, map } = room;
  if (!map) return { status: 'unavailable' };
  const preview = viewFacts(room);
  const describe = s => ({
    seat: s.TenGhe, position: position(s, map), type: s.TenLoaiGhe, capacity: s.SucChua,
    available: usable(s), ...(usable(s) && { priceVND: s.GiaVeTinhToan }),
  });
  return {
    status: 'seating', title: offer.movie.title, date: offer.date, time: offer.time, room: offer.room,
    selected: selected.map(describe), partySize: capacity(selected), totalVND: offer.total,
    ...(inspect.length && { inspected: inspect.map(describe) }),
    ...(preview && { preview }),
    ...(room.noWebGL && { previewUnavailable: true }),
    ...(room.issue && { issue: room.issue }), ...(room.offline && { offline: true }),
  };
};

// Evidence comes only from a finalized transcript of this live turn, never
// from tool arguments, chat, an earlier phrase or the assistant's own speech.
export const explicitHold = (transcript, room) => {
  if (previewConflict(room) || typeof transcript !== 'string' || !room?.offer?.seats.length || /[?？]/.test(transcript)) return false;
  const text = transcript.toLowerCase().normalize('NFC').replace(/^đúng rồi[,.! ]+/u, '')
    .normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, ' ').trim();
  if (/\b(khong|chua|khoan|dung|doi|neu|muon hoi|tu tu|nghi|kha nang|vi du|noi|thu xem|gia su|bao nhieu|hay la|huy|thay|bo|sai|cho da|nua|sao|duoc khong|xem nao)\b/.test(text)) return false;
  if (/\b(giua|trung tam)\b/.test(text) && (!room.map || !room.selected.every(s => position(s, room.map) === 'giữa'))) return false;
  const counts = { mot: 1, hai: 2, ba: 3, bon: 4, nam: 5, sau: 6, bay: 7, tam: 8 };
  const counted = text.replace(/\b(mot|hai|ba|bon|nam|sau|bay|tam|[1-8]) (ghe|ve|cho)\b/g,
    (match, n, unit) => (counts[n] || Number(n)) === capacity(room.selected) ? unit : match);
  if (/\bcap\b/.test(counted) && capacity(room.selected) !== 2) return false;
  const phrase = counted.replace(/^(?:(?:ok(?:ay)?|o ke|u|uh|roi|vang|the thi|the|vay|nex oi|minh|toi|anh|em|chi|cai|cap|ghe|cho|o|hang|phia|ngoi|giua|trung tam|nay|do|on|dep|tot|rat|nhin|thich|ung|nhe|nha|di|luon|duoc|day|la|thi|qua|hop|ly) )+/, '');
  return /^(?:xac nhan (?:dat|giu)(?: ghe| cho| ve)?|(?:dat|giu)(?: luon)?(?: cap)?(?: ghe| cho| ve| suat)?(?: nay| do)?)(?: (?:luon|di|nhe|nha|giup|ho|cho|minh|toi|tui|anh|chi|em|voi|a))*$/.test(phrase)
    && /\b(?:xac nhan|luon|di|giup|ho|cho minh|cho toi|nhe|nha)\b/.test(phrase);
};
