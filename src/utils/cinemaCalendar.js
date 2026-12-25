import { formatShowtimeTime } from './showtimeHelper.js';

/** MySQL stores local show dates and times separately, irrespective of visitor timezone. */
export const cinemaNow = (now = new Date()) => new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
}).format(now);

export const formatCinemaDateTime = (instant) => {
  if (!instant || !Number.isFinite(instant.getTime())) return 'Chưa có giờ chiếu';
  const [day, time] = cinemaNow(instant).split(' ');
  return `${time} · ${day.split('-').reverse().join('/')}`;
};

export const cinemaDay = () => cinemaNow().slice(0, 10);

export const upcoming = (show, now = cinemaNow()) => {
  const time = formatShowtimeTime(show.GioChieu);
  const day = show.NgayChieu?.slice(0, 10);
  return day && time !== '--:--' && `${day} ${time}` > now;
};

export const shiftDay = (day, amount) => new Date(Date.parse(day) + amount * 86400000).toISOString().slice(0, 10);

export const dateLabel = (date, today = cinemaDay()) => {
  if (date === today) return 'Hôm nay';
  if (date === shiftDay(today, 1)) return 'Ngày mai';
  return new Date(date).toLocaleDateString('vi-VN', { weekday: 'short', timeZone: 'UTC' });
};

export const dayMonth = (day) => day?.slice(5, 10).split('-').reverse().join('/');
