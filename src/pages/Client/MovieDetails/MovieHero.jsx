import { Play, AudioLines, Star, CalendarDays } from 'lucide-react';
import SaveMovie from '../../../components/Client/SaveMovie';
import MovieImage from '../../../components/Client/MovieImage';
import { sanitizeRichText } from '../../../utils/richText';
import { getYoutubeEmbedUrl } from '../../../utils/video';

const MovieHero = ({ movie, rawMovie, ratingSummary, hasShowtimes, onShowTrailer, onStartBooking, onAsk }) => (
  <section className="detail-hero" aria-labelledby="detail-title">
    <MovieImage movie={rawMovie} variant="backdrop" alt="" priority className="detail-backdrop" />
    <MovieImage movie={rawMovie} alt="" priority className="detail-poster" />
    <div className="detail-heading">
      <div className="detail-meta">
        {movie.GioiHanTuoi && <b>{movie.GioiHanTuoi}</b>}
        {movie.runtime > 0 && <span>{movie.runtime} phút</span>}
        {ratingSummary.SoLuongDanhGia > 0 && <span><Star size={15} fill="currentColor" />{ratingSummary.DiemTrungBinh}/5</span>}
      </div>
      <h1 id="detail-title">{movie.title}</h1>
      <p>{movie.TheLoai}</p>
    </div>
    <div className="detail-copy">
      <div className="client-rich-text" dangerouslySetInnerHTML={{ __html: sanitizeRichText(movie.NoiDung) }} />
      <dl>
        {movie.DaoDien && <div><dt>Đạo diễn</dt><dd>{movie.DaoDien}</dd></div>}
        {movie.DienVien && <div><dt>Diễn viên</dt><dd>{movie.DienVien}</dd></div>}
        {movie.release_date && <div><dt>Khởi chiếu</dt><dd>{movie.release_date}</dd></div>}
      </dl>
    </div>
    <div className="detail-actions">
      {hasShowtimes && <button type="button" className="client-primary-button" onClick={onStartBooking}>
        <CalendarDays size={17} /> Chọn suất
      </button>}
      {getYoutubeEmbedUrl(movie.videoUrl) && <button type="button" onClick={onShowTrailer}>
        <Play size={15} fill="currentColor" /> Trailer
      </button>}
      <button type="button" onClick={onAsk}><AudioLines size={17} />{hasShowtimes ? 'Hỏi Nex AI' : 'Tìm phim tương tự'}</button>
      <SaveMovie movie={rawMovie} />
    </div>
  </section>
);

export default MovieHero;
