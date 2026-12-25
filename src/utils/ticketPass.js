import { normalizeAdmissionQr } from './admissionQr.js';
import { formatCinemaDateTime } from './cinemaCalendar.js';
import { getShowtimeStartFromBooking } from './showtimeHelper.js';
import { seatOrder } from './checkout.js';

// Use only the receipt supplied by the booking service. Never reconstruct a QR
// from a booking ID or copy customer and transaction data into the image.
export const ticketPass = (booking, now = new Date()) => {
  if (booking?.TrangThai !== 'DA_THANH_TOAN' || booking.DaCheckIn || !booking.QRPayload) return null;
  try {
    if (normalizeAdmissionQr(booking.QRPayload) !== booking.QRPayload
      || booking.QRPayload.slice(3) !== booking.MaPhieuDat) return null;
  } catch { return null; }
  const entries = booking.ChiTietDatVes || [];
  const show = entries[0]?.SuatChieu;
  const start = getShowtimeStartFromBooking(booking);
  const duration = Number(show?.Phim?.ThoiLuong) || 0;
  if (!start || start.getTime() + duration * 60000 <= now.getTime()
    || !show?.Phim?.TenPhim || !show?.PhongChieu?.TenPhong) return null;
  const seats = entries.map(ticket => ticket.Ghe);
  if (seats.some(seat => !seat?.TenGhe)) return null;
  const [time, day] = formatCinemaDateTime(start).split(' · ');
  return {
    title: show.Phim.TenPhim, room: show.PhongChieu.TenPhong,
    seats: seats.sort(seatOrder).map(seat => seat.TenGhe),
    guests: seats.reduce((n, seat) => n + Number(seat.SucChua || 1), 0),
    qr: booking.QRPayload, demo: Boolean(booking.demo || booking.GiaLap), time, day,
  };
};

// A self-contained portrait pass, optimized for a phone screen at the door.
// All artwork is drawn locally. Keep a white quiet zone around the supplied QR.
export const paintTicketPass = (pass, qrCanvas) => {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  const font = (size, weight) => `${weight} ${size}px "Be Vietnam Pro", sans-serif`;
  const ink = '#121319';
  const red = '#d71920';
  const paper = '#ffffff';
  const muted = '#c3c5cc';
  const lines = (items, limit, size, joiner) => {
    ctx.font = font(size, 700);
    const rows = [];
    for (const word of items) {
      const trial = [rows.at(-1), word].filter(Boolean).join(joiner);
      if (rows.length && ctx.measureText(trial).width <= limit) rows[rows.length - 1] = trial;
      else rows.push(word);
    }
    return rows;
  };
  const film = lines(pass.title.split(/\s+/), 692, 56, ' ');
  const seats = lines(pass.seats, 682, 46, ', ');
  const details = 244 + film.length * 68;
  const tear = details + 212 + seats.length * 60;
  canvas.width = 828;
  canvas.height = tear + 626;
  const text = (value, x, y, size, weight, color, align = 'left', width = 696) => {
    ctx.font = font(size, weight);
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(value, x, y, width);
  };
  ctx.fillStyle = ink;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = paper;
  ctx.beginPath();
  ctx.roundRect(26, 26, 776, canvas.height - 52, 38);
  ctx.fill();
  ctx.fillStyle = red;
  ctx.beginPath();
  ctx.roundRect(66, 62, 64, 64, 16);
  ctx.fill();
  ctx.save();
  ctx.translate(66, 62);
  ctx.scale(64 / 36, 64 / 36);
  ctx.fillStyle = paper;
  ctx.fill(new Path2D('M8 8h5.5L23 20V8h5v20h-5.5L13 16v12H8z'));
  ctx.fillStyle = red;
  for (const x of [9.3, 24.3]) {
    for (const y of [10, 15, 20, 25]) ctx.fillRect(x, y, 2.4, 2);
  }
  ctx.restore();
  text('NexCinema', 150, 111, 42, 800, ink);
  text(pass.demo ? 'VÉ THỬ' : 'VÉ ĐIỆN TỬ', 762, 103, 23, 700, red, 'right');
  ctx.fillStyle = ink;
  ctx.fillRect(26, 162, 776, tear - 162);
  film.forEach((row, index) => text(row, 66, 240 + index * 68, 56, 700, paper));
  text('SUẤT CHIẾU', 66, details, 22, 600, muted);
  text('PHÒNG', 466, details, 22, 600, muted);
  text(`${pass.time} · ${pass.day}`, 66, details + 52, 33, 700, paper, 'left', 378);
  text(pass.room, 466, details + 52, 33, 700, paper, 'left', 296);
  text(`GHẾ  /  ${pass.guests} NGƯỜI`, 66, details + 125, 22, 600, muted);
  seats.forEach((row, index) => text(row, 66, details + 188 + index * 60, 46, 700, paper));
  ctx.strokeStyle = '#b4b6be';
  ctx.lineWidth = 3;
  ctx.setLineDash([12, 12]);
  ctx.beginPath();
  ctx.moveTo(60, tear - 22);
  ctx.lineTo(768, tear - 22);
  ctx.stroke();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(qrCanvas, 192, tear + 8, 444, 444);
  text(pass.demo ? 'VÉ THỬ · KHÔNG DÙNG ĐỂ VÀO RẠP' : 'Xuất trình mã QR khi vào rạp', 414, tear + 481, 29, 700,
    pass.demo ? red : ink, 'center');
  const note = !pass.demo && pass.guests > 1 ? 'Mã dùng cho cả nhóm. Giữ vé riêng tư.' : 'Vui lòng giữ mã QR riêng tư.';
  text(note, 414, tear + 534, 24, 500, '#565863', 'center');
  return canvas;
};
