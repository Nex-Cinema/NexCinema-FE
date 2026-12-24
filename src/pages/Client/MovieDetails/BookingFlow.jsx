import SeatSelection from '../SeatSelection';
import Payment from '../Payment';
import TicketConfirmation from '../TicketConfirmation';
import BookingStepper from '../../../components/Client/BookingStepper';
import { formatShowtimeTime } from '../../../utils/showtimeHelper';

/**
 * BookingFlow
 *
 * Switches between the three booking screens:
 *   1. SeatSelection  (isBookingStage)
 *   2. Payment        (isPaymentStage)
 *   3. TicketConfirmation (isTicketStage)
 *
 * The container (index.jsx) owns all state.
 * This component is a pure switcher / orchestrator — no local state.
 *
 * Props:
 *  stage              – 'seat' | 'payment' | 'ticket'
 *  movie              – merged movie object
 *  selectedDateId     – active date string
 *  availableSlots     – showtime slots for the selected date
 *  selectedSlotIndex  – index of selected slot
 *  setSelectedSlotIndex – setter
 *  currentSlot        – availableSlots[selectedSlotIndex]
 *  confirmedSeats     – seats confirmed after hold
 *  confirmedTotalPrice– total price
 *  heldSeatIds        – IDs from POST /dat-ve/giu-ghe
 *  timeLeft           – seconds remaining on hold timer
 *  shouldReloadSeatMap– opaque trigger value for SeatSelection
 *  bookingResult      – result from getBookingDetail or simulatedCheckout
 *  maSuatChieu        – string (from ref, passed directly)
 *  onBackFromSeats    – () => void
 *  onBackFromPayment  – async () => void
 *  onConfirmBooking   – (seats, totalPrice, heldIds, maSuatChieu, expiresAt) => void
 *  onPaymentSuccess   – (bookingDetail, checkoutRes) => void
 *  onHome             – () => void (from TicketConfirmation)
 */
const BookingFlow = ({
  stage,
  movie,
  selectedDateId,
  availableSlots,
  selectedSlotIndex,
  setSelectedSlotIndex,
  currentSlot,
  confirmedSeats,
  confirmedTotalPrice,
  heldSeatIds,
  timeLeft,
  shouldReloadSeatMap,
  bookingResult,
  maSuatChieu,
  onBackFromSeats,
  onBackFromPayment,
  onConfirmBooking,
  onPaymentSuccess,
  onSyncExpiry,
  onSetHoldAutoExpirePaused,
  onClearHold,
  onHome,
}) => {
  if (stage === 'ticket') {
    return (
      <TicketConfirmation
        movie={movie}
        selectedDateId={selectedDateId}
        currentSlot={currentSlot}
        selectedSeats={confirmedSeats}
        formatTime={formatShowtimeTime}
        bookingResult={bookingResult}
        onHome={onHome}
      />
    );
  }

  if (stage === 'payment') {
    return (
      <div className="mx-auto max-w-7xl px-4 pb-12 pt-10 sm:px-6 lg:px-8">
        <BookingStepper current={3} />
        <Payment movie={movie}
        selectedDateId={selectedDateId}
        currentSlot={currentSlot}
        selectedSeats={confirmedSeats}
        amount={confirmedTotalPrice}
        formatTime={formatShowtimeTime}
        timeLeft={timeLeft}
        maSuatChieu={maSuatChieu}
        heldSeatIds={heldSeatIds}
        onBack={onBackFromPayment}
        onPaymentSuccess={onPaymentSuccess}
        onSyncExpiry={onSyncExpiry}
        onSetHoldAutoExpirePaused={onSetHoldAutoExpirePaused}
        onClearHold={onClearHold}
        />
      </div>
    );
  }

  // stage === 'seat'
  return (
    <div className="mx-auto flex h-[calc(100dvh-4.5rem)] w-full max-w-[1280px] flex-col overflow-hidden px-4 py-3 sm:px-6">
      <BookingStepper current={2} compact />
      <SeatSelection
        movie={movie}
        availableSlots={availableSlots}
        selectedSlotIndex={selectedSlotIndex}
        setSelectedSlotIndex={setSelectedSlotIndex}
        formatTime={formatShowtimeTime}
        onBack={onBackFromSeats}
        onConfirmBooking={onConfirmBooking}
        shouldReloadSeatMap={shouldReloadSeatMap}
      />
    </div>
  );
};

export default BookingFlow;
