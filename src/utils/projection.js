// Ticket maps carry sources for this screening. A film object from the catalogue
// can fill in fields omitted by an older server, but never override another film.
export function projectionSource(value) {
  if (typeof value !== 'string') return '';
  const raw = value.trim();
  if (!raw || raw.length > 2048) return '';
  if (/^\/trailers\/[\w-][\w.-]*\.(mp4|webm)$/i.test(raw)) return raw;
  try {
    const url = new URL(raw);
    if (!/^https:\/\//i.test(raw) || /[\\\s#]/.test(raw) || url.username || url.password) return '';
    if (/(^|\.)(youtube\.com|youtube-nocookie\.com|youtu\.be)$/i.test(url.hostname)) return '';
    return /\.(mp4|webm)$/i.test(url.pathname) ? url.href : '';
  } catch {
    return '';
  }
}

export function projectionFor(film, catalogue) {
  const sameFilm = film?.MaPhim && film.MaPhim === (catalogue?.MaPhim || catalogue?._id);
  const fallback = sameFilm ? catalogue : null;
  const trailer = film?.Trailer ?? fallback?.Trailer ?? fallback?.videoUrl;
  const source = film?.Trailer3D === undefined ? fallback?.Trailer3D : film.Trailer3D;
  return { source: projectionSource(source) || projectionSource(trailer), trailer };
}
