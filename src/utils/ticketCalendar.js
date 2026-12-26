import { getShowtimeStartFromBooking } from './showtimeHelper.js';

const stamp = (date) => date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const text = (value) => String(value).replace(/([\\;,])/g, '\\$1').replace(/\r\n?|\n/g, '\\n');

// RFC 5545 folds at 75 octets, including the leading space of each continuation.
const fold = (line) => {
  const encoder = new TextEncoder();
  let length = 0;
  let result = '';
  for (const char of line) {
    const size = encoder.encode(char).length;
    if (length + size > 75) {
      result += '\r\n ';
      length = 1;
    }
    result += char;
    length += size;
  }
  return result;
};

// Email and manual download describe one event. Older bookings keep their showtime UID.
export const calendarInvitation = (booking) => {
  if (booking?.TrangThai !== 'DA_THANH_TOAN' || booking.GiaLap || booking.demo) return null;
  const invite = booking.LoiMoiLich;
  if (!invite || typeof invite.UID !== 'string') return null;
  const uid = /^([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})@[a-z0-9.-]+$/i.exec(invite.UID);
  if (!uid || uid[1].toLowerCase() === String(booking.MaPhieuDat).toLowerCase()) return null;
  return invite;
};

export const ticketCalendar = (booking, now = new Date()) => {
  if (booking?.TrangThai !== 'DA_THANH_TOAN') return '';
  const start = getShowtimeStartFromBooking(booking);
  const show = booking.Phim ?? booking.ChiTietDatVes?.[0]?.SuatChieu;
  const movie = show?.Phim ?? show;
  const duration = Number(movie?.ThoiLuong);
  if (!start || start <= now || !movie?.TenPhim || !show.MaSuatChieu ||
      !Number.isInteger(duration) || duration < 1 || duration > 1440) return '';
  const end = new Date(start.getTime() + duration * 60000);
  const room = show.TenPhong ?? show.PhongChieu?.TenPhong;
  const seats = booking.DanhSachGhe ?? booking.ChiTietDatVes?.map(ticket => ticket.Ghe?.TenGhe);
  // Never put an admission credential or a booking identifier in a calendar.
  const uid = calendarInvitation(booking)?.UID ?? `${encodeURIComponent(show.MaSuatChieu)}@nexcinema.local`;
  const notes = [
    (booking.demo || booking.GiaLap) && 'Vé thử cục bộ',
    seats?.length && `Ghế ${seats.join(', ')}`,
    'Xem mã QR trong mục Vé của tôi trên NexCinema.',
  ].filter(Boolean).join('\n');
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//NexCinema//Tickets//VI',
    'BEGIN:VEVENT', `UID:${uid}`, `DTSTAMP:${stamp(now)}`,
    `DTSTART:${stamp(start)}`, `DTEND:${stamp(end)}`,
    `SUMMARY:${text(movie.TenPhim)}`, `LOCATION:${text(['NexCinema', room].filter(Boolean).join(' · '))}`,
    `DESCRIPTION:${text(notes)}`, 'CLASS:PRIVATE', 'END:VEVENT', 'END:VCALENDAR', '',
  ].map(fold).join('\r\n');
};
