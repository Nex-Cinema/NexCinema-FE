import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import MovieCard from './MovieCard';

const MovieSection = ({ nowShowing, comingSoon, currentError, upcomingError, refreshing, reload }) => {
  const [soon, setSoon] = useState(!nowShowing.length && !currentError);
  const failed = soon ? upcomingError : currentError;
  const movies = soon ? comingSoon : nowShowing;
  return (
    <section className="cinema-width cinema-lineup" aria-label="Khám phá phim">
      <div className="lineup-heading">
        <h2>
          <button type="button" aria-pressed={!soon} onClick={() => setSoon(false)}>Đang chiếu</button>
          <button type="button" aria-pressed={soon} onClick={() => setSoon(true)}>Sắp chiếu</button>
        </h2>
        <Link to={soon ? '/movies/coming-soon' : '/movies/now-showing'}>Xem tất cả <ArrowRight size={16} /></Link>
      </div>
      {failed ? <div className="client-empty-state" role="status">
        Chưa tải được danh sách phim {soon ? 'sắp chiếu' : 'đang chiếu'}.{' '}
        <button type="button" disabled={refreshing} onClick={reload}>{refreshing ? 'Đang tải…' : 'Thử lại'}</button>
      </div> : movies.length > 0 ? (
        <div className="lineup-films" key={soon ? 'soon' : 'now'}>{movies.slice(0, 6).map(movie =>
          <MovieCard key={movie.MaPhim} movie={movie} actionLabel={soon ? 'Chi tiết' : 'Đặt vé'} />)}</div>
      ) : <div className="client-empty-state">Chưa có phim trong danh sách này.</div>}
    </section>
  );
};

export default MovieSection;
