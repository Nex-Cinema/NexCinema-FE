import { useId } from 'react';
import { CinemaSeat } from './SeatVisuals';
import { formatVND } from '../../utils/formatHelper';
import { compareSeats, getSeatColumn, getSeatRow, rowNumber } from '../../utils/seatMapHelper';
import { adjacentSeat } from '../../utils/seatNavigation';

const states = { DA_DAT: 'sold', DANG_GIU: 'held', TRONG: 'available' };
const notes = { sold: 'Đã đặt', held: 'Đang giữ', locked: 'Không mở bán' };

/** Use physical column spans and keep real gaps in the auditorium. */
const SeatMap2D = ({ data, selectedSeats, onSeatClick, invalidSeatKeys }) => {
  const hint = useId();
  const selected = new Set(selectedSeats.map(seat => seat.MaGheSuatChieu));
  const layout = [...data.Ghe].sort(compareSeats)
    .map((seat, index) => ({
      seat, index, disabled: !seat.MaGheSuatChieu || seat.TrangThai !== 'TRONG',
      row: rowNumber(getSeatRow(seat)),
      column: getSeatColumn(seat),
      width: seat.DoRongCot || 1,
    }));
  const navigateSeats = event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const index = Number(event.target.closest('[data-index]')?.dataset.index);
    const next = adjacentSeat(event.key, layout[index], layout);
    if (!next) return;
    event.preventDefault();
    event.currentTarget.children[next.index]?.querySelector('button')?.focus();
  };

  return (
    <div className="floor-scroll">
      <div className="floor-plan" style={{ '--columns': data.SoDoGhe.TongCot }}>
        <div className="screen-curve">Màn hình</div>
        <p id={hint} className="sr-only">Dùng phím mũi tên để di chuyển giữa các ghế trống. Nhấn Enter để chọn hoặc bỏ chọn.</p>
        <div className="seat-grid" role="group" aria-label="Sơ đồ ghế" aria-describedby={hint} onKeyDown={navigateSeats}>
          {layout.map(({ seat, index, row, column, width, disabled }) => {
            const state = (seat.MaGheSuatChieu && states[seat.TrangThai]) || 'locked';
            const title = `Ghế ${seat.TenGhe} · ${seat.TenLoaiGhe} · ${seat.SucChua} người · ${notes[state] || formatVND(seat.GiaVeTinhToan)}`;
            return (
              <div key={seat.MaGheSuatChieu || seat.MaGhe || seat.TenGhe} data-index={index}
                style={{ gridRow: row, gridColumn: `${column} / span ${width}` }}>
                <CinemaSeat floor label={seat.TenGhe} typeName={seat.TenLoaiGhe} state={state}
                  selected={!disabled && selected.has(seat.MaGheSuatChieu)} disabled={disabled}
                  warning={invalidSeatKeys?.has(seat.MaGheSuatChieu)}
                  onClick={() => onSeatClick(seat)} title={title} accessibleName={title} />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default SeatMap2D;
