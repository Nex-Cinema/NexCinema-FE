import artwork from '../data/filmArtwork.json';

export const demoArtwork = import.meta.env.DEV && import.meta.env.NEX_DEMO_ARTWORK === true;
const previewImages = import.meta.env.VITE_HOSTED_PREVIEW === 'true'
  ? JSON.parse(import.meta.env.VITE_PREVIEW_ARTWORK || '{}') : {};

/** Skip placeholders supplied by the seed catalog. */
export const usableArtwork = url => {
  const value = typeof url === 'string' ? url.trim() : '';
  return /^https?:\/\/(?:www\.)?example\.com\b/i.test(value) ? '' : value;
};

export const getMovieVisuals = (movie, allowDemo = demoArtwork) => {
  const title = (movie?.TenPhim || movie?.title || '').toLowerCase().trim();
  const entry = allowDemo && Object.hasOwn(artwork, title) ? artwork[title] : null;
  const local = entry ? `/films/${entry[0]}` : '';
  const catalogPoster = usableArtwork(movie?.HinhAnh) || usableArtwork(movie?.poster_path);
  const preview = !catalogPoster && Object.hasOwn(previewImages, title) ? previewImages[title] : null;
  const poster = catalogPoster || preview?.poster || (local ? `${local}.jpg` : '');
  return {
    poster,
    thumbnail: poster,
    backdrop: usableArtwork(movie?.backdrop_path) || catalogPoster || preview?.backdrop || (entry?.[1] ? `${local}-scene.jpg` : poster),
    trailer: movie?.Trailer || movie?.videoUrl || '',
  };
};
