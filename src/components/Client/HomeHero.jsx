import { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Play, Ticket } from 'lucide-react';
import { Link } from 'react-router-dom';
import { getMovieVisuals } from '../../utils/visualHelper';
import { getYoutubeEmbedUrl } from '../../utils/video';
import MovieImage from './MovieImage';
import { richTextToPlainText } from '../../utils/richText';

const HomeHero = ({ movies, onPlayTrailer, upcomingOnly }) => {
  const [{ index, behind, direction }, setSlide] = useState({ index: 0 });
  const loaded = useRef(null);
  const touch = useRef(null);
  const movie = movies[index] || movies[0];
  const move = (offset) => {
    if (movies.length < 2) return;
    // Keep the last loaded frame beneath the incoming image, including when
    // the viewer skips several films before the next backdrop has downloaded.
    const previous = loaded.current;
    setSlide(current => ({
      index: (current.index + offset + movies.length) % movies.length,
      behind: previous,
      direction: offset > 0 ? 'next' : 'previous',
    }));
  };
  if (!movie) return <section className="marquee is-empty"><h1>Chưa có phim trong lịch chiếu</h1></section>;
  const visuals = getMovieVisuals(movie);
  const embedUrl = getYoutubeEmbedUrl(visuals.trailer);
  const synopsis = richTextToPlainText(movie.NoiDung);
  return (
    <section className="marquee" data-direction={direction} aria-label="Phim nổi bật" aria-roledescription="Bộ sưu tập phim"
      onTouchStart={event => { touch.current = event.touches[0]; }}
      onTouchEnd={event => {
        if (!touch.current) return;
        const dx = event.changedTouches[0].clientX - touch.current.clientX;
        const dy = event.changedTouches[0].clientY - touch.current.clientY;
        if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.6) move(dx < 0 ? 1 : -1);
        touch.current = null;
      }}>
      {behind && behind.MaPhim !== movie.MaPhim &&
        <MovieImage key={behind.MaPhim} movie={behind} priority variant="backdrop" alt="" className="marquee-previous" />}
      <MovieImage key={movie.MaPhim} movie={movie} src={visuals.backdrop} priority variant="backdrop" alt="" className="marquee-art"
        onLoad={event => {
          loaded.current = movie;
          event.currentTarget.dataset.ready = 'true';
        }} />
      <div className="cinema-width marquee-inner">
        <div className="marquee-content" aria-live="polite" aria-atomic="true">
          <div className="marquee-kicker"><i />{upcomingOnly ? 'Sắp khởi chiếu' : 'Phim nổi bật'}</div>
          <h1 key={movie.MaPhim}><Link to={`/movie/${movie.MaPhim}`}>{movie.TenPhim}</Link></h1>
          <div className="marquee-meta" key={`meta-${movie.MaPhim}`}>
            {movie.GioiHanTuoi && <b>{movie.GioiHanTuoi}</b>}
            {movie.ThoiLuong > 0 && <span>{movie.ThoiLuong} phút</span>}
            {movie.TheLoai && <span>{movie.TheLoai}</span>}
          </div>
          {synopsis && <p key={`text-${movie.MaPhim}`}>{synopsis}</p>}
        </div>
        <div className="marquee-bottom">
          <div className="marquee-actions">
            <Link to={`/movie/${movie.MaPhim}`} className="client-primary-button"><Ticket size={19} />{upcomingOnly ? 'Chi tiết phim' : 'Đặt vé ngay'}</Link>
            {embedUrl && <button type="button" onClick={() => onPlayTrailer(embedUrl)}><Play size={16} fill="currentColor" />Xem trailer</button>}
          </div>
          {movies.length > 1 && <div className="marquee-paging">
            <span className="slide-count"><b>{String(index + 1).padStart(2, '0')}</b><span className="slide-progress"><i style={{transform: `scaleX(${(index + 1) / movies.length})`}} /></span>{String(movies.length).padStart(2, '0')}</span>
            <button type="button" className="icon-control" onClick={() => move(-1)} aria-label="Phim trước"><ChevronLeft size={20} /></button>
            <button type="button" className="icon-control" onClick={() => move(1)} aria-label="Phim tiếp theo"><ChevronRight size={20} /></button>
          </div>}
        </div>
      </div>
    </section>
  );
};

export default HomeHero;
