import { useRef, useState } from 'react';
import { CalendarDays, Clock3, DoorOpen, Film } from 'lucide-react';
import { CinemaSeat, SeatLegend } from '../../Seats/SeatVisuals';
import AdminButton from '../Common/AdminButton';
import Modal from '../Common/Modal';
import showtimeService from '../../../services/admin/showtimeService';
import { getErrorMessage, showError, showSuccess, showWarning } from '../../../utils/toastHelper';

const getSeatState = (seat) => {
  if (seat.TrangThai === 1 || seat.RawTrangThai === 'DA_DAT') return 'sold';
  if (seat.TrangThai === 2 || seat.RawTrangThai === 'DANG_GIU') return 'held';
  if (seat.TrangThai === 3 || seat.KhaDung === 0 || seat.RawTrangThai === 'BAO_TRI' || seat.IsRoomLocked) return 'locked';
  return 'available';
};

const getSeatActionMode = (seat) => {
  if (seat.IsShowtimeMaintenance && seat.MaGheSuatChieu) return 'unlock';
  if (seat.RawTrangThai === 'TRONG' && seat.KhaDung !== 0 && !seat.IsRoomLocked && seat.MaGheSuatChieu) return 'lock';
  return null;
};

const isShowtimeStarted = (showtime) => {
  if (!showtime?.NgayChieu || !showtime?.GioChieu) return true;
  const datePart = String(showtime.NgayChieu).substring(0, 10);
  const rawTime = String(showtime.GioChieu).trim();
  const timePart = /^\d{2}:\d{2}$/.test(rawTime) ? `${rawTime}:00` : rawTime.substring(0, 8);
  const start = new Date(`${datePart}T${timePart}+07:00`);
  if (Number.isNaN(start.getTime())) return true;
  return start <= new Date();
};

const getSeatTooltip = (seat, started, isSelected) => {
  if (started) return 'Suất chiếu đã bắt đầu — chỉ xem';
  if (seat.TrangThai === 1 || seat.RawTrangThai === 'DA_DAT') return 'Ghế đã bán — không thể khóa bảo trì';
  if (seat.TrangThai === 2 || seat.RawTrangThai === 'DANG_GIU') return 'Ghế đang được khách giữ — không thể khóa bảo trì';
  if (seat.IsRoomLocked) return 'Ghế hoặc loại ghế đang bị khóa ở cấp phòng chiếu — hãy mở tại cấu hình phòng chiếu';
  if (seat.IsShowtimeMaintenance && seat.MaGheSuatChieu) {
    return isSelected
      ? 'Bỏ chọn mở khóa bảo trì'
      : 'Đang bảo trì cấp suất chiếu — bấm để chọn mở khóa bảo trì';
  }
  if (seat.RawTrangThai === 'TRONG' && seat.KhaDung !== 0 && seat.MaGheSuatChieu) {
    return isSelected
      ? 'Bỏ chọn khóa bảo trì'
      : 'Ghế trống — bấm để chọn khóa bảo trì';
  }
  return 'Ghế đang bị khóa — không thể thay đổi';
};

const shortTime = (value = '') => value.substring(0, 5) || '--:--';

const formatDate = (value) => {
  if (!value) return 'Chưa cập nhật';
  const [year, month, day] = value.substring(0, 10).split('-');
  return year && month && day ? `${day}/${month}/${year}` : value;
};

const EmptySeatMap = () => (
  <div className="admin-showtime-seat-empty">
    <span><Film size={24} strokeWidth={1.5} /></span>
    <strong>Chưa có sơ đồ ghế</strong>
    <p>Suất chiếu này chưa được đồng bộ ghế từ phòng chiếu.</p>
  </div>
);

