import { useEffect, useRef } from 'react';
import { getSeatMap } from '../../api/bookingApi';
import { hostedPreview } from '../../utils/hostedPreview';
import { useShowtimeSeatRealtime } from '../useShowtimeSeatRealtime';

/** Subscribe to the cinema's room. Refresh the complete quote after a change
 * so price and layout are checked along with availability. HTTP-only clients
 * can wait for the same commits using a single cancellable long poll. */
const useLiveSeats = (snapshot, enabled, onRefresh, onOffline) => {
  const latest = useRef(null);
  const wake = useRef(null);
  const id = enabled && snapshot?.SuatChieu?.MaSuatChieu;
  const version = snapshot?.PhienBan;
  const { connectionState } = useShowtimeSeatRealtime(hostedPreview ? null : id, {
    onSeatsUpdated: () => wake.current?.(),
    onReconnect: () => wake.current?.(),
  });
  const connected = useRef(false);
  useEffect(() => {
    // Keep the first versioned read alive across the socket handshake so it
    // covers updates between the initial snapshot and joining the room.
    connected.current = connectionState === 'connected';
    if (!connected.current) wake.current?.();
  }, [connectionState]);
  useEffect(() => { latest.current = { onRefresh, onOffline }; }, [onRefresh, onOffline]);

  useEffect(() => {
    if (!id) return;
    let after = version;
    let controller;
    let timer;
    let failures = 0;
    const refresh = async () => {
      if (document.hidden) return;
      controller = new AbortController();
      const { signal } = controller;
      const started = Date.now();
      try {
        const next = await getSeatMap(id, signal, connected.current ? undefined : after);
        if (signal.aborted || next?.SuatChieu?.MaSuatChieu !== id) return;
        latest.current.onOffline(false);
        failures = 0;
        after = next.PhienBan;
        latest.current.onRefresh(next);
        // Expiry alone need not emit a socket event. Also cover older servers
        // without a version cursor without starting a tight polling loop.
        const interval = connected.current || !Number.isInteger(after) ? 18000 : 400;
        timer = window.setTimeout(refresh, Math.max(0, interval - (Date.now() - started)));
      } catch {
        if (signal.aborted) return;
        latest.current.onOffline(true);
        after = undefined;
        timer = window.setTimeout(refresh, Math.min(30000, 2000 * 2 ** failures++));
      }
    };
    const stop = () => {
      window.clearTimeout(timer);
      controller?.abort();
    };
    const sync = () => {
      stop();
      after = undefined;
      if (!document.hidden) refresh();
    };
    wake.current = sync;
    refresh();
    document.addEventListener('visibilitychange', sync);
    return () => {
      wake.current = null;
      stop();
      document.removeEventListener('visibilitychange', sync);
    };
  }, [id, version]);
};

export default useLiveSeats;
