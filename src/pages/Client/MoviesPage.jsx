import { useEffect, useState } from 'react';
import { AudioLines, ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { useOutletContext } from 'react-router-dom';
import { getMovies } from '../../api/movieApi';
import MovieCard from '../../components/Client/MovieCard';
import { cinemaDay, shiftDay } from '../../utils/cinemaCalendar';

const genres = ['Hành động', 'Phiêu lưu', 'Kinh dị', 'Kỳ ảo', 'Gia đình', 'Hài', 'Viễn tưởng', 'Hoạt hình', 'Tâm lý', 'Giật gân'];
const defaultFilters = { genre: '', keyword: '', sort: '', page: 1 };

const MoviesPage = ({ initialType }) => {
  const { openAssistant } = useOutletContext();
  const now = initialType === 'now';
  const [filters, setFilters] = useState(defaultFilters);
  const { keyword, genre, sort, page } = filters;
  const [result, setResult] = useState({ loading: true });
  const { movies, pages, loading, error } = result;
  const update = change => setFilters(current => ({ ...current, page: 1, ...change }));
  const paginate = page => {
    update({ page });
    window.scrollTo(0, 0);
  };

  useEffect(() => {
    let ignore = false;
    const timer = window.setTimeout(async () => {
      setResult({ loading: true });
      const today = cinemaDay();
      try {
        const response = await getMovies({
          keyword: keyword.trim() || undefined, theLoai: genre || undefined, page, limit: 12,
          ...(sort && { sortBy: sort, sortOrder: 'asc' }),
          ...(now ? { denNgayKhoiChieu: today, conChieuTuNgay: today } : { tuNgayKhoiChieu: shiftDay(today, 1) }),
        });
        if (!ignore) setResult({ movies: response.data, pages: response.pagination.totalPages });
      } catch {
        if (!ignore) setResult({ error: true });
      }
    }, keyword ? 220 : 0);
    return () => { ignore = true; window.clearTimeout(timer); };
  }, [filters, genre, keyword, now, page, sort]);

  const ask = () => openAssistant(keyword.trim() ? { message: keyword.trim() } : {
    preferences: { people: 2, ...(genre && { genre }), ...(sort === 'ThoiLuong' && { sort: 'short' }) },
  });

  return (
    <div className="cinema-width explore-films">
      <div className="explore-heading">
        <h1>{now ? 'Phim đang chiếu' : 'Phim sắp chiếu'}</h1>
        {now && <button className="client-secondary-button" onClick={ask}>
          <AudioLines size={18} /> Hỏi Nex AI
        </button>}
      </div>
      <div className="browse-filters">
        <label>
          <Search size={18} />
          <input type="search" value={keyword} maxLength={140} onChange={e => update({ keyword: e.target.value })}
            aria-label="Tìm phim theo tên, đạo diễn, diễn viên" placeholder="Tên phim, đạo diễn, diễn viên…" />
        </label>
        <select value={genre} aria-label="Thể loại" onChange={e => update({ genre: e.target.value })}>
          <option value="">Tất cả thể loại</option>
          {genres.map(item => <option key={item}>{item}</option>)}
        </select>
        <select value={sort} aria-label="Sắp xếp" onChange={e => update({ sort: e.target.value })}>
          <option value="">Mặc định</option><option value="TenPhim">Tên A–Z</option>
          <option value="ThoiLuong">Ngắn nhất</option><option value="NgayKhoiChieu">Khởi chiếu</option>
        </select>
      </div>
      {loading || error || !movies?.length ? <div className="client-page-state" role="status">
        {loading ? <><span className="client-loader" /> Đang tải phim…</> : error ? <>
          Không thể tải danh sách phim.
          <button className="client-secondary-button" onClick={() => update({ page })}>Thử lại</button>
        </> : <>
          Không tìm thấy phim phù hợp.
          {(keyword || genre) && <button type="button" className="client-secondary-button" onClick={() => setFilters(defaultFilters)}>Xóa bộ lọc</button>}
          {now && keyword && <button type="button" className="client-primary-button" onClick={ask}>Tìm theo nội dung với Nex</button>}
        </>}
      </div> : (
        <div className="browse-covers">
          {movies.map(movie => <MovieCard key={movie.MaPhim} heading="h2" movie={movie} actionLabel={now ? 'Đặt vé' : 'Chi tiết'} />)}
        </div>
      )}
      {pages > 1 && <nav className="browse-paging" aria-label="Trang phim">
        <button type="button" className="icon-control" aria-label="Trang trước" disabled={page === 1} onClick={() => paginate(page - 1)}><ChevronLeft /></button>
        <span>{page} / {pages}</span>
        <button type="button" className="icon-control" aria-label="Trang sau" disabled={page === pages} onClick={() => paginate(page + 1)}><ChevronRight /></button>
      </nav>}
    </div>
  );
};

export default MoviesPage;