const SeatsGrid = ({ seats, started, selectedIds, isToggling, onSeatClick }) => {
  if (!Array.isArray(seats) || seats.length === 0) return <EmptySeatMap />;

  const rowsMap = {};
  seats.forEach((seat) => {
    if (!seat?.MaGhe) return;
    const coordinate = seat.MaGhe.split('-').at(-1) || 'A1';
    const row = coordinate.match(/[A-Za-z]+/)?.[0]?.toUpperCase() || 'A';
    const column = Number(coordinate.match(/\d+/)?.[0] || 1);
    if (!rowsMap[row]) rowsMap[row] = [];
    rowsMap[row].push({ ...seat, column, label: seat.TenGhe || coordinate });
  });

  const rowKeys = Object.keys(rowsMap).sort();
  if (rowKeys.length === 0) return <EmptySeatMap />;
  rowKeys.forEach((row) => rowsMap[row].sort((a, b) => a.column - b.column));

  return (
    <div className="admin-showtime-seat-map">
      <div className="admin-showtime-screen"><span>Màn hình</span></div>
      <div className="admin-showtime-seat-grid">
        {rowKeys.map((rowName) => (
          <div key={rowName} className="admin-showtime-seat-row">
            <span>{rowName}</span>
            <div>
              {rowsMap[rowName].map((seat) => {
                const actionMode = getSeatActionMode(seat);
                const isSelected = Boolean(seat.MaGheSuatChieu) && selectedIds.includes(seat.MaGheSuatChieu);
                const disabled = started || isToggling || !actionMode;
                const highlightClass = isSelected
                  ? 'ring-2 ring-red-600 ring-offset-1'
                  : seat.IsShowtimeMaintenance
                    ? 'ring-2 ring-amber-500 ring-offset-1'
                    : '';
                return (
                  <CinemaSeat
                    key={seat.MaGheSuatChieu || seat.MaGhe}
                    label={seat.label}
                    typeName={seat.TenLoaiGhe}
                    state={getSeatState(seat)}
                    selected={isSelected}
                    compact
                    disabled={disabled}
                    className={highlightClass}
                    title={getSeatTooltip(seat, started, isSelected)}
                    onClick={() => onSeatClick(seat)}
                  />
                );
              })}
            </div>
            <span>{rowName}</span>
          </div>
        ))}
      </div>
      <SeatLegend
        className="admin-showtime-legend"
        items={[
          { label: 'Còn trống', typeName: 'Thường' },
          { label: 'Ghế VIP', typeName: 'VIP' },
          { label: 'Đang chọn', typeName: 'Thường', selected: true },
          { label: 'Đang giữ', typeName: 'Thường', state: 'held' },
          { label: 'Đã bán', typeName: 'Thường', state: 'sold' },
          { label: 'Bảo trì / Khóa', typeName: 'Thường', state: 'locked' },
        ]}
      />
      <p className="mt-3 text-center text-[11px] text-slate-500">
        Ghế xám <strong className="font-semibold text-amber-700">viền vàng cam</strong> là ghế bảo trì cấp suất chiếu (có thể bấm để mở khóa); ghế xám trơn là ghế/loại ghế khóa cấp phòng chiếu.
      </p>
    </div>
  );
};

