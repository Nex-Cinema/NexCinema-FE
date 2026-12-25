import { Ticket } from 'lucide-react';
import MovieImage from '../Client/MovieImage';
import { dayMonth } from '../../utils/cinemaCalendar';
import { formatVND } from '../../utils/formatHelper';
import { seatOrder } from '../../utils/checkout';

const ReviewTicket = ({ movie, currentSlot, selectedDateId, selectedSeats, formatTime, amount, receipt = false, demo = false }) => {
  const names = [...selectedSeats].sort(seatOrder).map(seat => seat.TenGhe || seat).join(', ');
  const guests = selectedSeats.reduce((total, seat) => total + (Number(seat.SucChua) || 1), 0);
  const time = formatTime(currentSlot?.GioChieu || currentSlot?.time);
  const room = currentSlot?.PhongChieu?.TenPhong || currentSlot?.TenPhong || currentSlot?.room;
  return (
    <aside className={`overflow-hidden bg-neutral-950 text-white ${receipt ? '' : 'rounded-[22px] shadow-lg sm:rounded-[28px] lg:order-2'}`} aria-label="Vé của bạn">
      <div className="relative flex min-h-21 items-end overflow-hidden sm:min-h-44">
        <MovieImage movie={movie} variant="backdrop" alt="" className="absolute inset-0 size-full object-cover opacity-55" />
        <div className="absolute inset-0 bg-linear-to-tr from-neutral-950 via-neutral-950/60 to-transparent" />
        <div className="relative px-4 pt-3 pb-2 sm:p-6 sm:pb-3">
          <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest"><Ticket size={14} /> {demo ? 'Vé thử' : 'Vé của bạn'}</span>
          <h2 className="mt-1 text-xl font-extrabold leading-tight tracking-tight sm:text-3xl">{movie?.title || movie?.TenPhim}</h2>
        </div>
      </div>
      <div className="p-4 pt-3 sm:p-6">
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-5 gap-y-2.5 text-sm font-semibold sm:grid-cols-2 sm:gap-y-5">
          {[
            ['Suất chiếu', `${time} · ${dayMonth(selectedDateId)}`], ['Phòng chiếu', room],
            ['Số khách', `${guests} người`], ['Ghế', names],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="mb-1 text-[10px] font-bold uppercase tracking-widest text-neutral-300">{label}</dt>
              <dd className={label === 'Ghế' ? 'text-red-400' : ''}>{value || 'Chưa chọn'}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-1 border-t border-dashed border-white/25 pt-3 sm:mt-6 sm:pt-6">
          <span className="text-[10px] font-bold uppercase tracking-widest text-neutral-300">{demo ? 'Giá mô phỏng' : 'Tổng thanh toán'}</span>
          <strong className="text-xl font-black tracking-tight text-red-400 sm:text-2xl">{amount == null ? 'Đang cập nhật' : formatVND(amount)}</strong>
        </div>
      </div>
    </aside>
  );
};

export default ReviewTicket;
