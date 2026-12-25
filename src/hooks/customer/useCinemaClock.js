import { useEffect, useMemo, useState } from 'react';
import { cinemaNow } from '../../utils/cinemaCalendar';

// Keep the actual instant for deadlines. An HH:mm string would suppress all
// same-minute updates, including the payment cutoff and QR countdown.
export function useWallClock(active = true, interval = 60000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (!active) return;
    let timer;
    const tick = () => {
      clearTimeout(timer);
      if (document.visibilityState === 'hidden') return;
      setNow(new Date());
      timer = window.setTimeout(tick, interval - (Date.now() % interval) + 10);
    };
    timer = window.setTimeout(tick, 0);
    window.addEventListener('focus', tick);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', tick);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [active, interval]);
  return now;
}

/** Advance listings only while browsing, so the chosen slot stays fixed in checkout. */
export default function useCinemaClock(active = true) {
  const now = useWallClock(active);
  return useMemo(() => cinemaNow(now), [now]);
}
