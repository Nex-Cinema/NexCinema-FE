/** A selection stays valid only if the same people can sit in the same seats
 * for the amount they saw. Never silently substitute or split a party. */
export const refreshSeats = (current, next, selected) => {
  const changedLayout = current.Phim.MaPhim !== next.Phim.MaPhim
    || current.SuatChieu.GioChieu !== next.SuatChieu.GioChieu
    || current.SuatChieu.NgayChieu !== next.SuatChieu.NgayChieu
    || current.PhongChieu.MaPhongChieu !== next.PhongChieu.MaPhongChieu
    || JSON.stringify(current.SoDoGhe) !== JSON.stringify(next.SoDoGhe)
    || current.Ghe.length !== next.Ghe.length
    || current.Ghe.some((seat, i) => {
      const other = next.Ghe[i];
      return seat.MaGheSuatChieu !== other.MaGheSuatChieu || seat.TenGhe !== other.TenGhe
        || seat.DoRongCot !== other.DoRongCot || seat.SucChua !== other.SucChua || seat.TenLoaiGhe !== other.TenLoaiGhe;
    });
  if (changedLayout) return { layout: true, selection: [] };

  const changed = current.Phim.Trailer !== next.Phim.Trailer || current.Phim.Trailer3D !== next.Phim.Trailer3D
    || current.Ghe.some((seat, i) => seat.TrangThai !== next.Ghe[i].TrangThai
    || seat.GiaVeTinhToan !== next.Ghe[i].GiaVeTinhToan);
  if (!changed) return null;
  const fresh = new Map(next.Ghe.map(seat => [seat.MaGheSuatChieu, seat]));
  const valid = selected.every(seat => {
    const item = fresh.get(seat.MaGheSuatChieu);
    return item?.TrangThai === 'TRONG' && item.GiaVeTinhToan === seat.GiaVeTinhToan;
  });
  return { layout: false, selection: valid ? selected.map(seat => fresh.get(seat.MaGheSuatChieu)) : [] };
};
