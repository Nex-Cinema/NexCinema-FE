import { useEffect, useEffectEvent, useState } from 'react';
import { getPaymentGateways, getPayOSPaymentStatus } from '../../api/paymentApi';
import { paymentAvailability, qrPaymentState, remainingQrTime } from '../../utils/checkout';

export const usePaymentMethods = () => {
  const [methods, setMethods] = useState(null);
  const [method, select] = useState('VNPAY');
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    getPaymentGateways(controller.signal).then(paymentAvailability).then(available => {
      if (controller.signal.aborted) return;
      setMethods(available);
      if (!available.VNPAY && available.PAYOS) select('PAYOS');
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [attempt]);
  const retry = () => {
    setFailed(false);
    setAttempt(current => current + 1);
  };
  return { methods, method, select, failed, retry };
};

// Poll one order even when its QR is minimized. When the clock reaches zero,
// hide the QR and check once more before handing expiry back to the seat timer.
export const usePayOSOrder = (order, bookingSeconds, onSettled, onFailed) => {
  const [result, setResult] = useState(null);
  const received = useEffectEvent(onSettled);
  const failed = useEffectEvent(() => onFailed?.());
  const seconds = remainingQrTime(order?.expiresAt, bookingSeconds);
  const expired = seconds <= 0;
  const state = order && result?.order === order ? result.state : 'pending';
  const terminal = ['success', 'late_payment', 'failed'].includes(state);

  useEffect(() => {
    if (!order || terminal) return;
    const controller = new AbortController();
    const { signal } = controller;
    let timer;
    const check = async () => {
      const status = await getPayOSPaymentStatus(order.maGiaoDich, signal).catch(() => null);
      if (signal.aborted) return;
      const next = qrPaymentState(status, order);
      if (next === 'success' || next === 'late_payment') {
        setResult({ order, state: next });
        received(status, next);
      } else if (expired || next === 'failed') {
        failed();
        setResult({ order, state: 'failed' });
      } else {
        setResult({ order, state: next });
        timer = window.setTimeout(check, 3000);
      }
    };
    check();
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [order, expired, terminal]);

  return { seconds, state: expired && !terminal ? 'checking' : state, terminal };
};
