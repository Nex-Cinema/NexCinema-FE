import { useCallback, useEffect, useRef, useState } from 'react';
import { isCustomer } from '../../api/authApi';
import { cancelHeldSeats, getSeatMap, holdSeats } from '../../api/bookingApi';
import { matchesHold, verifyCallOffer } from '../../utils/assistantHelper';
import useSeatHoldTimer from './useSeatHoldTimer';

const requestOptions = { stayOnPage: true, timeout: 12000 };
const replaceable = ['review', 'changed', 'expired', 'released'];
const activeHold = ['held', 'releasing', 'payment'];

// Both the confirm button and the opt-in demo voice path use this one lock.
// The model never supplies identifiers, account data, an amount or a payment.
const useCallBooking = () => {
  const [booking, setBooking] = useState(null);
  const current = useRef(null);
  const pending = useRef(null);
  const update = useCallback(next => {
    current.current = next;
    setBooking(next);
  }, []);
  const timer = useSeatHoldTimer(() => {
    if (activeHold.includes(current.current?.phase)) {
      update({ phase: 'expired', offer: current.current.offer });
    }
  });

  const readBooking = useCallback(() => current.current, []);
  const editable = useCallback(() => !current.current || (replaceable.includes(current.current.phase) && !current.current.login), []);
  const activateHold = timer.activateHold;

  useEffect(() => () => {
    pending.current?.abort();
    current.current = null;
  }, []);

  const dismiss = useCallback(() => {
    if (replaceable.includes(current.current?.phase) && !current.current.login) update(null);
  }, [update]);

  const present = useCallback(offer => {
    const active = current.current;
    if (active?.phase === 'held') return { status: 'held' };
    if (active?.login || (active && !replaceable.includes(active.phase))) return { status: 'busy' };
    if (!offer) return { status: 'missing' };
    const signInRequired = !isCustomer() || Boolean(active?.signInRequired);
    update({ phase: 'review', offer, signInRequired });
    return { status: 'review', offer, signInRequired };
  }, [update]);

  const toggleLogin = (visible, success = false) => {
    const active = current.current;
    if (!['review', 'held'].includes(active?.phase)) return;
    update({ ...active, login: visible, error: '', signInRequired: !success && active.signInRequired });
  };

  const requestHold = useCallback(async (offer, spokenTurn) => {
    const active = current.current;
    if (active?.offer !== offer || active.phase !== 'review' || active.login || active.signInRequired
      || !isCustomer() || spokenTurn?.signal.aborted) return { status: 'busy' };
    const { showtimeId, total } = offer;
    const ids = offer.seats.map(seat => seat.id);
    const account = localStorage.getItem('userCode');
    const controller = new AbortController();
    pending.current = controller;
    update({ phase: 'checking', offer });
    const failed = (phase, extra) => {
      update({ phase, offer, ...extra });
      return { status: phase, offer, signInRequired: Boolean(extra?.signInRequired) };
    };
    let requested = false;
    try {
      const map = await getSeatMap(showtimeId, controller.signal);
      if (controller.signal.aborted) return;
      const seats = verifyCallOffer(offer, map);
      if (!seats.length) return failed('changed');
      if (spokenTurn && (spokenTurn.signal.aborted || document.hidden || !spokenTurn.current())) {
        return failed('review', { error: 'Kiểm tra ghế rồi xác nhận khi bạn sẵn sàng.' });
      }
      if (!isCustomer() || localStorage.getItem('userCode') !== account) {
        return failed('review', { error: 'Tài khoản đã đổi. Hãy kiểm tra lại trước khi xác nhận.' });
      }
      // Never abort a submitted write. If this dialog goes away, wait for
      // the acknowledgement and return only the exact group we received.
      requested = true;
      const result = await holdSeats(showtimeId, ids, total, requestOptions);
      if (!matchesHold(result, showtimeId, ids)) throw new Error('Unexpected hold response');
      if (controller.signal.aborted) {
        await cancelHeldSeats(showtimeId, ids, requestOptions);
        return;
      }
      activateHold(ids, showtimeId, result.ThoiGianHetHan, requestOptions);
      update({ phase: 'held', offer, seats, account, confirmedAt: Date.now(), byVoice: Boolean(spokenTurn),
        until: Date.parse(result.ThoiGianHetHan), slot: { ...map.SuatChieu, PhongChieu: map.PhongChieu } });
      return { status: 'held', offer, seconds: Math.ceil((Date.parse(result.ThoiGianHetHan) - Date.now()) / 1000) };
    } catch (error) {
      if (controller.signal.aborted) return;
      if ([400, 404, 409, 422].includes(error.status)) return failed('changed');
      const message = [401, 403].includes(error.status)
        ? 'Bạn cần đăng nhập lại để giữ ghế.'
        : requested ? 'Chưa nhận được xác nhận từ rạp. Hãy kiểm tra lại chỗ trống.'
          : 'Chưa kiểm tra được ghế. Kiểm tra kết nối rồi thử lại nhé.';
      return failed('review', { error: message, signInRequired: [401, 403].includes(error.status) });
    } finally {
      if (pending.current === controller) pending.current = null;
    }
  }, [activateHold, update]);

  const confirm = () => {
    if (current.current !== booking || booking?.phase !== 'review' || booking.login) return;
    if (!isCustomer() || booking.signInRequired) return toggleLogin(true);
    return requestHold(booking.offer);
  };

  const release = async () => {
    if (current.current !== booking || !['held', 'payment'].includes(booking?.phase)) return false;
    if (!isCustomer() || localStorage.getItem('userCode') !== booking.account) {
      update({ ...booking, phase: 'held', error: 'Đăng nhập lại bằng tài khoản đã giữ chỗ để trả ghế.', signInRequired: true });
      return false;
    }
    const releasing = { ...booking, phase: 'releasing', error: '' };
    update(releasing);
    try {
      await cancelHeldSeats(booking.offer.showtimeId, timer.heldSeatIds, requestOptions);
      if (current.current !== releasing) return false;
      timer.clearHold();
      update({ phase: 'released', offer: booking.offer });
      return true;
    } catch (error) {
      if (current.current === releasing) update({
        ...booking, phase: 'held', signInRequired: [401, 403].includes(error.status),
        error: 'Chưa trả được ghế. Thử lại hoặc đợi hết thời gian giữ chỗ.',
      });
      return false;
    }
  };

  const checkout = () => {
    if (current.current === booking && booking?.phase === 'held' && timer.timeLeft > 0) {
      update({ ...booking, phase: 'payment' });
    }
  };
  const paid = (detail, result) => {
    if (current.current?.phase !== 'payment' || current.current.offer !== booking.offer) return;
    timer.markPaymentSuccess();
    update({ ...booking, phase: 'ticket', result: detail || result });
  };

  return { booking, readBooking, editable, present, dismiss, confirm, requestHold, release, toggleLogin, timer, checkout, paid };
};

export default useCallBooking;
