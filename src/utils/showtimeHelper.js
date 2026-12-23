/**
 * Định dạng giờ chiếu từ MySQL TIME, ISO string hoặc Date thành HH:mm.
 * Chuỗi TIME của Prisma được đọc trực tiếp để tránh bị lệch theo timezone trình duyệt.
 *
 * @param {string|Date|null|undefined} value - Giá trị giờ chiếu.
 * @returns {string} Giờ dạng HH:mm hoặc --:-- khi không hợp lệ.
 */
export const formatShowtimeTime = (value) => {
  if (!value) return '--:--';

  if (typeof value === 'string') {
    const timeOnlyMatch = value.match(/^(\d{1,2}):(\d{2})/);
    if (timeOnlyMatch) return `${timeOnlyMatch[1].padStart(2, '0')}:${timeOnlyMatch[2]}`;

    const isoTimeMatch = value.match(/T(\d{2}):(\d{2})/);
    if (isoTimeMatch) return `${isoTimeMatch[1]}:${isoTimeMatch[2]}`;
  }

  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '--:--';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
};

/**
 * Định dạng ngày chiếu YYYY-MM-DD hoặc ISO thành DD/MM/YYYY mà không bị lệch múi giờ trình duyệt.
 */
export const formatShowtimeDate = (value) => {
  if (!value) return '';
  if (typeof value === 'string') {
    const isoDateMatch = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (isoDateMatch) return `${isoDateMatch[3]}/${isoDateMatch[2]}/${isoDateMatch[1]}`;
  }
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
};

/**
 * Parse a backend booking/history record and return a Date for the showtime start in Vietnam time (+07:00).
 * Handles both summary records (booking.Phim.NgayChieu/GioChieu) and
 * detail records (booking.ChiTietDatVes[0].SuatChieu.*).
 * Returns null if data is missing or unparseable.
 */
export const getShowtimeStartFromBooking = (booking) => {
  if (!booking) return null;

  let ngayChieu = null;
  let gioChieu = null;

  if (booking.Phim) {
    ngayChieu = booking.Phim.NgayChieu;
    gioChieu = booking.Phim.GioChieu;
  } else if (booking.ChiTietDatVes && booking.ChiTietDatVes.length > 0) {
    const suatChieu = booking.ChiTietDatVes[0]?.SuatChieu;
    if (suatChieu) {
      ngayChieu = suatChieu.NgayChieu;
      gioChieu = suatChieu.GioChieu;
    }
  }

  if (!ngayChieu || !gioChieu) return null;

  try {
    let datePart = '';
    if (typeof ngayChieu === 'string') {
      const match = ngayChieu.match(/^(\d{4}-\d{2}-\d{2})/);
      if (match) datePart = match[1];
    }
    if (!datePart) {
      const dDate = new Date(ngayChieu);
      if (Number.isNaN(dDate.getTime())) return null;
      datePart = dDate.toISOString().substring(0, 10);
    }

    let timePart = '';
    if (typeof gioChieu === 'string') {
      const isoMatch = gioChieu.match(/T(\d{2}:\d{2}(?::\d{2})?)/);
      const timeMatch = gioChieu.trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?/);
      if (isoMatch) {
        timePart = isoMatch[1].length === 5 ? `${isoMatch[1]}:00` : isoMatch[1];
      } else if (timeMatch) {
        timePart = `${timeMatch[1].padStart(2, '0')}:${timeMatch[2]}:${timeMatch[3] || '00'}`;
      }
    } else {
      const dTime = new Date(gioChieu);
      if (!Number.isNaN(dTime.getTime())) {
        timePart = dTime.toISOString().substring(11, 19);
      }
    }

    if (!timePart) return null;
    const showtimeStart = new Date(`${datePart}T${timePart}+07:00`);
    return Number.isNaN(showtimeStart.getTime()) ? null : showtimeStart;
  } catch (e) {
    console.error("Lỗi khi parse showtime:", e);
    return null;
  }
};
