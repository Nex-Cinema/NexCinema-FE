import { getShowtimeStartFromBooking } from './showtimeHelper.js';
import { bookingRefundDeadline, canRequestBookingRefund, getLatestRefundForBooking } from './refundLifecycleHelper.js';

/** Only offer actions after the complete refund history is available.
 * Ownership, price and the deadline are checked again by the server. */
export const ticketActions = (booking, refunds, now = new Date()) => {
  const refund = getLatestRefundForBooking(refunds, booking?.MaPhieuDat);
  const start = getShowtimeStartFromBooking(booking);
  const eligible = Array.isArray(refunds) && booking?.TrangThai === 'DA_THANH_TOAN'
    && !booking.DaCheckIn && !booking.GiaLap && start > now && (!refund || refund.TrangThai === 'TU_CHOI');
  const inTime = Boolean(eligible && canRequestBookingRefund(booking, refund, start, now));
  return {
    refund, start, deadline: eligible ? bookingRefundDeadline(booking, start) : null,
    cancel: inTime && !refund,
    resubmit: inTime && refund?.TrangThai === 'TU_CHOI',
  };
};
