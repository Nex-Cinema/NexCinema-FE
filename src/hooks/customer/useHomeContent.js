import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import clientService from '../../services/clientService';
import { shiftDay, upcoming } from '../../utils/cinemaCalendar';
import useCinemaClock from './useCinemaClock';

const useHomeContent = () => {
  const requestId = useRef(0);
  const now = useCinemaClock();
  const today = now.slice(0, 10);
  const [state, setState] = useState({
    nowShowing: [], comingSoon: [], schedule: [], isLoading: true, error: null,
  });
  const load = useCallback(async () => {
    const currentRequest = ++requestId.current;
    setState(current => ({ ...current, isLoading: current.isLoading || Boolean(current.error), error: null, refreshing: true }));
    const [current, soon, schedule] = await Promise.allSettled([
      clientService.getMovies({ denNgayKhoiChieu: today, conChieuTuNgay: today, limit: 30 }),
      clientService.getMovies({ tuNgayKhoiChieu: shiftDay(today, 1), limit: 30 }),
      clientService.getShowtimes(),
    ]);
    if (currentRequest !== requestId.current) return;
    const currentError = current.status === 'rejected';
    const upcomingError = soon.status === 'rejected';
    setState({
      nowShowing: currentError ? [] : current.value.filter(movie =>
        !movie.NgayKetThuc || movie.NgayKetThuc.slice(0, 10) >= today),
      comingSoon: upcomingError ? [] : soon.value,
      schedule: schedule.status === 'fulfilled' ? schedule.value : [],
      currentError, upcomingError, scheduleError: schedule.status === 'rejected',
      isLoading: false, refreshing: false,
      error: currentError && upcomingError ? 'Không thể tải danh sách phim.' : null,
    });
  }, [today]);
  useEffect(() => {
    const timer = window.setTimeout(load, 0);
    return () => { window.clearTimeout(timer); requestId.current += 1; };
  }, [load]);
  const showtimes = useMemo(() => state.schedule.filter(slot => upcoming(slot, now)), [state.schedule, now]);
  return { ...state, showtimes, reload: load };
};

export default useHomeContent;
