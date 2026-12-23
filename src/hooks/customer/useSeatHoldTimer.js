import { useState, useEffect, useRef, useCallback } from 'react';
import { cancelHeldSeats } from '../../api/bookingApi';
import {
  DEFAULT_HOLD_SECONDS,
  getRemainingSeconds,
  normalizeTimestampMs,
} from '../../utils/paymentFlowHelper';

/**
 * useSeatHoldTimer
 *
 * Quản lý đồng hồ đếm ngược giữ ghế theo mốc thời gian thực (expiresAt) từ máy chủ.
 * Tự động hủy ghế giữ khi hết hạn hoặc khi rời màn hình trước lúc thanh toán.
 *
 * @param {Function} onExpire – callback khi hết thời gian giữ ghế
 */
const useSeatHoldTimer = (onExpire) => {
  const [heldSeatIds, setHeldSeatIds] = useState([]);
  const [timeLeft, setTimeLeft] = useState(DEFAULT_HOLD_SECONDS);
  const [activeShowtimeId, setActiveShowtimeId] = useState('');

  const hasActiveHoldRef = useRef(false);
  const heldSeatIdsRef = useRef([]);
  const maSuatChieuRef = useRef('');
  const expiresAtMsRef = useRef(null);
  const isPaymentSuccessRef = useRef(false);
  const pauseAutoExpireRef = useRef(false);
  const onExpireRef = useRef(onExpire);

  useEffect(() => { onExpireRef.current = onExpire; }, [onExpire]);
  useEffect(() => { heldSeatIdsRef.current = heldSeatIds; }, [heldSeatIds]);

  // ── Unmount cleanup ───────────────────────────────────────────────────────
  useEffect(() => {
    return () => {
      if (
        hasActiveHoldRef.current &&
        !isPaymentSuccessRef.current &&
        heldSeatIdsRef.current.length > 0 &&
        maSuatChieuRef.current
      ) {
        cancelHeldSeats(maSuatChieuRef.current, heldSeatIdsRef.current).catch((err) =>
          console.error('Unmount cleanup: Failed to release held seats:', err)
        );
      }
    };
  }, []);

  /** Hủy giữ ghế chủ động (nút quay lại, hết hạn). */
  const releaseHold = useCallback(async () => {
    const seatIds = heldSeatIdsRef.current;
    const maSuatChieu = maSuatChieuRef.current;
    hasActiveHoldRef.current = false;
    pauseAutoExpireRef.current = false;
    expiresAtMsRef.current = null;
    heldSeatIdsRef.current = [];
    maSuatChieuRef.current = '';
    setHeldSeatIds([]);
    setActiveShowtimeId('');
    setTimeLeft(DEFAULT_HOLD_SECONDS);
    if (seatIds.length > 0 && maSuatChieu) {
      try {
        await cancelHeldSeats(maSuatChieu, seatIds);
      } catch (err) {
        console.error('Failed to release held seats:', err);
      }
    }
  }, []);

  // ── Countdown dựa trên timestamp thực (không bị trôi khi đổi tab) ────────
  useEffect(() => {
    if (heldSeatIds.length === 0) return undefined;

    const timerId = window.setInterval(() => {
      if (!hasActiveHoldRef.current) {
        window.clearInterval(timerId);
        return;
      }

      if (expiresAtMsRef.current) {
        const next = getRemainingSeconds(expiresAtMsRef.current);
        if (next <= 0) {
          setTimeLeft(0);
          if (pauseAutoExpireRef.current) return;
          window.clearInterval(timerId);
          releaseHold().finally(() => onExpireRef.current?.());
          return;
        }
        setTimeLeft(next);
        return;
      }

      setTimeLeft((prev) => {
        if (prev <= 1) {
          if (pauseAutoExpireRef.current) return 0;
          window.clearInterval(timerId);
          releaseHold().finally(() => onExpireRef.current?.());
          return DEFAULT_HOLD_SECONDS;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(timerId);
  }, [heldSeatIds, releaseHold]);

  // ── Actions ───────────────────────────────────────────────────────────────

  /** Kích hoạt đồng hồ sau khi POST /dat-ve/giu-ghe thành công. */
  const activateHold = useCallback((seatIds, maSuatChieu, expiresAt) => {
    const targetMs = normalizeTimestampMs(expiresAt) ?? (Date.now() + DEFAULT_HOLD_SECONDS * 1000);
    heldSeatIdsRef.current = seatIds;
    maSuatChieuRef.current = maSuatChieu;
    expiresAtMsRef.current = targetMs;
    hasActiveHoldRef.current = true;
    isPaymentSuccessRef.current = false;
    setActiveShowtimeId(maSuatChieu);
    setHeldSeatIds(seatIds);
    setTimeLeft(getRemainingSeconds(targetMs));
  }, []);

  /** Đồng bộ lại mốc hết hạn theo HetHanLuc trả về từ POST /dat-ve/thanh-toan. */
  const syncExpiry = useCallback((expiresAt) => {
    if (!hasActiveHoldRef.current) return;
    const targetMs = normalizeTimestampMs(expiresAt);
    if (targetMs === null) return;
    expiresAtMsRef.current = targetMs;
    setTimeLeft(getRemainingSeconds(targetMs));
  }, []);

  /** Ngừng theo dõi giữ ghế mà không gọi hủy ghế (redirect VNPay, sau PayOS success hoặc Late Payment). */
  const clearHoldWithoutCancel = useCallback(() => {
    isPaymentSuccessRef.current = true;
    hasActiveHoldRef.current = false;
    pauseAutoExpireRef.current = false;
    expiresAtMsRef.current = null;
    heldSeatIdsRef.current = [];
    maSuatChieuRef.current = '';
    setHeldSeatIds([]);
    setActiveShowtimeId('');
  }, []);

  /** Tạm hoãn tự động hủy ghế & rời trang khi modal PayOS đang mở để kịp phát hiện late_payment. */
  const setHoldAutoExpirePaused = useCallback((paused) => {
    pauseAutoExpireRef.current = Boolean(paused);
  }, []);

  /** Giữ nguyên tên hàm tương thích ngược khi thanh toán thành công. */
  const markPaymentSuccess = clearHoldWithoutCancel;

  return {
    heldSeatIds,
    timeLeft,
    activeShowtimeId,
    activateHold,
    syncExpiry,
    setHoldAutoExpirePaused,
    clearHoldWithoutCancel,
    markPaymentSuccess,
    releaseHold,
  };
};

export default useSeatHoldTimer;
