import { useEffect, useMemo, useState } from 'react';
import { Clock3, Ticket } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { getSeatMap } from '../../api/bookingApi';
import Brand from '../../components/Client/Brand';
import useLiveSeats from '../../hooks/customer/useLiveSeats';
import { dayMonth } from '../../utils/cinemaCalendar';
import { formatVND } from '../../utils/formatHelper';
import { formatShowtimeTime } from '../../utils/showtimeHelper';
import { countdown, parseHold, readHold } from '../../utils/holdCode';

const Details = ({ hash }) => {
  const claim = useMemo(() => parseHold(hash), [hash]);
  const [first, setFirst] = useState(null);
  const [live, setLive] = useState(null);
  const [now, setNow] = useState(Date.now);
  const [failed, setFailed] = useState(false);
  const [offline, setOffline] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const remaining = claim ? Math.max(0, Math.ceil((claim.until - now) / 1000)) : 0;
  const valid = remaining > 0;
  const map = live || first;
  const detail = readHold(claim, map, now);

  useEffect(() => {
    if (!valid) return;
    const controller = new AbortController();
    const tick = () => setNow(Date.now());
    const clock = window.setInterval(tick, 1000);
    document.addEventListener('visibilitychange', tick);
    getSeatMap(claim.show, controller.signal).then(data => {
      if (!controller.signal.aborted) setFirst(data);
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => {
      controller.abort();
      window.clearInterval(clock);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [claim, attempt, valid]);
  useLiveSeats(first, Boolean(detail && valid), setLive, setOffline);

  if (!claim) return <h1>Mã giữ chỗ không hợp lệ</h1>;
  if (!valid || (map && !detail)) return <>
    <h1>Đã hết giữ chỗ</h1><p>Ghế đã được trả, hết giờ hoặc chuyển sang trạng thái khác.</p>
  </>;
  if (failed) return <>
    <p role="alert">Chưa kiểm tra được thông tin với rạp.</p>
    <button type="button" className="client-primary-button" onClick={() => {
      setFailed(false); setAttempt(value => value + 1);
    }}>Thử lại</button>
  </>;
  if (!detail) return <p role="status">Đang xem trạng thái ghế…</p>;
  return <>
    <div className="hold-status-title">
      <span><Ticket size={19} />{offline ? 'Chưa cập nhật' : 'Đang giữ ghế'}</span>
      <strong className="hold-time" role="timer" data-soon={remaining <= 60}>
        <Clock3 size={16} />{countdown(remaining)}
      </strong>
    </div>
    <h1>{detail.title}</h1>
    <p>{formatShowtimeTime(map.SuatChieu.GioChieu)} · {dayMonth(detail.date)} · {detail.room}</p>
    <div className="hold-summary">
      <div><small>Ghế</small><strong>{detail.labels}</strong></div>
      <div><small>Tổng tiền</small><strong>{formatVND(detail.total)}</strong></div>
    </div>
    <p>{offline ? 'Đang kết nối lại với rạp…' : 'Bạn có thể tiếp tục trò chuyện với Nex AI trên thiết bị đang gọi.'}</p>
  </>;
};

const HoldStatus = () => {
  const { hash } = useLocation();
  return <main className="hold-status">
    <Brand />
    <article><Details key={hash} hash={hash} /></article>
    <p>Rạp mẫu · QR chỉ để xem giữ chỗ. Không thu tiền hoặc cấp vé vào rạp.</p>
  </main>;
};

export default HoldStatus;
