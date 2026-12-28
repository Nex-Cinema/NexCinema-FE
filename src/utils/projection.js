export const sampleProjection = '/trailers/nex-orbit.mp4';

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

// The seat map is authoritative. Keep the demo distinct from an official trailer
// even when the seed explicitly provides the public URL for the sample.
export function projectionFor(film, catalogue) {
  const sameFilm = film?.MaPhim && film.MaPhim === (catalogue?.MaPhim || catalogue?._id);
  const fallback = sameFilm ? catalogue : null;
  const trailer = film?.Trailer ?? fallback?.Trailer ?? fallback?.videoUrl;
  const source = film?.Trailer3D === undefined ? fallback?.Trailer3D : film.Trailer3D;
  const url = projectionSource(source) || projectionSource(trailer);
  return { source: url === sampleProjection ? '' : url, trailer };
}
