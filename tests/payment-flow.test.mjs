import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { describe, it } from 'node:test';
import {
  DEFAULT_HOLD_SECONDS,
  MIN_PAYMENT_TTL_SECONDS,
  classifyPaymentStatus,
  createIdempotencyKey,
  extractApiErrorMessage,
  getErrorStatusCode,
  getPaymentErrorMessage,
  getRemainingSeconds,
  isPaymentTtlSufficient,
  normalizeTimestampMs,
} from '../src/utils/paymentFlowHelper.js';

describe('paymentFlowHelper', () => {
  it('chuẩn hóa timestamp Unix giây, Unix ms và chuỗi ISO', () => {
    const unixSeconds = 1_766_412_345;
    assert.equal(normalizeTimestampMs(unixSeconds), unixSeconds * 1000);
    assert.equal(normalizeTimestampMs(unixSeconds * 1000), unixSeconds * 1000);
    assert.equal(normalizeTimestampMs('2026-12-23T12:00:00.000Z'), Date.parse('2026-12-23T12:00:00.000Z'));
    assert.equal(normalizeTimestampMs(null), null);
    assert.equal(normalizeTimestampMs(''), null);
    assert.equal(normalizeTimestampMs('invalid-date'), null);
    assert.equal(normalizeTimestampMs(0), null);
  });

  it('tính chính xác số giây còn lại cho PayOS (Unix giây) và trường hợp hết hạn', () => {
    const nowMs = Date.parse('2026-12-23T12:00:00.000Z');
    const expireInSeconds = Math.floor(nowMs / 1000) + 185;
    assert.equal(getRemainingSeconds(expireInSeconds, nowMs), 185);
    assert.equal(getRemainingSeconds(nowMs + 185_000, nowMs), 185);
    assert.equal(getRemainingSeconds('2026-12-23T12:03:05.000Z', nowMs), 185);
    assert.equal(getRemainingSeconds(Math.floor(nowMs / 1000) - 5, nowMs), 0);
    assert.equal(getRemainingSeconds(null, nowMs), DEFAULT_HOLD_SECONDS);
    assert.equal(getRemainingSeconds('', nowMs), DEFAULT_HOLD_SECONDS);
  });

  it('kiểm tra ngưỡng TTL thanh toán tối thiểu 30 giây', () => {
    assert.equal(MIN_PAYMENT_TTL_SECONDS, 30);
    assert.equal(isPaymentTtlSufficient(0), false);
    assert.equal(isPaymentTtlSufficient(29), false);
    assert.equal(isPaymentTtlSufficient(30), true);
    assert.equal(isPaymentTtlSufficient(600), true);
  });

  it('phân loại đúng trạng thái PayOS và VNPay kể cả Late Payment', () => {
    // PayOS format
    assert.equal(
      classifyPaymentStatus({ trangThaiGiaoDich: 'THANH_CONG', trangThaiPhieuDatVe: 'DA_THANH_TOAN' }),
      'success',
    );
    assert.equal(
      classifyPaymentStatus({ trangThaiGiaoDich: 'THANH_CONG', trangThaiPhieuDatVe: 'HET_HAN' }),
      'late_payment',
    );
    assert.equal(
      classifyPaymentStatus({ trangThaiGiaoDich: 'THANH_CONG', trangThaiPhieuDatVe: 'DA_HUY' }),
      'late_payment',
    );
    assert.equal(classifyPaymentStatus({ trangThaiGiaoDich: 'THAT_BAI' }), 'failed');
    assert.equal(classifyPaymentStatus({ trangThaiGiaoDich: 'CHO_XU_LY' }), 'pending');

    // VNPay format
    assert.equal(
      classifyPaymentStatus({ status: 'THANH_CONG', bookingStatus: 'DA_THANH_TOAN' }),
      'success',
    );
    assert.equal(
      classifyPaymentStatus({ status: 'THANH_CONG', bookingStatus: 'HET_HAN' }),
      'late_payment',
    );
    assert.equal(
      classifyPaymentStatus({ status: 'THANH_CONG', bookingStatus: 'DA_HUY' }),
      'late_payment',
    );
    assert.equal(classifyPaymentStatus({ status: 'THAT_BAI' }), 'failed');
    assert.equal(classifyPaymentStatus({ status: 'CHO_XU_LY' }), 'pending');
    assert.equal(classifyPaymentStatus(null), 'pending');

    // VNPay strict bookingStatus requirement
    assert.equal(
      classifyPaymentStatus({ status: 'THANH_CONG' }, { requireBookingStatus: true }),
      'pending',
    );
    assert.equal(
      classifyPaymentStatus({ status: 'THANH_CONG', bookingStatus: 'DA_THANH_TOAN' }, { requireBookingStatus: true }),
      'success',
    );
  });

  it('trích xuất message và status code từ cả lỗi axios gốc lẫn lỗi đã unwrap', () => {
    const axiosErr = {
      response: {
        status: 422,
        data: { errors: [{ message: 'Danh sách ghế không hợp lệ.' }] },
      },
    };
    const unwrappedErr = {
      status: 400,
      errors: [{ message: 'Ghế đã được người khác giữ.' }],
    };

    assert.equal(extractApiErrorMessage(axiosErr), 'Danh sách ghế không hợp lệ.');
    assert.equal(extractApiErrorMessage(unwrappedErr), 'Ghế đã được người khác giữ.');
    assert.equal(extractApiErrorMessage(null, 'Fallback'), 'Fallback');
    assert.equal(getErrorStatusCode(axiosErr), 422);
    assert.equal(getErrorStatusCode(unwrappedErr), 400);
  });

  it('dịch lỗi thanh toán sang tiếng Việt thân thiện, không lộ thuật ngữ kỹ thuật', () => {
    const conflictErr = { status: 409, message: 'Idempotency-Key đã được sử dụng.' };
    const conflictMsg = getPaymentErrorMessage(conflictErr, 'PayOS');
    assert.match(conflictMsg, /đang được xử lý|đơn chờ khác/);
    assert.doesNotMatch(conflictMsg, /409|idempotency/i);

    const bizErr = { status: 400, message: 'Thời gian giữ ghế còn lại quá ngắn.' };
    assert.equal(getPaymentErrorMessage(bizErr, 'VNPay'), 'Thời gian giữ ghế còn lại quá ngắn.');

    const techErr = { status: 500, message: 'vnp_SecureHash invalid' };
    assert.equal(getPaymentErrorMessage(techErr, 'VNPay Sandbox'), 'Không thể tạo giao dịch VNPay Sandbox. Vui lòng thử lại.');
  });

  it('sinh Idempotency-Key hợp lệ và không trùng nhau', () => {
    const k1 = createIdempotencyKey();
    const k2 = createIdempotencyKey();
    assert.equal(typeof k1, 'string');
    assert.ok(k1.length > 0 && k1.length <= 100);
    assert.notEqual(k1, k2);
  });

  it('PayOSModal, Payment và VNPayReturn có đầy đủ ref guard, rotate key và fallback chi tiết vé', async () => {
    const read = file => readFile(new URL('../src/' + file, import.meta.url), 'utf8');
    const [poller, paymentPage, vnpayReturn, holdHook, seatSelection] = await Promise.all([
      read('hooks/customer/useCheckout.js'),
      read('pages/Client/Payment.jsx'),
      read('pages/Client/VNPayReturn.jsx'),
      read('hooks/customer/useSeatHoldTimer.js'),
      read('pages/Client/SeatSelection.jsx'),
    ]);

    // The order stays mounted behind a minimized QR. It stops on settlement
    // and makes one final status check on timeout, including in a call.
    assert.match(poller, /useEffectEvent\(onSettled\)/);
    assert.match(poller, /if \(!order \|\| terminal\) return/);
    assert.match(poller, /if \(signal\.aborted\) return/);
    assert.match(poller, /expired \|\| next === 'failed'/);
    assert.match(poller, /received\(status, next\)/);
    assert.match(poller, /remainingQrTime\(order\?\.expiresAt, bookingSeconds\)/);

    assert.match(paymentPage, /submittingRef\.current/);
    assert.match(paymentPage, /checkoutAttempt\(checkoutSession\.current,/);
    assert.match(paymentPage, /attempt\.idempotencyKey/);
    assert.match(paymentPage, /checkoutSession\.current = null/);
    assert.match(paymentPage, /latePaymentDetected/);
    assert.match(paymentPage, /onSetHoldAutoExpirePaused/);
    assert.match(paymentPage, /onClearHold\?\.\(\);\s*window\.location\.assign/);
    assert.match(paymentPage, /onPaymentSuccess\(null, \{ MaPhieuDat:/);
    assert.match(vnpayReturn, /requireBookingStatus:\s*true/);
    assert.match(vnpayReturn, /MaPhieuDat:\s*paymentStatus\.maPhieuDat/);

    assert.match(holdHook, /setHoldAutoExpirePaused/);
    assert.match(holdHook, /paused\.current = false;\s*active\.current = null;\s*setHold\(null\)/);

    assert.match(seatSelection, /await holdSeats\(showtimeId, ids, total\)/);
    assert.match(seatSelection, /result\?\.ThoiGianHetHan/);
    assert.match(seatSelection, /ThoiGianGiuGhe/);
    assert.match(seatSelection, /onConfirmBooking\(selected, total, ids, showtimeId, holdExpiresAt\)/);
    assert.match(seatSelection, /latest\?\.ThoiGianGiuGhePhut/);
    assert.match(seatSelection, /!ready \? <Loading/);
    assert.match(seatSelection, /\$\{holdDurationMinutes\} phút/);
    assert.doesNotMatch(seatSelection, />10 phút<\/strong>/);
  });
});
