import { dayMonth, upcoming } from './cinemaCalendar.js';
import { formatShowtimeTime } from './showtimeHelper.js';
import { findSingleSeatGapViolations, getSelectedCapacity, MAX_CAPACITY_PER_BOOKING } from './seatSelectionRules.js';
import { formatVND } from './formatHelper.js';

const positions = { center: 'Ở giữa', front: 'Hàng đầu', back: 'Hàng sau', aisle: 'Gần lối đi' };
const types = { vip: 'Ghế VIP', standard: 'Ghế thường', double: 'Ghế đôi' };
const sorts = { price: 'Tiết kiệm', short: 'Phim ngắn', early: 'Sớm nhất', late: 'Muộn nhất' };
const clock = minute => `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;

/** Every visible constraint is removable. Related fields are cleared together. */
export const criteriaFor = ({ preferences: p, movieTitle, similarTitle }) => {
  const exact = p.after != null && p.before === p.after + 1;
  return [
    ['movieId', movieTitle, 'showtimeId'],
    ['unknownTitle', p.unknownTitle],
    ['similarTo', p.similarTo && (similarTitle ? `Giống ${similarTitle}` : 'Phim tương tự'), 'showtimeId'],
    ['shortlist', p.shortlist?.length && `Đã lưu (${p.shortlist.length})`, 'showtimeId'],
    ['showtimeId', p.showtimeId && 'Suất đã chọn'],
    ['date', p.date && dayMonth(p.date), 'showtimeId'],
    ['weekend', p.weekend && 'Cuối tuần'],
    ['after', p.after != null && (exact ? clock(p.after) : `${p.strictAfter ? 'Sau' : 'Từ'} ${clock(p.after)}`), 'strictAfter', ...(exact ? ['before'] : [])],
    ['before', !exact && p.before != null && `Trước ${clock(p.before)}`],
    ['endBy', p.endBy != null && `Kết thúc trước ${clock(p.endBy)}`],
    ['maxTotal', p.maxTotal && `${p.strictBudget ? '<' : '≤'} ${formatVND(p.perPerson || p.maxTotal)}${p.perPerson ? '/người' : ''}`, 'strictBudget', 'perPerson'],
    ['row', p.row && `Hàng ${p.row}`], ['places', p.places?.join(', ')],
    ['duration', p.duration && `≤ ${p.duration} phút`], ['family', p.family && 'Mọi lứa tuổi'],
    ['genre', p.genre], ['format', p.format], ['seat', types[p.seat]], ['position', positions[p.position]],
    ['theme', p.theme], ['sort', sorts[p.sort]], ['excludeMovieId', p.excludeMovieId && 'Đổi phim'],
  ].filter(([, label]) => label);
};

/** Route state is a suggestion only. Match IDs, room time and amounts against a fresh seat map. */
export const reviewRequest = offer => ({
  showtimeId: offer.showtimeId, movieId: offer.movie.id, movieTitle: offer.movie.title, date: offer.date, time: offer.time,
  ids: offer.seats.map(s => s.id), labels: offer.seats.map(s => s.label),
  total: offer.total, people: offer.seats.reduce((sum, s) => sum + s.capacity, 0),
});

export const verifiedSelection = (request, map) => {
  if (!Array.isArray(map?.Ghe) || !request || !Array.isArray(request.ids) || !request.ids.length || request.ids.length > 8
    || new Set(request.ids).size !== request.ids.length || !Array.isArray(request.labels) || request.labels.length !== request.ids.length
    || request.showtimeId !== map.SuatChieu?.MaSuatChieu || request.movieId !== map.Phim?.MaPhim
    || request.date !== map.SuatChieu?.NgayChieu?.slice(0, 10)
    || request.time !== map.SuatChieu?.GioChieu?.match(/(?:T|^)(\d{2}:\d{2})/)?.[1]) return [];
  const seats = request.ids.map(id => map.Ghe.find(s => s.MaGheSuatChieu === id && id && s.TrangThai === 'TRONG'));
  if (seats.some((seat, i) => !seat || seat.TenGhe !== request.labels[i])) return [];
  if (seats.reduce((sum, s) => sum + s.GiaVeTinhToan, 0) !== request.total
    || getSelectedCapacity(seats) !== request.people || request.people > MAX_CAPACITY_PER_BOOKING
    || !findSingleSeatGapViolations(map, seats).isValid) return [];
  return seats;
};

export const matchesScreening = (offer, map, now) => Boolean(map?.SuatChieu && map.Phim
  && offer.showtimeId === map.SuatChieu.MaSuatChieu && offer.movie.id === map.Phim.MaPhim
  && offer.date === map.SuatChieu.NgayChieu?.slice(0, 10)
  && offer.time === formatShowtimeTime(map.SuatChieu.GioChieu)
  && upcoming(map.SuatChieu, now)
  && offer.movie.title === map.Phim.TenPhim && offer.movie.duration === map.Phim.ThoiLuong
  && offer.movie.rating === map.Phim.GioiHanTuoi
  && offer.room === map.PhongChieu?.TenPhong && offer.format === map.LoaiPhong?.TenLoaiPhong
  && offer.endsAt === formatShowtimeTime(map.SuatChieu.GioKetThuc));

// Recheck every displayed detail, including prices that could offset each other.
export const verifyCallOffer = (offer, map, now) => {
  const seats = verifiedSelection(reviewRequest(offer), map);
  if (!seats.length || !matchesScreening(offer, map, now)) return [];
  return seats.every((seat, i) => seat.GiaVeTinhToan === offer.seats[i].price
    && seat.SucChua === offer.seats[i].capacity && seat.TenLoaiGhe === offer.seats[i].type) ? seats : [];
};

export const matchesHold = (result, showtimeId, ids, now = Date.now()) =>
  result?.MaSuatChieu === showtimeId && Date.parse(result.ThoiGianHetHan) > now
  && Array.isArray(result.DanhSachGhe) && result.DanhSachGhe.length === ids.length
  && ids.every(id => result.DanhSachGhe.some(seat => seat.MaGheSuatChieu === id && seat.TrangThai === 'DANG_GIU'));
