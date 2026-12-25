import { useState } from 'react';
import { AudioLines, Heart, Search, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import useMovieSearch from '../../hooks/customer/useMovieSearch';
import useSavedMovies from '../../hooks/customer/useSavedMovies';
import MovieImage from './MovieImage';
import SaveMovie from './SaveMovie';
import BaseModal from '../common/BaseModal';

const FilmFinder = ({ saved, onClose, onAsk }) => {
  const [query, setQuery] = useState('');
  const { movies } = useSavedMovies();
  const { results, isSearching, error } = useMovieSearch(query);
  const list = saved ? movies : results;
  const shortlist = movies.map(movie => movie.MaPhim).filter(id => /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id));
  const findSeats = () => {
    onClose();
    onAsk({ preferences: { shortlist, people: 2 } });
  };
  const label = saved ? 'Phim đã lưu' : 'Tìm phim';
  return (
    <BaseModal native isOpen panelClassName="film-finder" ariaLabel={label} onClose={onClose}>
      <div>
        <div className="finder-heading">
          {saved ? <><Heart size={20} /><h2>{label}</h2></> : <>
            <Search size={20} />
            <input type="search" autoComplete="off" value={query} aria-label={label}
              placeholder="Tên phim, diễn viên, đạo diễn…" maxLength={120} onChange={event => setQuery(event.target.value)} />
          </>}
          <button type="button" className="icon-control" onClick={onClose} aria-label="Đóng"><X size={20} /></button>
        </div>
        <section className="finder-results" aria-live="polite">
          {!saved && query.trim().length < 2 ? <p>Nhập ít nhất hai ký tự để tìm phim.</p>
            : isSearching ? <p>Đang tìm phim…</p> : error ? <p>{error}</p>
              : list.length ? list.map(movie => (
                <div key={movie.MaPhim}>
                  <Link to={`/movie/${movie.MaPhim}`} onClick={onClose}>
                    <MovieImage movie={movie} src={movie.HinhAnh} alt="" />
                    <span><strong>{movie.TenPhim}</strong><small>{movie.TheLoai}</small></span>
                  </Link>
                  <SaveMovie movie={movie} />
                </div>
              )) : <p>{saved ? 'Chạm vào trái tim trên áp phích để lưu phim bạn thích trên thiết bị này.' : 'Không tìm thấy phim phù hợp.'}</p>}
        </section>
        {!saved && !isSearching && query.trim().length >= 2 && !list.length && (
          <div className="finder-action">
            <button type="button" className="client-primary-button" onClick={() => { onClose(); onAsk({ message: query.trim() }); }}>
              <AudioLines size={18} />Tìm theo nội dung với Nex
            </button>
          </div>
        )}
        {saved && shortlist.length > 0 && (
          <div className="finder-action">
            <button type="button" className="client-primary-button" onClick={findSeats}>
              <AudioLines size={18} />Tìm suất cho phim đã lưu
            </button>
            <p>Nex sẽ tìm trong {shortlist.length} phim bạn đã lưu trên máy này.</p>
          </div>
        )}
      </div>
    </BaseModal>
  );
};

export default FilmFinder;
