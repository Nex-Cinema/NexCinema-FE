import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import clientService from '../../services/clientService';
import { shiftDay, upcoming } from '../../utils/cinemaCalendar';
import { hostedPreview } from '../../utils/hostedPreview';
import useCinemaClock from './useCinemaClock';

const useHomeContent = () => {
  const requestId = useRef(0);
  const retries = useRef(0);
  const now = useCinemaClock();
  const today = now.slice(0, 10);
  const [state, setState] = useState({
    nowShowing: [], comingSoon: [], schedule: [], isLoading: true, error: null,
  });
  const load = useCallback(async (background = false) => {
    const currentRequest = ++requestId.current;
    setState(current => background === true
      ? { ...current, refreshing: true }
      : { ...current, isLoading: current.isLoading || Boolean(current.error), error: null, refreshing: true });
    const [current, soon, schedule] = await Promise.allSettled([
      clientService.getMovies({ denNgayKhoiChieu: today, conChieuTuNgay: today, limit: 30 }),
      clientService.getMovies({ tuNgayKhoiChieu: shiftDay(today, 1), limit: 30 }),
      clientService.getShowtimes(),
    ]);
    if (currentRequest !== requestId.current) return;
    const currentError = current.status === 'rejected';
    const upcomingError = soon.status === 'rejected';
    if (!currentError && !upcomingError && schedule.status === 'fulfilled') retries.current = 0;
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
  // The private cinema bridge may recover while this tab is open. Leave the
  // offline demo usable during retries, and never start a call or hold here.
  const disconnected = Boolean(state.error || state.currentError || state.upcomingError || state.scheduleError);
  useEffect(() => {
    if (!hostedPreview || !disconnected || state.refreshing) return;
    const delays = [3000, 8000, 20000, 45000];
    const retry = () => {
      if (document.hidden || !navigator.onLine) return;
      retries.current += 1;
      load(true);
    };
    const timer = window.setTimeout(retry, delays[Math.min(retries.current, delays.length - 1)]);
    window.addEventListener('online', retry);
    document.addEventListener('visibilitychange', retry);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('online', retry);
      document.removeEventListener('visibilitychange', retry);
    };
  }, [disconnected, state.refreshing, load]);
  const showtimes = useMemo(() => state.schedule.filter(slot => upcoming(slot, now)), [state.schedule, now]);
  return { ...state, showtimes, reload: load };
};

export default useHomeContent;
