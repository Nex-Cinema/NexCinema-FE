import { useEffect, useState } from 'react';
import { cinemaDay } from '../../utils/cinemaCalendar';
import { getMovies } from '../../api/movieApi';

const useMovieSearch = (query) => {
  const keyword = query.trim();
  const [result, setResult] = useState({ keyword: '', results: [] });
  useEffect(() => {
    if (keyword.length < 2) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const response = await getMovies({ keyword, limit: 6, conChieuTuNgay: cinemaDay() });
        const results = Array.isArray(response) ? response : response?.data || [];
        if (!cancelled) setResult({ keyword, results });
      } catch {
        if (!cancelled) setResult({ keyword, results: [], error: 'Chưa tải được kết quả. Bạn thử lại nhé.' });
      }
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [keyword]);

  if (keyword.length < 2) return { results: [], isSearching: false };
  return result.keyword === keyword ? result : { results: [], isSearching: true };
};

export default useMovieSearch;
