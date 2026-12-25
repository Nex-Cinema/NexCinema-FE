import test from 'node:test';
import assert from 'node:assert/strict';
import { checkoutAttempt, paymentAvailability, qrPaymentState, remainingQrTime, seatOrder } from '../src/utils/checkout.js';

test('checkout only accepts an explicit availability value for each method', () => {
  const a = { provider: 'PAYOS', available: false };
  const b = { provider: 'VNPAY', available: false };
  assert.deepEqual(paymentAvailability([a, b]), { PAYOS: false, VNPAY: false });
  assert.deepEqual(paymentAvailability([b, { ...a, available: true }]), { PAYOS: true, VNPAY: false });
  for (const response of [null, [], {}, [a], [a, b, b], [a, { ...b, available: 'false' }]]) {
    assert.throws(() => paymentAvailability(response));
  }
});

test('payment QR expiry accepts Unix seconds and respects the booking deadline', () => {
  const now = Date.parse('2026-12-23T12:20:00.123Z');
  const expiry = Math.floor(now / 1000) + 300;
  for (const end of [expiry, String(expiry), expiry * 1000, new Date(expiry * 1000).toISOString()]) {
    assert.equal(remainingQrTime(end, 490, now), 300);
    assert.equal(remainingQrTime(end, 240, now), 240);
    assert.equal(remainingQrTime(end, 10, now + 300000), 0);
  }
  assert.equal(remainingQrTime(null, 187, now), 187);
  assert.equal(remainingQrTime('invalid', 187, now), 0);
});

test('only a confirmed booking and matching successful payment release a ticket', () => {
  const order = { maGiaoDich: 'tx', maPhieuDat: 'booking', amount: 160000 };
  const response = { ...order, soTien: 160000, phuongThuc: 'PAYOS',
    trangThaiGiaoDich: 'THANH_CONG', trangThaiPhieuDatVe: 'DA_THANH_TOAN' };
  assert.equal(qrPaymentState(response, order), 'success');
  for (const mismatch of [{ maGiaoDich: 'other' }, { maPhieuDat: 'other' }, { phuongThuc: 'VNPAY' }, { soTien: 1 }]) {
    assert.equal(qrPaymentState({ ...response, ...mismatch }, order), 'unknown');
  }
  assert.equal(qrPaymentState({ ...response, trangThaiPhieuDatVe: 'CHO_THANH_TOAN' }, order), 'pending');
  for (const trangThaiPhieuDatVe of ['CHO_HOAN_TIEN', 'DA_HUY', 'HET_HAN']) {
    assert.equal(qrPaymentState({ ...response, trangThaiPhieuDatVe }, order), 'late_payment');
    assert.equal(qrPaymentState({ ...response, trangThaiPhieuDatVe, trangThaiGiaoDich: 'CHO_XU_LY' }, order), 'failed');
  }
  assert.equal(qrPaymentState({ ...response, trangThaiGiaoDich: 'THAT_BAI' }, order), 'failed');
});

test('seat labels appear in auditorium order even after a guest reselects a seat', () => {
  const input = ['E3–E4', 'A10', 'B4', 'A2', 'B3'];
  assert.deepEqual(input.map(TenGhe => ({ TenGhe })).sort(seatOrder).map(s => s.TenGhe), ['A2', 'A10', 'B3', 'B4', 'E3–E4']);
});
test('retries keep the same checkout key and never create another pending order on a gateway change', () => {
  const seats = ['A1', 'A2'];
  const first = checkoutAttempt(null, 'show', seats, 140000, 'PAYOS');
  assert.ok(first.idempotencyKey);
  assert.equal(checkoutAttempt(first, 'show', ['A2', 'A1'], 140000, 'PAYOS'), first);
  for (const changes of [
    ['other', seats, 140000, 'PAYOS'], ['show', ['A1'], 140000, 'PAYOS'],
    ['show', seats, 150000, 'PAYOS'], ['show', seats, 140000, 'VNPAY'],
  ]) assert.notEqual(checkoutAttempt(first, ...changes).idempotencyKey, first.idempotencyKey);
  first.booking = 'existing';
  assert.equal(checkoutAttempt(first, 'show', seats, 140000, 'VNPAY').booking, 'existing');
  assert.equal(checkoutAttempt(first, 'show', seats, 150000, 'VNPAY').booking, null);
});
