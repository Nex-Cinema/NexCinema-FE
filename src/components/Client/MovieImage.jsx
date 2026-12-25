import { useState } from 'react';
import { Film } from 'lucide-react';
import { getMovieVisuals, usableArtwork } from '../../utils/visualHelper';

const MovieImage = ({ movie, src, variant = 'poster', alt, className = '', priority = false, onLoad }) => {
  const [failed, setFailed] = useState([]);
  const visuals = getMovieVisuals(movie);
  const url = [src, visuals[variant], movie?.HinhAnh, visuals.poster]
    .map(usableArtwork).find((value) => value && !failed.includes(value));
  if (!url) {
    return (
      <span className={`client-movie-image-fallback ${className}`} role={alt ? 'img' : undefined} aria-label={alt || undefined}>
        <Film size={24} strokeWidth={1.7} aria-hidden="true" />
      </span>
    );
  }
  return (
    <img src={url} alt={alt || ''} className={className} decoding="async" onLoad={onLoad}
      loading={priority ? 'eager' : 'lazy'} fetchPriority={priority ? 'high' : 'auto'}
      onError={() => setFailed((previous) => [...previous, url])} />
  );
};

export default MovieImage;
