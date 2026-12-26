import { useState } from 'react';
import { ArrowRight, ArrowUpRight, Calendar, Clock3, Film, MapPin, Star, Ticket } from 'lucide-react';
import MovieImage from '../Client/MovieImage';
import { dayMonth } from '../../utils/cinemaCalendar';
import { formatVND } from '../../utils/formatHelper';

const InlineOfferCard = ({ offers, initialSelectedId, onReview, onCompare, isCustomer }) => {
  const initialIndex = Math.max(0, offers.findIndex((o) => o.showtimeId === initialSelectedId));
  const [idx, setIdx] = useState(initialIndex);
  const item = offers[idx] || offers[0];
  if (!item) return null;

  return (
    <div className="inline-card inline-offer">
      {offers.length > 1 && (
        <div className="inline-offer-tabs" role="tablist" aria-label="Chọn phương án suất chiếu">
          {offers.map((opt, i) => (
            <button
              key={opt.showtimeId}
              type="button"
              role="tab"
              aria-selected={i === idx}
              onClick={() => setIdx(i)}
            >
              <strong>{opt.time}</strong>
              <small>{dayMonth(opt.date)}</small>
            </button>
          ))}
        </div>
      )}
      <div className="inline-offer-body">
        <MovieImage movie={item.movie} src={item.movie.image} alt="" />
        <div className="inline-offer-info">
          <h4>{item.movie.title}</h4>
          <p className="inline-meta">
            <span><Clock3 size={12} /> {item.time}{item.endsAt ? `–${item.endsAt}` : ''}</span>
            <span><Calendar size={12} /> {dayMonth(item.date)}</span>
          </p>
          <p className="inline-meta">
            <span><MapPin size={12} /> {item.room} · {item.format}</span>
          </p>
          <div className="inline-offer-seats">
            <strong>{item.seats.map((s) => s.label).join(', ')}</strong>
            <span className="inline-offer-price">{formatVND(item.total)}</span>
          </div>
        </div>
      </div>
      <div className="inline-offer-actions">
        <button type="button" className="client-primary-button inline-cta" onClick={() => onReview(item)}>
          {isCustomer ? 'Chọn ghế / Đặt vé' : 'Đăng nhập & chọn ghế'} <ArrowRight size={15} />
        </button>
        {offers.length > 1 && onCompare && (
          <button type="button" className="inline-compare-btn" onClick={onCompare}>
            So sánh
          </button>
        )}
      </div>
    </div>
  );
};

const InlineMovieCards = ({ cards, onOpenMovie, onFindShowtimes }) => (
  <div className="inline-card-list">
    {cards.map(({ movie }) => (
      <div key={movie.id} className="inline-card inline-movie">
        <MovieImage movie={movie} src={movie.image} alt="" />
        <div className="inline-movie-info">
          <h4>{movie.title}</h4>
          <p className="inline-movie-meta">
            <span>{movie.genres}</span>
            {movie.rating && <span className="inline-badge">{movie.rating}</span>}
          </p>
          <p className="inline-movie-meta">
            {movie.duration ? <span>{movie.duration} phút</span> : null}
            {movie.avgRating ? <span><Star size={11} fill="currentColor" /> {movie.avgRating}</span> : null}
            {movie.releaseDate ? <span>KC {dayMonth(movie.releaseDate)}</span> : null}
          </p>
          <div className="inline-movie-actions">
            <button type="button" onClick={() => onOpenMovie(movie.id)}>
              <Film size={13} /> Xem chi tiết
            </button>
            <button type="button" onClick={() => onFindShowtimes(movie.title)}>
              Tìm suất <ArrowUpRight size={13} />
            </button>
          </div>
        </div>
      </div>
    ))}
  </div>
);

const InlineBookingCards = ({ cards, onOpenBookings }) => (
  <div className="inline-card-list">
    {cards.map((card) => (
      <div key={card.bookingId} className="inline-card inline-booking">
        <div className="inline-booking-head">
          <h4>{card.title}</h4>
          <span className={`inline-status is-${card.status.toLowerCase()}`}>{card.statusLabel}</span>
        </div>
        <p className="inline-meta">
          {card.date && <span><Calendar size={12} /> {dayMonth(card.date)}</span>}
          {card.time && <span><Clock3 size={12} /> {card.time}</span>}
          {card.room && <span>{card.room}</span>}
        </p>
        {(card.paymentMethod || card.paidAt || card.checkedIn || card.refundStatusLabel) && (
          <p className="inline-meta">
            {card.paymentMethod && <span className="inline-badge">{card.paymentMethod}</span>}
            {card.paidAt && <span>TT {card.paidAt}</span>}
            {card.status === 'DA_THANH_TOAN' && (
              <span>{card.checkedIn ? 'Đã soát vé' : 'Chưa soát vé'}</span>
            )}
            {card.refundStatusLabel && <span>{card.refundStatusLabel}</span>}
          </p>
        )}
        {card.canCancel && card.cancelDeadline && (
          <p className="inline-cancel-hint">Có thể yêu cầu hủy trước {card.cancelDeadline}</p>
        )}
        <p className="inline-booking-foot">
          <span><Ticket size={12} /> {card.seats?.join(', ') || '—'}</span>
          <strong>{formatVND(card.totalVND)}</strong>
        </p>
        <button type="button" className="inline-link-btn" onClick={() => onOpenBookings(card.tab || 'upcoming')}>
          {card.status === 'DA_THANH_TOAN' ? 'Xem vé & mã QR' : 'Mở Vé của tôi'} <ArrowRight size={13} />
        </button>
      </div>
    ))}
  </div>
);

const ChatInlineCards = ({ message, pending, isCustomer, onReview, onAlternative, onCompare, onOpenMovie, onFindShowtimes, onOpenBookings }) => {
  const movieCards = (message.cards || []).filter((c) => c.type === 'movie');
  const bookingCards = (message.cards || []).filter((c) => c.type === 'booking');

  return (
    <div className="inline-cards-wrap">
      {message.offers?.length > 0 && (
        <InlineOfferCard
          offers={message.offers}
          onReview={onReview}
          onCompare={onCompare}
          isCustomer={isCustomer}
        />
      )}
      {message.alternatives?.length > 0 && (
        <div className="inline-alternatives">
          {message.alternatives.map((opt) => (
            <button key={opt.label} type="button" disabled={pending} onClick={() => onAlternative(opt)}>
              <span>
                <strong>{opt.label}</strong>
                {opt.detail && <small>{opt.detail}</small>}
              </span>
              <ArrowUpRight size={15} />
            </button>
          ))}
        </div>
      )}
      {movieCards.length > 0 && (
        <InlineMovieCards
          cards={movieCards}
          onOpenMovie={onOpenMovie}
          onFindShowtimes={onFindShowtimes}
        />
      )}
      {bookingCards.length > 0 && (
        <InlineBookingCards
          cards={bookingCards}
          onOpenBookings={onOpenBookings}
        />
      )}
    </div>
  );
};

export default ChatInlineCards;
