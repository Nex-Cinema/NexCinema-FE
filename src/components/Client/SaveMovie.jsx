import { Heart } from 'lucide-react';
import useSavedMovies from '../../hooks/customer/useSavedMovies';

const SaveMovie = ({ movie, className = '' }) => {
  const { movies, toggle } = useSavedMovies();
  const active = movies.some((item) => item.MaPhim === movie.MaPhim);
  const label = `${active ? 'Bỏ lưu' : 'Lưu'} phim ${movie.TenPhim}`;
  return (
    <button type="button" className={`save-film ${className}`} aria-pressed={active} aria-label={label}
      title={label} onClick={() => toggle(movie)}>
      <Heart size={18} fill={active ? 'currentColor' : 'none'} />
    </button>
  );
};

export default SaveMovie;
