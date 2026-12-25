import { useEffect, useState } from 'react';
import { cinemaNow } from '../../utils/cinemaCalendar';

/** Only advance listings while browsing. Once inside checkout a slot must never move. */
export default function useCinemaClock(active = true, interval = 60000) {
  const [now, setNow] = useState(cinemaNow);
  useEffect(() => {
    if (!active) return;
    let timer;
    const tick = () => {
      clearTimeout(timer);
      if (document.visibilityState === 'hidden') return;
      setNow(cinemaNow());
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