const SeatMapViewerModal = ({ selectedShowtimeSeats, onClose, onRefreshSeats }) => {
  const showtime = selectedShowtimeSeats?.showtime;
  const seats = selectedShowtimeSeats?.seats || [];
  const started = isShowtimeStarted(showtime);

  const [selectionState, setSelectionState] = useState({
    scope: selectedShowtimeSeats,
    ids: [],
    mode: null,
  });
  const [isToggling, setIsToggling] = useState(false);
  const isTogglingRef = useRef(false);

  const selectedIds = selectionState.scope === selectedShowtimeSeats ? selectionState.ids : [];
  const selectionMode = selectionState.scope === selectedShowtimeSeats ? selectionState.mode : null;

  const seatStats = seats.reduce((stats, seat) => {
    const state = getSeatState(seat);
    stats[state] = (stats[state] || 0) + 1;
    return stats;
  }, {});

  const handleSeatClick = (seat) => {
    if (started || isToggling || isTogglingRef.current) return;
    const mode = getSeatActionMode(seat);
    if (!mode || !seat.MaGheSuatChieu) return;

    if (selectionMode && selectionMode !== mode) {
      showWarning('Vui lòng hoàn tất hoặc bỏ chọn nhóm ghế hiện tại trước.');
      return;
    }

    setSelectionState((current) => {
      const currentIds = current.scope === selectedShowtimeSeats ? current.ids : [];
      const exists = currentIds.includes(seat.MaGheSuatChieu);
      const nextIds = exists
        ? currentIds.filter((id) => id !== seat.MaGheSuatChieu)
        : [...currentIds, seat.MaGheSuatChieu];
      return {
        scope: selectedShowtimeSeats,
        ids: nextIds,
        mode: nextIds.length === 0 ? null : mode,
      };
    });
  };

  const handleClearSelection = () => {
    setSelectionState({ scope: selectedShowtimeSeats, ids: [], mode: null });
  };

  const handleClose = () => {
    if (!isToggling && !isTogglingRef.current) onClose();
  };

  const handleToggleMaintenance = async () => {
    if (started || isToggling || isTogglingRef.current || !selectedIds.length || !selectionMode || !showtime?.MaSuatChieu) return;
    const baoTri = selectionMode === 'lock';
    isTogglingRef.current = true;
    setIsToggling(true);
    try {
      await showtimeService.toggleShowtimeSeatMaintenance(showtime.MaSuatChieu, selectedIds, baoTri);
      showSuccess(
        baoTri
          ? `Đã khóa bảo trì ${selectedIds.length} ghế.`
          : `Đã mở khóa bảo trì ${selectedIds.length} ghế.`
      );
      setSelectionState({ scope: selectedShowtimeSeats, ids: [], mode: null });
      await onRefreshSeats?.(showtime);
    } catch (err) {
      showError(
        getErrorMessage(
          err,
          baoTri ? 'Không thể khóa bảo trì ghế.' : 'Không thể mở khóa bảo trì ghế.'
        )
      );
      await onRefreshSeats?.(showtime);
    } finally {
      isTogglingRef.current = false;
      setIsToggling(false);
    }
  };

  const footerNote = `${seats.length} ghế · ${seatStats.sold || 0} đã bán · ${seatStats.held || 0} đang giữ · ${seatStats.locked || 0} bảo trì/khóa`;

  return (
    <Modal
      isOpen={Boolean(selectedShowtimeSeats)}
      onClose={handleClose}
      title="Sơ đồ ghế suất chiếu"
      description={showtime ? `${showtime.TenPhim} · ${showtime.TenPhong}` : ''}
      size="wide"
      bodyClassName="admin-seat-viewer-body"
      footer={
        <>
          <span className="admin-modal-footer-note">{footerNote}</span>
          <div className="flex flex-wrap items-center gap-2">
            {!started && selectedIds.length > 0 && (
              <>
                <AdminButton variant="outline" onClick={handleClearSelection} disabled={isToggling}>
                  Bỏ chọn
                </AdminButton>
                <AdminButton onClick={handleToggleMaintenance} disabled={isToggling}>
                  {isToggling
                    ? 'Đang cập nhật…'
                    : selectionMode === 'lock'
                      ? `Khóa bảo trì (${selectedIds.length} ghế)`
                      : `Mở khóa bảo trì (${selectedIds.length} ghế)`}
                </AdminButton>
              </>
            )}
            <AdminButton variant="outline" onClick={handleClose} disabled={isToggling}>
              Đóng sơ đồ
            </AdminButton>
          </div>
        </>
      }
    >
      {showtime && (
        <div className="admin-seat-viewer">
          <div className="admin-showtime-summary">
            <div><span><Film size={17} strokeWidth={1.6} /></span><small>Phim</small><strong>{showtime.TenPhim || 'Chưa cập nhật'}</strong></div>
            <div><span><DoorOpen size={17} strokeWidth={1.6} /></span><small>Phòng chiếu</small><strong>{showtime.TenPhong || 'Chưa cập nhật'}</strong></div>
            <div><span><CalendarDays size={17} strokeWidth={1.6} /></span><small>Ngày chiếu</small><strong>{formatDate(showtime.NgayChieu)}</strong></div>
            <div><span><Clock3 size={17} strokeWidth={1.6} /></span><small>Khung giờ</small><strong>{shortTime(showtime.GioChieu)} – {shortTime(showtime.GioKetThuc)}</strong></div>
          </div>
          <div
            className={`rounded-xl border px-3.5 py-2 text-center text-xs font-medium ${
              started
                ? 'border-neutral-200 bg-neutral-50 text-neutral-600'
                : selectionMode === 'lock'
                  ? 'border-red-200 bg-red-50 text-red-800'
                  : selectionMode === 'unlock'
                    ? 'border-amber-200 bg-amber-50 text-amber-800'
                    : 'border-neutral-200 bg-white text-neutral-600'
            }`}
          >
            {started
              ? 'Suất chiếu đã bắt đầu — chỉ xem sơ đồ ghế.'
              : selectionMode === 'lock'
                ? `Đang chọn ${selectedIds.length} ghế trống — bấm "Khóa bảo trì (${selectedIds.length} ghế)" bên dưới để xác nhận.`
                : selectionMode === 'unlock'
                  ? `Đang chọn ${selectedIds.length} ghế bảo trì — bấm "Mở khóa bảo trì (${selectedIds.length} ghế)" bên dưới để xác nhận.`
                  : 'Bấm chọn ghế trống để khóa bảo trì, hoặc ghế bảo trì cấp suất chiếu (viền vàng cam) để mở khóa.'}
          </div>
          <SeatsGrid
            seats={seats}
            started={started}
            selectedIds={selectedIds}
            isToggling={isToggling}
            onSeatClick={handleSeatClick}
          />
        </div>
      )}
    </Modal>
  );
};

export default SeatMapViewerModal;
