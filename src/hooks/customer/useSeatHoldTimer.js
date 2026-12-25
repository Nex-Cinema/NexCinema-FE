import { useState, useEffect, useRef, useCallback } from 'react';
import { cancelHeldSeats } from '../../api/bookingApi';
import { DEFAULT_HOLD_SECONDS, normalizeTimestampMs } from '../../utils/paymentFlowHelper';

const cancel = async (hold) => {
  if (!hold) return;
  try {
    await cancelHeldSeats(hold.showtimeId, hold.ids, hold.options);
  } catch {
    // The reservation expires on the server even if this tab goes offline.
  }
};

const remaining = hold => Math.max(0, Math.ceil((hold.until - Date.now()) / 1000));

/** Use the hold's actual expiry. A sleeping tab cannot extend the reservation. */
const useSeatHoldTimer = (onExpire) => {
  const [hold, setHold] = useState(null);
  const [timeLeft, setTimeLeft] = useState(0);
  const active = useRef(null);
  const paused = useRef(false);
  const setHoldAutoExpirePaused = useCallback(value => { paused.current = value; }, []);
  const onExpireRef = useRef(onExpire);
  useEffect(() => { onExpireRef.current = onExpire; }, [onExpire]);

  useEffect(() => () => {
    cancel(active.current);
    active.current = null;
  }, []);

  const clearHold = useCallback(() => {
    const current = active.current;
    paused.current = false;
    active.current = null;
    setHold(null);
    setTimeLeft(0);
    return current;
  }, []);

  const releaseHold = useCallback(() => cancel(clearHold()), [clearHold]);

  useEffect(() => {
    if (!hold) return;
    const update = () => {
      if (active.current !== hold) return;
      const left = remaining(hold);
      setTimeLeft(left);
      if (left > 0 || paused.current) return;
      void releaseHold();
      onExpireRef.current?.();
    };
    const timer = setInterval(update, 1000);
    document.addEventListener('visibilitychange', update);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, [hold, releaseHold]);

  const activateHold = useCallback((ids, showtimeId, expiresAt, options) => {
    paused.current = false;
    const until = normalizeTimestampMs(expiresAt) ?? (Date.now() + DEFAULT_HOLD_SECONDS * 1000);
    const next = { ids, showtimeId, options, until };
    active.current = next;
    setHold(next);
    setTimeLeft(remaining(next));
  }, []);

  // A pending checkout may receive a different expiry from the server.
  // A late response must never resurrect an expired or released hold.
  const syncDeadline = useCallback((expiresAt) => {
    const until = normalizeTimestampMs(expiresAt);
    if (!active.current || !Number.isFinite(until) || active.current.until === until) return;
    const next = { ...active.current, until };
    active.current = next;
    setHold(next);
    setTimeLeft(remaining(next));
  }, []);

  return {
    syncDeadline, setHoldAutoExpirePaused,
    heldSeatIds: hold?.ids || [], activeShowtimeId: hold?.showtimeId || '',
    timeLeft, until: hold?.until, activateHold, clearHold, markPaymentSuccess: clearHold, releaseHold,
  };
};

export default useSeatHoldTimer;
