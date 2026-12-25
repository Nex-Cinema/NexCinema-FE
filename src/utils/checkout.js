import { classifyPaymentStatus, createIdempotencyKey, normalizeTimestampMs } from './paymentFlowHelper.js';

// Reuse the order across gateways. Before we have an order ID, reuse a key
// only for an identical request (including price and payment method).
export const checkoutAttempt = (previous, show, seats, amount, method) => {
  const key = JSON.stringify([show, [...seats].sort(), amount]);
  if (previous?.key === key && (previous.booking || previous.method === method)) return previous;
  return { key, method, idempotencyKey: createIdempotencyKey(), booking: null };
};

// Provider outages and missing fields must never count as permission to simulate.
export const paymentAvailability = gateways => {
  if (!Array.isArray(gateways)) throw new Error('Invalid payment options');
  const methods = {};
  for (const provider of ['PAYOS', 'VNPAY']) {
    const entries = gateways.filter(g => g?.provider === provider);
    if (entries.length !== 1 || typeof entries[0].available !== 'boolean') {
      throw new Error('Incomplete payment options');
    }
    methods[provider] = entries[0].available;
  }
  return methods;
};

// /payment/payos/create returns Unix seconds for both new and reused links.
// Never let a payment link extend the booking deadline.
export const remainingQrTime = (expiresAt, bookingSeconds, now = Date.now()) => {
  if (expiresAt == null) return bookingSeconds;
  const epoch = normalizeTimestampMs(/^\d+$/.test(expiresAt) ? Number(expiresAt) : expiresAt);
  if (!Number.isFinite(epoch)) return 0;
  return Math.max(0, Math.min(bookingSeconds, Math.ceil((epoch - now) / 1000)));
};

export const validatePayOSOrder = (order, bookingId, amount, seconds) => {
  if (!order?.maGiaoDich || !bookingId || order.maPhieuDat !== bookingId
    || !(remainingQrTime(order.expiresAt, seconds) > 0)
    || order.amount !== amount || !(order.qrCode || order.checkoutUrl)) {
    throw new Error('Chưa xác nhận được mã thanh toán cho đơn này. Vui lòng thử lại.');
  }
  return order;
};

// A late payment can lead to a refund instead of a ticket. Check both records
// from our server and make sure they belong to the displayed order.
export const qrPaymentState = (status, order) => {
  if (!status || !order || !order.maGiaoDich || status.maGiaoDich !== order.maGiaoDich
    || !order.maPhieuDat || status.maPhieuDat !== order.maPhieuDat
    || status.phuongThuc !== 'PAYOS' || status.soTien !== order.amount) return 'unknown';
  const state = classifyPaymentStatus(status, { requireBookingStatus: true });
  if (state === 'late_payment' && status.trangThaiPhieuDatVe === 'CHO_THANH_TOAN') return 'pending';
  if (state === 'success' || state === 'late_payment') return state;
  if (['CHO_HOAN_TIEN', 'DA_HUY', 'HET_HAN'].includes(status.trangThaiPhieuDatVe)
    || ['THAT_BAI', 'DA_HOAN_TIEN'].includes(status.trangThaiGiaoDich)) return 'failed';
  return state;
};

export { compareSeats as seatOrder } from './seatMapHelper.js';
