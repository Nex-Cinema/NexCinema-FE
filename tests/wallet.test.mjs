import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatShowtimeTime, getShowtimeStartFromBooking } from '../src/utils/showtimeHelper.js';
import { formatCinemaDateTime } from '../src/utils/cinemaCalendar.js';
import { ticketPass } from '../src/utils/ticketPass.js';
import { ticketCalendar } from '../src/utils/ticketCalendar.js';

const now = new Date('2026-12-20T00:00:00Z');
const slot = {
  MaSuatChieu: 'slot-2', NgayChieu: '2026-12-27T00:00:00.000Z',
  GioChieu: '1970-01-01T17:00:00.000Z',
};
const film = { TenPhim: 'Inside Out 2', ThoiLuong: 96 };
const paid = { TrangThai: 'DA_THANH_TOAN', MaPhieuDat: 'customer-reservation', QRPayload: 'QR_customer-reservation' };
const summary = { ...paid, Phim: { ...slot, ...film, TenPhong: 'Phòng 1' }, DanhSachGhe: ['E3–E4'] };
const detail = { ...paid, ChiTietDatVes: [
  { SuatChieu: { ...slot, Phim: film, PhongChieu: { TenPhong: 'Phòng 1' } }, Ghe: { TenGhe: 'E3–E4' } },
] };

test('offline ticket only uses a matching paid admission code and never includes account data', () => {
  const id = '123e4567-e89b-12d3-a456-426614174000';
  const receipt = { ...detail, MaPhieuDat: id, QRPayload: 'QR_' + id, GiaLap: true, Email: 'guest@example.org',
    ChiTietDatVes: [{ ...detail.ChiTietDatVes[0], Ghe: { TenGhe: 'E3–E4', SucChua: 2 } }] };
  assert.deepEqual(ticketPass(receipt, now), {
    title: 'Inside Out 2', room: 'Phòng 1', day: '27/12/2026', time: '17:00',
    seats: ['E3–E4'], qr: 'QR_' + id, guests: 2, demo: true,
  });
  for (const attrs of [{ MaPhieuDat: 'other' }, { DaCheckIn: true }, { QRPayload: null },
    { QRPayload: 'invalid' }, { TrangThai: 'CHO_HOAN_TIEN' }, { TrangThai: 'DA_HUY' }, { ChiTietDatVes: [] }]) {
    assert.equal(ticketPass({ ...receipt, ...attrs }, now), null);
  }
  assert.equal(ticketPass(receipt, new Date('2026-12-27T12:00Z')), null);
});

test('wall clock at a Vietnamese cinema maps to a single instant for summary and ticket detail', () => {
  for (const booking of [summary, detail]) {
    const instant = getShowtimeStartFromBooking(booking);
    assert.equal(instant.toISOString(), '2026-12-27T10:00:00.000Z');
    assert.equal(formatCinemaDateTime(instant), '17:00 · 27/12/2026');
  }
  assert.equal(formatShowtimeTime(new Date(slot.GioChieu)), '17:00');
  assert.equal(getShowtimeStartFromBooking({ Phim: { ...slot, GioChieu: '0:30:00' } }).toISOString(), '2026-12-26T17:30:00.000Z');
});

test('downloaded calendar contains the movie, room, seats and duration but no admission credentials', () => {
  const calendar = ticketCalendar(summary, now);
  assert.equal(ticketCalendar(detail, now), calendar);
  assert.match(calendar, /DTSTART:20261227T100000Z\r\nDTEND:20261227T113600Z/);
  assert.match(calendar, /SUMMARY:Inside Out 2\r\nLOCATION:NexCinema · Phòng 1/);
  assert.match(calendar, /Ghế E3–E4/);
  assert.doesNotMatch(calendar, /customer-reservation|QR_/);
  assert.ok(calendar.endsWith('END:VCALENDAR\r\n'));
});

test('invalid dates, bad hours, cancelled or past shows cannot be exported', () => {
  for (const change of [{ GioChieu: '25:00' }, { NgayChieu: 'invalid' }, { GioChieu: '' }, { ThoiLuong: null }]) {
    assert.equal(ticketCalendar({ ...summary, Phim: { ...summary.Phim, ...change } }, now), '');
  }
  assert.equal(ticketCalendar({ ...detail, TrangThai: 'DA_HUY' }, now), '');
  assert.equal(ticketCalendar(detail, new Date('2026-12-27T10:00:00Z')), '');
  assert.equal(ticketCalendar(null, now), '');
});

test('calendar escapes text, folds UTF-8 accurately and handles a movie ending after midnight', () => {
  const title = 'Phim, có; dấu \\ và xuống dòng\r\nBEGIN:VEVENT ' + '⚡Đêm'.repeat(40);
  const calendar = ticketCalendar({ ...summary, Phim: { ...summary.Phim, TenPhim: title, GioChieu: '23:45' } }, now);
  assert.ok(calendar.split('\r\n').every(line => Buffer.byteLength(line) <= 75));
  assert.equal(calendar.split('\r\nBEGIN:VEVENT').length, 2);
  assert.ok(calendar.replaceAll('\r\n ', '').includes('Phim\\, có\\; dấu \\\\ và xuống dòng\\nBEGIN:VEVENT ' + '⚡Đêm'.repeat(40)));
  assert.match(calendar, /DTEND:20261227T182100Z/);
});
test('calendar downloads share the invitation UID without exposing the attendee or asking for another RSVP', () => {
  const UID = '26ed08ec-dc8a-4c39-b8d6-74ec27cc7c52@example.test';
  for (const booking of [summary, detail]) {
    for (const TrangThai of ['CHO_GUI', 'DA_GUI', 'KHONG_GUI']) {
      const event = ticketCalendar({ ...booking, LoiMoiLich: { UID, TrangThai } }, now);
      assert.ok(event.includes('UID:' + UID + '\r\n'));
      assert.doesNotMatch(event, /ATTENDEE|ORGANIZER|METHOD:REQUEST|customer-reservation|QR_/);
    }
  }
  const legacy = ticketCalendar(summary, now);
  assert.match(legacy, /UID:slot-2@nexcinema.local/);
  assert.equal(ticketCalendar({ ...summary, LoiMoiLich: { UID: UID + '\r\nBEGIN:VEVENT' } }, now), legacy);
  assert.equal(ticketCalendar({ ...summary, MaPhieuDat: UID.split('@')[0], LoiMoiLich: { UID } }, now), legacy);
  assert.equal(ticketCalendar({ ...summary, GiaLap: true, LoiMoiLich: { UID } }, now), ticketCalendar({ ...summary, GiaLap: true }, now));
});
