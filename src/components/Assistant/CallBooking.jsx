import { useLayoutEffect, useRef } from 'react';
import { Check, Clock3, Ticket, Armchair } from 'lucide-react';
import { isCustomer } from '../../api/authApi';
import { hostedPreview, sampleCinema } from '../../utils/hostedPreview';
import { dayMonth } from '../../utils/cinemaCalendar';
import { formatVND } from '../../utils/formatHelper';
import { countdown } from '../../utils/holdCode';
import HoldCode from './HoldCode';
import CallSignIn from './CallSignIn';
import TicketSummary from './TicketSummary';

const messages = {
  review: 'Kiểm tra suất chiếu, ghế và tổng tiền.',
  checking: 'Đang kiểm tra giá và chỗ trống…',
  changed: 'Suất, ghế hoặc giá vừa thay đổi. Hãy nhờ Nex tìm lại.',
  expired: 'Đã hết thời gian giữ chỗ. Bạn có thể tìm ghế mới.',
  held: 'Ghế sẽ được trả khi đồng hồ về 00:00.',
  releasing: 'Đang trả ghế cho rạp…',
  released: 'Ghế đã được trả. Bạn có thể chọn suất khác.',
};
const titles = {
  review: 'Xem lại vé', checking: 'Xem lại vé', changed: 'Cần chọn lại',
  expired: 'Đã hết giờ', held: 'Đã giữ ghế', releasing: 'Đang trả ghế', released: 'Đã trả ghế',
};

const CallBooking = ({ reservation, voice, onBack, onMap, onClose, releaseIntent, setReleaseIntent }) => {
  const { booking, timer, toggleLogin, confirm, release, checkout } = reservation;
  const { phase, offer, login, error } = booking;
  const inCall = voice.status !== 'off';
  const held = phase === 'held';
  const busy = ['checking', 'releasing'].includes(phase);
  const needsLogin = !isCustomer() || booking.signInRequired;
  const returning = held && Boolean(releaseIntent);
  const heading = useRef(null);
  const title = login ? 'Đăng nhập' : returning ? 'Trả lại ghế?' : titles[phase];
  useLayoutEffect(() => {
    if (!login && !busy) heading.current?.focus({ preventScroll: true });
  }, [login, busy, title]);
  const returnSeats = async () => {
    const done = await release();
    setReleaseIntent(null);
    if (done && releaseIntent === 'close') onClose();
  };
  const waitForExpiry = () => {
    // If a release was not acknowledged, closing must not claim success.
    // The existing hold will still expire on the cinema's clock.
    timer.clearHold();
    onClose();
  };
  const back = login ? () => toggleLogin(false) : returning ? () => setReleaseIntent(null) : onBack;
  return (
      <div className="call-slip">
        <div className="call-booking-head">
          <h2 id="call-booking-title" ref={heading} tabIndex={-1}>
            {held && !returning && !login && <Check size={21} strokeWidth={3} />}{title}
          </h2>
          {held && <div className="hold-time" data-soon={timer.timeLeft <= 60}>
            <Clock3 size={15} />
            <strong role="timer" aria-label="Thời gian giữ ghế còn lại">{countdown(timer.timeLeft)}</strong>
          </div>}
        </div>
        {login ? <>
          <p className="call-login-film">{offer.movie.title} · {offer.time}, {dayMonth(offer.date)} · {formatVND(offer.total)}</p>
          <CallSignIn voice={voice} onComplete={() => toggleLogin(false, true)} />
        </> : <>
          {held && sampleCinema && !returning && !needsLogin ? <HoldCode booking={booking} /> : <>
            <p className="call-help" role="status">{returning ? 'Chỗ này sẽ được mở lại cho người khác.' : messages[phase]}</p>
            <TicketSummary item={offer} />
          </>}
          {error && <p role="alert">{error}</p>}
          <div className="call-booking-actions">
            {phase === 'review' && <button className="client-primary-button" type="button" onClick={needsLogin ? () => toggleLogin(true) : confirm}>
              {needsLogin ? 'Đăng nhập để giữ ghế' : <><Ticket size={19} /> Xác nhận giữ ghế</>}
            </button>}
            {busy && <button className="client-primary-button" type="button" disabled>
              <span className="client-loader" />{phase === 'checking' ? 'Đang giữ ghế…' : 'Đang trả ghế…'}
            </button>}
            {held && (needsLogin ? <button className="client-primary-button" type="button" onClick={() => toggleLogin(true)}>
              Đăng nhập lại
            </button> : returning ? <button className="client-primary-button" type="button" onClick={returnSeats}>
              {releaseIntent === 'close' ? 'Trả ghế và đóng' : 'Xác nhận trả ghế'}
            </button> : <>
              {!hostedPreview && <button className="client-primary-button" type="button" onClick={checkout}>
                Tiếp tục thanh toán
              </button>}
              <button className="return-seats" type="button" onClick={() => setReleaseIntent('release')}>Trả ghế</button>
            </>)}
          </div>
        </>}
        {held && error && !login && <button type="button" className="call-back" onClick={waitForExpiry}>
          Đóng và đợi ghế hết hạn
        </button>}
        {(!held || login || returning) && !busy && <button type="button" className="call-back" onClick={back}>
          {login ? 'Quay lại vé' : returning ? 'Tiếp tục giữ ghế' : inCall ? 'Quay lại cuộc gọi' : 'Quay lại hội thoại'}
        </button>}
        {!login && !returning && ['review', 'changed', 'expired', 'released'].includes(phase) &&
          <button type="button" className="review-map" onClick={onMap}><Armchair size={17} />{phase === 'review' ? 'Đổi ghế' : 'Chọn lại ghế'}</button>}
        {!(sampleCinema && held && !needsLogin && !returning) && <small className="call-booking-note">{hostedPreview ? 'Rạp mẫu · Không thu tiền hoặc xuất vé thật' :
          held ? 'Chưa thanh toán · Chưa xuất vé' : 'Chưa giữ ghế · Chưa thanh toán'}</small>}
      </div>
  );
};

export default CallBooking;
