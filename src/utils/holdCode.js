// This URL can only read already public inventory. It cannot reserve, release,
// pay or admit. The fragment stays on the device, including on a private Site.
export const holdLink = (origin, { offer, until }) => {
  const starts = offer.seats.map(s => s.label.split(/[–-]/)[0]).join('.');
  return origin + '/giu-ghe#' + offer.showtimeId + '.' + until + '.' + starts;
};

export const parseHold = fragment => {
  if (typeof fragment !== 'string' || fragment.length > 120) return;
  const [show, deadline, ...starts] = fragment.replace(/^#/, '').split('.');
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(show)
    || !/^\d{13}$/.test(deadline) || !starts.length || starts.length > 8
    || new Set(starts).size !== starts.length || starts.some(s => !/^[A-Z]{1,2}[1-9]\d?$/.test(s))) return;
  return { show, until: Number(deadline), starts };
};

export const readHold = (claim, map, now = Date.now()) => {
  if (!claim || claim.until <= now || claim.show !== map?.SuatChieu?.MaSuatChieu || !map?.Ghe?.length) return;
  const seats = claim.starts.map(name => map.Ghe.find(s => s.TenGhe.split(/[–-]/)[0] === name));
  if (!seats.every(s => s?.TrangThai === 'DANG_GIU' && Math.abs(Date.parse(s.ThoiGianGiuGhe) - claim.until) < 1000
    && Number.isSafeInteger(s.GiaVeTinhToan))) return;
  return {
    title: map.Phim.TenPhim, room: map.PhongChieu.TenPhong, date: map.SuatChieu.NgayChieu.slice(0, 10),
    labels: seats.map(s => s.TenGhe).join(', '), total: seats.reduce((n, s) => n + s.GiaVeTinhToan, 0),
  };
};

export const countdown = seconds => [Math.floor(seconds / 60), seconds % 60]
  .map(n => String(n).padStart(2, '0')).join(':');
