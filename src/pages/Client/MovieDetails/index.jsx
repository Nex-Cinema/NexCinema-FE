import { useState } from 'react';
import { useParams, useNavigate, useLocation, useOutletContext } from 'react-router-dom';
import toast from 'react-hot-toast';
import { upcoming } from '../../../utils/cinemaCalendar';
import { showWarning } from '../../../utils/toastHelper';

// ── Hooks ──────────────────────────────────────────────────────────────────
import useMovieDetail from '../../../hooks/customer/useMovieDetail';
import useMovieShowtimes from '../../../hooks/customer/useMovieShowtimes';
import useSeatHoldTimer from '../../../hooks/customer/useSeatHoldTimer';

// ── Sub-components ─────────────────────────────────────────────────────────
import MovieHero from './MovieHero';
import ShowtimeSelector from './ShowtimeSelector';
import ReviewSection from './ReviewSection';
import ReviewModal from './ReviewModal';
import TrailerModal from '../../../components/Client/TrailerModal';
import BookingFlow from './BookingFlow';

import { getYoutubeEmbedUrl } from '../../../utils/video';

// ─── Container ──────────────────────────────────────────────────────────────

const MovieDetails = () => {
  const { id } = useParams();
  return <MoviePage key={id} id={id} />;
};

const MoviePage = ({ id }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { openAssistant } = useOutletContext();
  const [ticketSelection, setTicketSelection] = useState(() => location.state?.ticketSelection);
  const canStart = location.state?.startBooking && localStorage.getItem('accessToken') && localStorage.getItem('userRole') === 'CUSTOMER';

  // ── Data + review logic ───────────────────────────────────────────────────
  const {
    movie,
    rawMovie,
    reviews,
    ratingSummary,
    showtimes,
    loading,
    failures,
    retry,
    isReviewOpen,
    rating,
    comment,
    hoverRating,
    isReviewSubmitting,
    handleOpenReviewModal,
    handleReviewSubmit,
    onCloseReview,
    onSetRating,
    onHoverRating,
    onSetComment,
  } = useMovieDetail(id);

  const [bookingStage, setBookingStage] = useState(() => canStart ? 'seat' : 'detail');

  // ── Showtime grouping + selection ─────────────────────────────────────────
  const {
    realDates,
    selectedDateId,
    availableSlots,
    selectedSlotIndex,
    setSelectedSlotIndex,
    handleSelectDate,
    hasShowtimes,
    preferredUnavailable,
  } = useMovieShowtimes(showtimes, location.state?.preferredShowtimeId, bookingStage === 'detail');

  const currentSlot = availableSlots[selectedSlotIndex];

  // ── Booking flow state ────────────────────────────────────────────────────
  // 'detail' | 'seat' | 'payment' | 'ticket'
  const [acceptNewSlot, setAcceptNewSlot] = useState(false);
  const [confirmedSeats, setConfirmedSeats] = useState([]);
  const [confirmedTotalPrice, setConfirmedTotalPrice] = useState(0);
  const [shouldReloadSeatMap, setShouldReloadSeatMap] = useState(0);
  const [bookingResult, setBookingResult] = useState(null);

  // ── Seat hold timer ───────────────────────────────────────────────────────
  const handleHoldExpiry = async () => {
    showWarning('Thời gian giữ ghế đã hết. Các ghế bạn chọn đã được giải phóng.');
    setConfirmedSeats([]);
    setConfirmedTotalPrice(0);
    setBookingStage('seat');
    setShouldReloadSeatMap(Date.now());
  };

  const holdTimer = useSeatHoldTimer(handleHoldExpiry);

  // ── Trailer state ─────────────────────────────────────────────────────────
  const [trailerUrl, setTrailerUrl] = useState(null);

  // ── Booking handlers ──────────────────────────────────────────────────────
  const handleStartBooking = () => {
    if (!hasShowtimes) {
      toast.error('Hiện chưa có suất chiếu cho phim này.');
      return;
    }
    if (!currentSlot?.MaSuatChieu) {
      toast.error('Vui lòng chọn suất chiếu trước.');
      return;
    }
    if (!upcoming(currentSlot)) {
      toast.error('Suất này đã bắt đầu. Vui lòng chọn suất khác.');
      retry();
      return;
    }
    const token = localStorage.getItem('accessToken');
    const role = localStorage.getItem('userRole');
    if (!token || role !== 'CUSTOMER') {
      toast.error('Vui lòng đăng nhập tài khoản khách hàng để đặt vé!');
      navigate('/login', { state: { from: `/booking/${currentSlot.MaSuatChieu}` } });
      return;
    }
    setTicketSelection(null);
    setAcceptNewSlot(true);
    setBookingStage('seat');
    window.scrollTo(0, 0);
  };

  const handleBackFromSeats = () => {
    setTicketSelection(null);
    if (holdTimer.heldSeatIds.length > 0) {
      holdTimer.releaseHold();
      setConfirmedSeats([]);
      setConfirmedTotalPrice(0);
    }
    setBookingStage('detail');
  };

  const handleBackFromPayment = async () => {
    await holdTimer.releaseHold();
    setConfirmedTotalPrice(0);
    setBookingStage('seat');
    setShouldReloadSeatMap(Date.now());
  };

  const handleConfirmBooking = (seats, totalPrice, heldIds, maSuatChieu, expiresAt) => {
    setTicketSelection(null);
    setConfirmedSeats(seats);
    setConfirmedTotalPrice(totalPrice);
    holdTimer.activateHold(heldIds, maSuatChieu, expiresAt);
    setBookingStage('payment');
  };

  const handlePaymentSuccess = (bookingDetail, checkoutRes) => {
    holdTimer.markPaymentSuccess();
    setBookingResult(bookingDetail || checkoutRes);
    setConfirmedTotalPrice(0);
    setBookingStage('ticket');
  };

  const handleHome = () => {
    navigate('/');
  };

  // ── Loading / Not found ───────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="client-page-state">
        <div className="text-center">
          <div className="client-loader mx-auto mb-4" />
          <p>Đang tải thông tin chi tiết phim...</p>
        </div>
      </div>
    );
  }

  if (!movie) {
    return (
      <div className="client-page-state">
        <h1 role="alert" className="text-xl font-semibold">Chưa tải được thông tin bộ phim</h1>
        <button type="button" className="client-secondary-button" onClick={retry}>Thử lại</button>
        <button
          onClick={() => navigate('/')}
          className="client-primary-button"
        >
          Quay lại Trang Chủ
        </button>
      </div>
    );
  }

  // ── Booking flow screens ─────────────────────────────────────────────────
  const missingShow = canStart && preferredUnavailable && !acceptNewSlot;
  if (bookingStage !== 'detail' && !missingShow) {
    return (
      <BookingFlow
        stage={bookingStage}
        ticketSelection={ticketSelection}
        openAssistant={openAssistant}
        movie={movie}
        selectedDateId={selectedDateId}
        availableSlots={availableSlots}
        selectedSlotIndex={selectedSlotIndex}
        setSelectedSlotIndex={setSelectedSlotIndex}
        currentSlot={currentSlot}
        confirmedSeats={confirmedSeats}
        confirmedTotalPrice={confirmedTotalPrice}
        heldSeatIds={holdTimer.heldSeatIds}
        timeLeft={holdTimer.timeLeft}
        syncDeadline={holdTimer.syncDeadline}
        onClearHold={holdTimer.clearHold}
        onSetHoldAutoExpirePaused={holdTimer.setHoldAutoExpirePaused}
        shouldReloadSeatMap={shouldReloadSeatMap}
        bookingResult={bookingResult}
        maSuatChieu={holdTimer.activeShowtimeId}
        onBackFromSeats={handleBackFromSeats}
        onBackFromPayment={handleBackFromPayment}
        onConfirmBooking={handleConfirmBooking}
        onPaymentSuccess={handlePaymentSuccess}
        onHome={handleHome}
      />
    );
  }

  // ── Default: Movie detail page ────────────────────────────────────────────
  return (
    <div className="detail-page cinema-width">

      {missingShow && !failures.schedule && <p role="alert" className="rounded-xl bg-amber-50 p-4 text-amber-900">
        Suất chiếu đã chọn không còn khả dụng. Hãy chọn suất khác bên dưới.
      </p>}
      <MovieHero
        movie={movie}
        rawMovie={rawMovie}
        ratingSummary={ratingSummary}
        hasShowtimes={hasShowtimes}
        onShowTrailer={() => setTrailerUrl(getYoutubeEmbedUrl(movie.videoUrl))}
        onStartBooking={() => document.getElementById('detail-calendar')?.focus()}
        onAsk={() => openAssistant({ preferences: hasShowtimes
          ? { movieId: movie.MaPhim, people: 2 } : { similarTo: movie.MaPhim, people: 2 } })}
      />

      {/* Showtime selector panel */}
      <ShowtimeSelector
        error={failures.schedule}
        retry={retry}
        realDates={realDates}
        selectedDateId={selectedDateId}
        onSelectDate={handleSelectDate}
        availableSlots={availableSlots}
        selectedSlotIndex={selectedSlotIndex}
        onSelectSlot={setSelectedSlotIndex}
        hasShowtimes={hasShowtimes}
        onBook={handleStartBooking}
      />

      {/* Reviews */}
      <ReviewSection
        error={failures.reviews}
        retry={retry}
        ratingSummary={ratingSummary}
        reviews={reviews}
        onOpenReviewModal={handleOpenReviewModal}
      />

      {/* Modals */}
      <TrailerModal embedUrl={trailerUrl} onClose={() => setTrailerUrl(null)} />

      <ReviewModal
        isOpen={isReviewOpen}
        movieTitle={movie?.title || movie?.TenPhim || ''}
        rating={rating}
        hoverRating={hoverRating}
        comment={comment}
        isSubmitting={isReviewSubmitting}
        onClose={onCloseReview}
        onSetRating={onSetRating}
        onHoverRating={onHoverRating}
        onSetComment={onSetComment}
        onSubmit={handleReviewSubmit}
      />
    </div>
  );
};

export default MovieDetails;
