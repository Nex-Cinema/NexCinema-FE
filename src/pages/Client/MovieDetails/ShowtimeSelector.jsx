import { useRef } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import { formatVND } from '../../../utils/formatHelper';
import { dateLabel, dayMonth } from '../../../utils/cinemaCalendar';
import { formatShowtimeTime } from '../../../utils/showtimeHelper';

const ShowtimeSelector = ({
  error, retry, realDates, selectedDateId, onSelectDate, availableSlots, selectedSlotIndex, onSelectSlot, hasShowtimes, onBook,
}) => {
  const strip = useRef(null);
  const current = realDates.findIndex(date => date.id === selectedDateId);
  const move = offset => {
    const index = current + offset;
    if (!realDates[index]) return;
    onSelectDate(realDates[index].id);
    strip.current.children[index].scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };

  return (
    <section className="detail-times" aria-labelledby="detail-calendar">
      <div className="flex items-center justify-between gap-3">
        <h2 id="detail-calendar" tabIndex={-1}>Lịch chiếu</h2>
        {realDates.length > 1 && <div className="flex gap-1">
          <button type="button" className="icon-control" disabled={current <= 0} onClick={() => move(-1)} aria-label="Ngày trước"><ChevronLeft /></button>
          <button type="button" className="icon-control" disabled={current >= realDates.length - 1} onClick={() => move(1)} aria-label="Ngày sau"><ChevronRight /></button>
        </div>}
      </div>
      {error ? <p role="status">Chưa tải được lịch chiếu. <button type="button" className="client-secondary-button" onClick={retry}>Thử lại</button></p>
        : !hasShowtimes ? <p>Chưa có suất chiếu mở bán cho phim này.</p> : <>
        <div className="details-days" ref={strip}>
          {realDates.map(({ id }) => <button key={id} type="button" aria-pressed={id === selectedDateId} onClick={() => onSelectDate(id)}>
            <span>{dateLabel(id)}</span><strong>{dayMonth(id)}</strong>
          </button>)}
        </div>
        <div className="details-slots" aria-label="Chọn suất chiếu">
          {availableSlots.map((slot, index) => <button key={slot.showId} type="button"
            aria-pressed={index === selectedSlotIndex} onClick={() => onSelectSlot(index)}>
            <strong>{formatShowtimeTime(slot.time)}</strong><span>{slot.PhongChieu?.TenPhong}</span>
          </button>)}
        </div>
        <div className="details-time-action">
          {selectedSlotIndex < 0 ? <p role="status">Suất đã chọn vừa hết giờ bán. Vui lòng chọn suất khác.</p>
            : <p>Giá gốc {formatVND(availableSlots[selectedSlotIndex]?.GiaVeGoc)}. Giá cuối cùng tùy loại ghế, phòng và ngày chiếu.</p>}
          <button type="button" className="client-primary-button" disabled={selectedSlotIndex < 0} onClick={onBook}>Chọn ghế <ArrowRight size={17} /></button>
        </div>
      </>}
    </section>
  );
};

export default ShowtimeSelector;
