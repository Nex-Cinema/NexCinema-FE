import { Clock3, ArrowUpRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import MovieImage from './MovieImage';
import SaveMovie from './SaveMovie';

const MovieCard = ({ movie, actionLabel = 'Đặt vé', heading: Heading = 'h3' }) => (
  <article className="catalog-film">
    <Link to={`/movie/${movie.MaPhim}`} className="catalog-cover"
      aria-label={`${[movie.GioiHanTuoi, actionLabel].filter(Boolean).join(' ')} · ${movie.TenPhim}`}>
      <MovieImage movie={movie} src={movie.HinhAnh} alt="" />
      {movie.GioiHanTuoi && <b>{movie.GioiHanTuoi}</b>}
      <span>{actionLabel} <ArrowUpRight size={16} /></span>
    </Link>
    <SaveMovie movie={movie} />
    <Heading className="catalog-title"><Link to={`/movie/${movie.MaPhim}`}>{movie.TenPhim}</Link></Heading>
    <div>{movie.ThoiLuong > 0 && <span><Clock3 size={13} />{movie.ThoiLuong} phút</span>}<span>{movie.TheLoai?.split(',')[0]}</span></div>
  </article>
);

export default MovieCard;
