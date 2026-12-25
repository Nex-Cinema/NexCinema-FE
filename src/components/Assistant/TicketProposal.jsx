import { useRef } from 'react';
import { ArrowRight, ArrowUpRight, Ticket, Scale } from 'lucide-react';
import { formatVND } from '../../utils/formatHelper';
import { dayMonth } from '../../utils/cinemaCalendar';
import ScreeningComparison from './ScreeningComparison';
import TicketSummary from './TicketSummary';

const TicketProposal = ({ plan, pending, onReview, error, onRetry, onReset, onChoose, onAlternative, onCompare, voiceHint, onPrepare }) => {
  const index = Math.max(0, plan.offers.findIndex(item => item.showtimeId === plan.selectedShowtimeId));
  const selectedTab = useRef(null);
  const item = plan.offers[index];
  const alternatives = error ? [] : (plan.alternatives || []);
  if (!item || error) {
    return (
      <section className="proposal-empty" aria-live="polite">
        {pending ? <><span className="client-loader" />Đang kiểm tra ghế trống…</>
          : <><Ticket size={32} strokeWidth={1.6} />
            <h3>{error ? 'Chưa kết nối được' : plan.heading || 'Gợi ý của bạn sẽ hiện ở đây'}</h3>
            {alternatives.length > 0 ? (
              <div className="alternative-list">
                {alternatives.map(option => (
                  <button key={option.label} type="button" onClick={() => onAlternative(option)}>
                    <span>{option.label}{option.detail && <small>{option.detail}</small>}</span>
                    <ArrowUpRight size={19} />
                  </button>
                ))}
              </div>
            ) : <p>{error || plan.message || 'Bạn có thể nói tên phim, giờ xem hoặc số người.'}</p>}
            {(error || plan.message) && <button type="button" className={alternatives.length ? 'alternative-reset' : 'client-secondary-button'} onClick={error ? onRetry : onReset}>{error ? 'Thử lại' : 'Tìm lại từ đầu'}</button>}
          </>}
      </section>
    );
  }
  if (plan.comparison && !plan.selectedShowtimeId && plan.offers.length > 1) {
    return <ScreeningComparison pending={pending} offers={plan.offers} onSelect={i => {
      onChoose(plan.offers[i].showtimeId);
      requestAnimationFrame(() => selectedTab.current?.focus({ preventScroll: true }));
    }} />;
  }
  const isCustomer = localStorage.getItem('accessToken') && localStorage.getItem('userRole') === 'CUSTOMER';
  return (
    <section className="proposals" aria-label="Suất chiếu gợi ý" aria-busy={pending} inert={pending}>
      <div className="proposal-heading">
        <h3>{plan.semantic ? 'Theo nội dung phim' : 'Gợi ý cho bạn'}</h3>
        {plan.offers.length > 1 && <button className="compare-shows" type="button" onClick={onCompare}>
          <Scale size={15} /> So sánh
        </button>}
      </div>
      {plan.offers.length > 1 && <div className="proposal-switch" aria-label="Đổi phương án">
        {plan.offers.map((option, i) => (
          <button type="button" key={option.showtimeId} ref={index === i ? selectedTab : null} aria-pressed={index === i}
            aria-label={`Phương án ${i + 1}, ${option.movie.title}, ${option.time} ngày ${dayMonth(option.date)}, ${formatVND(option.total)}`}
            onClick={() => onChoose(option.showtimeId)}>
            <strong>{option.time} <span>· {dayMonth(option.date)}</span></strong>
            <small>{option.movie.title}</small>
          </button>
        ))}
      </div>}
      <TicketSummary item={item} onAlternative={onAlternative} preferences={plan.preferences} />
      <button className="client-primary-button ticket-review" type="button" onClick={onPrepare || (() => onReview(item))}>
        {onPrepare ? 'Chốt suất này' : isCustomer ? 'Xem trên sơ đồ ghế' : 'Đăng nhập để chọn ghế'} <ArrowRight size={17} />
      </button>
      {onPrepare ? <button type="button" className="review-map" onClick={() => onReview(item)}>Chọn ghế trong cuộc gọi</button>
        : <p className="review-caption">{voiceHint
        ? 'Nói “Cho mình xem sơ đồ ghế” để xem chỗ. Chưa giữ ghế.'
        : 'Chưa giữ ghế. Bạn có thể đổi chỗ trước khi xác nhận.'}</p>}
    </section>
  );
};

export default TicketProposal;
