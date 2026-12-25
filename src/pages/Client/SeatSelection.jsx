import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Box, ChevronLeft, ChevronRight, Clock, Grid2x2, MonitorPlay, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { getSeatMap, holdSeats } from '../../api/bookingApi';
import { CinemaSeat, SeatLegend } from '../../components/Seats/SeatVisuals';
import {
  applySeatStatusDelta,
  splitConflictingSelectedSeats,
  useShowtimeSeatRealtime,
} from '../../hooks/useShowtimeSeatRealtime';
import { formatVND } from '../../utils/formatHelper';
import { DEFAULT_HOLD_SECONDS } from '../../utils/paymentFlowHelper';
import { isAislePosition, parseSeatMapStructure } from '../../utils/seatMapHelper';
import { getSeat3DId } from '../../utils/seatMap3DHelper';
import {
  canAddSeatWithinCapacity,
  findSingleSeatGapViolations,
  getSeatCapacity,
  getSelectedCapacity,
  MAX_CAPACITY_PER_BOOKING,
} from '../../utils/seatSelectionRules';

const SeatMap3D = lazy(() => import('../../components/Seats/SeatMap3D'));

const getSeatState = (seat) => {
  if (seat?.TrangThai === 'DA_DAT') return 'sold';
  if (seat?.TrangThai === 'DANG_GIU') return 'held';
  if (seat?.TrangThai === 'TRONG' && seat?.MaGheSuatChieu) return 'available';
  return 'locked';
};

const filterSelectableSeats = (currentSeats, seatMapResult) => {
  const validIds = new Set(
    (seatMapResult?.Ghe || [])
      .filter((seat) => seat?.TrangThai === 'TRONG' && Boolean(seat?.MaGheSuatChieu))
      .map((seat) => seat.MaGheSuatChieu),
  );
  return currentSeats.filter((seat) => validIds.has(seat.MaGheSuatChieu));
};

const SeatMap = ({ data, selectedSeats, invalidSeatKeys, onSeatClick }) => {
  const { rows, totalColumns, structure } = useMemo(() => {
    if (!data) return { rows: [], totalColumns: 0, structure: null };
    const grouped = data.Ghe.reduce((result, seat) => {
      const row = seat.TenGhe.charAt(0);
      result[row] ||= {};
      result[row][Number.parseInt(seat.TenGhe.slice(1), 10)] = seat;
      return result;
    }, {});
    return {
      rows: Object.entries(grouped).sort(([a], [b]) => a.localeCompare(b)),
      totalColumns: data.SoDoGhe.TongCot,
      structure: parseSeatMapStructure(data.SoDoGhe.CauTruc),
    };
  }, [data]);

  return (
    <div className="mx-auto flex min-w-max flex-col items-center px-5 py-4">
      <div className="mb-2 flex items-center gap-2">
        <span className="w-8" />
        {Array.from({ length: totalColumns }, (_, index) => (
          <span key={index} className="grid h-5 w-11 place-items-center font-mono text-[10px] font-bold text-slate-400">{index + 1}</span>
        ))}
        <span className="w-8" />
      </div>
      <div className="flex flex-col gap-2">
        {rows.map(([rowName, columns], rowIndex) => (
          <div key={rowName} className="flex items-center gap-2">
            <span className="w-8 text-center font-mono text-[11px] font-black text-slate-400">{rowName}</span>
            {Array.from({ length: totalColumns }, (_, columnIndex) => {
              const seat = columns[columnIndex + 1];
              const coveringSeat = Object.values(columns).find((item) => {
                const start = Number(item.SoThuTu || Number.parseInt(item.TenGhe.slice(1), 10));
                return start < columnIndex + 1 && start + (Number(item.DoRongCot) || 1) > columnIndex + 1;
              });
              if (coveringSeat) return null;
              if (!seat || isAislePosition(structure, rowIndex, columnIndex)) return <span key={`${rowName}-${columnIndex}`} className="h-11 w-11 shrink-0" />;
              const state = getSeatState(seat);
              const seatKey = getSeat3DId(seat, rowName, columnIndex + 1);
              const selected = Boolean(seat.MaGheSuatChieu) && selectedSeats.some((item) => item.MaGheSuatChieu === seat.MaGheSuatChieu);
              const isGapWarning = Boolean(seat.MaGheSuatChieu) && invalidSeatKeys?.has(seat.MaGheSuatChieu);
              const statusNote = state === 'locked' ? ' · Đang bảo trì' : isGapWarning ? ' · Không được để trống lẻ' : '';
              return <CinemaSeat key={seatKey} label={seat.TenGhe} typeName={seat.TenLoaiGhe} state={state} selected={selected} warning={isGapWarning} disabled={state !== 'available'} onClick={() => onSeatClick(seat)} title={`${seat.TenGhe} · ${seat.TenLoaiGhe} · ${getSeatCapacity(seat)} người · ${seat.GiaVeTinhToan.toLocaleString('vi-VN')} đ${statusNote}`} />;
            })}
            <span className="w-8 text-center font-mono text-[11px] font-black text-slate-400">{rowName}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

const SeatSelection = ({ movie, availableSlots, selectedSlotIndex, setSelectedSlotIndex, onBack, formatTime, onConfirmBooking, shouldReloadSeatMap }) => {
  const navigate = useNavigate();
  const [selectedSeats, setSelectedSeats] = useState([]);
  const [seatMapData, setSeatMapData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [reloadRequest, setReloadRequest] = useState(0);
  const [isHolding, setIsHolding] = useState(false);
  const [viewMode, setViewMode] = useState('3d');
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const lastShowtimeId = useRef('');
  const isHoldingRef = useRef(false);
  const selectedSeatsRef = useRef(selectedSeats);

  useEffect(() => {
    selectedSeatsRef.current = selectedSeats;
  }, [selectedSeats]);
  const currentSlot = availableSlots[selectedSlotIndex];
  const showtimeId = currentSlot?.MaSuatChieu || currentSlot?.showId || '';
  const missingShowtimeError = 'Không tìm thấy suất chiếu hợp lệ. Vui lòng quay lại và chọn lại suất chiếu.';
  const effectiveLoadError = showtimeId ? loadError : missingShowtimeError;
  const showLoading = Boolean(showtimeId) && isLoading;
  const totalAmount = selectedSeats.reduce((total, seat) => total + seat.GiaVeTinhToan, 0);
  const selectedCapacity = getSelectedCapacity(selectedSeats);
  const gapValidation = useMemo(
    () => findSingleSeatGapViolations(seatMapData, selectedSeats),
    [seatMapData, selectedSeats],
  );
  const exceedsCapacity = selectedCapacity > MAX_CAPACITY_PER_BOOKING;
  const parsedHoldMinutes = Number(seatMapData?.ThoiGianGiuGhePhut);
  const holdDurationMinutes = Number.isFinite(parsedHoldMinutes) && parsedHoldMinutes > 0
    ? parsedHoldMinutes
    : Math.round(DEFAULT_HOLD_SECONDS / 60);

  useEffect(() => {
    if (!showtimeId) return undefined;

    const abortController = new AbortController();
    const loadSeats = async () => {
      setIsLoading(true);
      setLoadError('');
      try {
        const result = await getSeatMap(showtimeId, abortController.signal);
        setSeatMapData(result);
        if (lastShowtimeId.current !== showtimeId) {
          setSelectedSeats([]);
          lastShowtimeId.current = showtimeId;
        } else {
          setSelectedSeats((current) => filterSelectableSeats(current, result));
        }
      } catch (error) {
        if (abortController.signal.aborted) return;
        const message = error?.message || 'Không thể tải sơ đồ ghế của suất chiếu này.';
        setSeatMapData(null);
        setLoadError(message);
        toast.error('Không thể tải sơ đồ ghế của suất chiếu này.');
        console.error('Error fetching seat map:', error);
      } finally {
        if (!abortController.signal.aborted) setIsLoading(false);
      }
    };
    loadSeats();
    return () => abortController.abort();
  }, [reloadRequest, shouldReloadSeatMap, showtimeId]);

  const handleSeatsUpdated = useCallback((payload) => {
    const updatedSeats = payload?.seats;
    if (!Array.isArray(updatedSeats) || updatedSeats.length === 0) return;

    setSeatMapData((current) => applySeatStatusDelta(current, updatedSeats));
    if (isHoldingRef.current) return;

    const { remainingSeats, removedSeats } = splitConflictingSelectedSeats(selectedSeatsRef.current, updatedSeats);
    if (removedSeats.length > 0) {
      setSelectedSeats(remainingSeats);
      const labels = removedSeats.map((item) => item.TenGhe).join(', ');
      toast.error(`Ghế ${labels} vừa được người khác giữ, đặt hoặc chuyển sang bảo trì.`);
    }
  }, []);

  const handleSocketReconnect = useCallback(() => {
    setReloadRequest((value) => value + 1);
  }, []);

  const { connectionState } = useShowtimeSeatRealtime(showtimeId, {
    onSeatsUpdated: handleSeatsUpdated,
    onReconnect: handleSocketReconnect,
  });

  const handleSeatClick = useCallback((seat) => {
    if (seat?.TrangThai !== 'TRONG' || !seat?.MaGheSuatChieu) return;
    const current = selectedSeatsRef.current;
    const alreadySelected = current.some((item) => item.MaGheSuatChieu === seat.MaGheSuatChieu);
    if (alreadySelected) {
      setSelectedSeats(current.filter((item) => item.MaGheSuatChieu !== seat.MaGheSuatChieu));
      return;
    }

    const capacityCheck = canAddSeatWithinCapacity(current, seat, MAX_CAPACITY_PER_BOOKING);
    if (!capacityCheck.allowed) {
      toast.error(capacityCheck.message);
      return;
    }
    setSelectedSeats([...current, seat]);
  }, []);

  const handleRemoveSeat = useCallback((seatId) => {
    setSelectedSeats((current) => current.filter((item) => item.MaGheSuatChieu !== seatId));
  }, []);

  const handleClearSeats = useCallback(() => {
    setSelectedSeats([]);
  }, []);

  const handleWebGLUnavailable = useCallback(() => {
    setWebglUnavailable(true);
    setViewMode('2d');
    toast.error('Trình duyệt không hỗ trợ WebGL, đã chuyển sang sơ đồ 2D.');
  }, []);

  const handleConfirm = async () => {
    if (!selectedSeats.length) return;
    if (exceedsCapacity) {
      toast.error(`Mỗi lần đặt chỉ được chọn tối đa ${MAX_CAPACITY_PER_BOOKING} chỗ ngồi (ghế đôi tính 2 chỗ).`);
      return;
    }
    if (!gapValidation.isValid) {
      toast.error(gapValidation.message);
      return;
    }
    if (!localStorage.getItem('accessToken')) {
      toast.error('Vui lòng đăng nhập tài khoản khách hàng để thực hiện đặt vé!');
      navigate('/login', { state: { from: `/movie/${currentSlot?.MaPhim}` } });
      return;
    }
    if (!showtimeId) return toast.error('Không tìm thấy thông tin suất chiếu.');
    try {
      isHoldingRef.current = true;
      setIsHolding(true);
      const seatIds = selectedSeats.map((seat) => seat.MaGheSuatChieu);
      const holdResult = await holdSeats(showtimeId, seatIds);
      const holdExpiresAt =
        holdResult?.ThoiGianHetHan
        || holdResult?.DanhSachGhe?.[0]?.ThoiGianGiuGhe
        || null;
      onConfirmBooking(selectedSeats, totalAmount, seatIds, showtimeId, holdExpiresAt);
    } catch (error) {
      if (error.response?.status === 401) {
        toast.error('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
        navigate('/login', { state: { from: `/movie/${currentSlot?.MaPhim}` } });
      } else if (error.response?.status === 403) toast.error('Tài khoản không có quyền giữ ghế');
      else toast.error(error.response?.data?.message || error.message || 'Giữ ghế thất bại, vui lòng chọn ghế khác.');
      try {
        const refreshed = await getSeatMap(showtimeId);
        setSeatMapData(refreshed);
        setSelectedSeats((current) => filterSelectableSeats(current, refreshed));
      } catch (reloadError) { console.error('Error reloading seat map:', reloadError); }
    } finally {
      isHoldingRef.current = false;
      setIsHolding(false);
    }
  };

  return (
    <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-[210px_minmax(0,1fr)]">
      <aside className="flex flex-col rounded-2xl bg-white p-3.5 text-left shadow-sm ring-1 ring-black/5 lg:sticky lg:top-24 lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto">
        <button onClick={onBack} className="mb-3 flex items-center gap-1 text-xs font-semibold text-neutral-500 transition-colors hover:text-neutral-950"><ChevronLeft size={15} /> Quay lại chi tiết</button>
        <div className="mb-3 rounded-xl bg-red-50 px-3 py-2.5 text-xs font-semibold text-neutral-600">
          <div className="flex items-center gap-2">
            <Clock size={15} className="shrink-0 text-(--client-primary)" />
            <span className="flex-1">Giữ ghế</span>
            <strong className="rounded-full bg-white px-2 py-0.5 text-[10px] text-(--client-primary)">{showLoading && !seatMapData ? '…' : `${holdDurationMinutes} phút`}</strong>
          </div>
          <p className="mt-1 pl-6 text-[10px] font-medium text-neutral-500">Bắt đầu đếm khi bấm Tiếp tục</p>
        </div>
        <p className="mb-2 text-[10px] font-bold uppercase tracking-[.14em] text-neutral-500">Chọn suất chiếu</p>
        <div className="min-h-0 space-y-2 overflow-y-auto pr-1">
          {availableSlots.map((slot, index) => (
            <button key={slot.MaSuatChieu || slot.showId || index} onClick={() => setSelectedSlotIndex(index)} className={`flex w-full items-center gap-2.5 rounded-xl px-4 py-3 text-sm font-bold transition-all duration-300 ease-[cubic-bezier(.32,.72,0,1)] ${index === selectedSlotIndex ? 'bg-(--client-primary) text-white shadow-[0_8px_20px_rgba(215,25,32,.18)]' : 'bg-neutral-50 text-neutral-600 hover:bg-red-50 hover:text-(--client-primary)'}`}>
              <Clock size={15} /> {formatTime(slot.time || slot.GioChieu)}
            </button>
          ))}
        </div>
      </aside>

      <section className="flex flex-col rounded-[26px] bg-white px-3 pt-3 shadow-[0_18px_55px_rgba(23,23,23,.08)] ring-1 ring-black/5 lg:px-4 lg:pt-4">
        <div className="flex shrink-0 flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[9px] font-bold uppercase tracking-[.2em] text-(--client-primary)">Bước 02</span>
              {showtimeId && (
                <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${connectionState === 'connected' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
                  <span className={`size-1.5 rounded-full ${connectionState === 'connected' ? 'bg-emerald-500' : 'bg-amber-500 animate-pulse'}`} />
                  {connectionState === 'connected' ? 'Trực tiếp' : 'Đang đồng bộ…'}
                </span>
              )}
            </div>
            <h1 className="text-xl font-extrabold tracking-tight text-neutral-950">Chọn ghế ngồi</h1>
          </div>
          <div className="flex items-center gap-3">
            <div className="inline-flex items-center rounded-full border border-neutral-200 bg-neutral-50 p-0.5" role="group" aria-label="Chế độ xem sơ đồ ghế">
              <button
                type="button"
                disabled={webglUnavailable}
                onClick={() => setViewMode('3d')}
                aria-pressed={viewMode === '3d' && !webglUnavailable}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold transition ${viewMode === '3d' && !webglUnavailable ? 'bg-(--client-primary) text-white shadow-xs' : 'text-neutral-600 hover:text-neutral-950 disabled:cursor-not-allowed disabled:opacity-40'}`}
              >
                <Box size={13} /> 3D
              </button>
              <button
                type="button"
                onClick={() => setViewMode('2d')}
                aria-pressed={viewMode === '2d' || webglUnavailable}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold transition ${viewMode === '2d' || webglUnavailable ? 'bg-(--client-primary) text-white shadow-xs' : 'text-neutral-600 hover:text-neutral-950'}`}
              >
                <Grid2x2 size={13} /> 2D
              </button>
            </div>
            <div className="text-right text-xs text-neutral-500"><strong className="block text-sm text-neutral-950">{formatTime(currentSlot?.GioChieu || currentSlot?.time)}</strong>{seatMapData?.SoDoGhe && <span>{seatMapData.SoDoGhe.TongHang} hàng · {seatMapData.SoDoGhe.TongCot} cột</span>}</div>
          </div>
        </div>
        <SeatLegend className="shrink-0 border-b border-neutral-100 py-2" />
        <div className={`flex flex-col py-3 ${viewMode === '3d' && !webglUnavailable ? 'h-[clamp(440px,64dvh,640px)] min-h-[440px] overflow-hidden' : 'min-h-[380px] overflow-x-auto custom-scrollbar'}`}>
          {showLoading ? (
            <div className="grid h-full min-h-48 place-items-center text-center"><div><span className="mx-auto block size-8 animate-spin rounded-full border-2 border-red-100 border-t-(--client-primary)" /><p className="mt-3 text-xs font-semibold text-neutral-500">Đang tải sơ đồ ghế…</p></div></div>
          ) : effectiveLoadError ? (
            <div className="grid h-full min-h-48 place-items-center px-4 text-center">
              <div>
                <p className="text-sm font-bold text-neutral-900">Không thể tải sơ đồ ghế</p>
                <p className="mt-1 max-w-md text-xs text-neutral-500">{effectiveLoadError}</p>
                {showtimeId && <button type="button" onClick={() => setReloadRequest((value) => value + 1)} className="mt-4 rounded-full border border-red-200 px-4 py-2 text-xs font-bold text-(--client-primary) transition-colors hover:bg-red-50">Thử lại</button>}
              </div>
            </div>
          ) : viewMode === '3d' && !webglUnavailable ? (
            <Suspense fallback={<div className="grid h-full min-h-48 place-items-center text-center"><div><span className="mx-auto block size-8 animate-spin rounded-full border-2 border-red-100 border-t-(--client-primary)" /><p className="mt-3 text-xs font-semibold text-neutral-500">Đang khởi tạo sơ đồ 3D…</p></div></div>}>
              <SeatMap3D
                data={seatMapData}
                selectedSeats={selectedSeats}
                moviePoster={movie?.backdrop_path || movie?.poster_path || movie?.HinhAnh || ''}
                onSeatClick={handleSeatClick}
                onWebGLUnavailable={handleWebGLUnavailable}
              />
            </Suspense>
          ) : (
            <div className="mx-auto flex min-h-full w-fit min-w-full items-center justify-center">
              <div className="relative overflow-hidden rounded-[26px] bg-[linear-gradient(180deg,#fff_0%,#f8fafc_100%)] px-3 pb-5 pt-14 ring-1 ring-slate-200/80 shadow-[inset_0_1px_0_white,0_18px_45px_rgba(15,23,42,.08)] sm:px-8">
                <div className="absolute inset-x-8 top-5 flex items-center gap-3" aria-label="Vị trí màn hình">
                  <span className="h-px flex-1 bg-gradient-to-r from-transparent to-red-200" />
                  <div className="flex items-center gap-2 rounded-full bg-red-50 px-4 py-2 text-[9px] font-black uppercase tracking-[.18em] text-(--client-primary)"><MonitorPlay size={14} /> Màn hình</div>
                  <span className="h-px flex-1 bg-gradient-to-l from-transparent to-red-200" />
                </div>
                <SeatMap data={seatMapData} selectedSeats={selectedSeats} invalidSeatKeys={gapValidation.invalidSeatKeys} onSeatClick={handleSeatClick} />
              </div>
            </div>
          )}
        </div>
        <div className="sticky bottom-0 z-20 -mx-3 rounded-b-[26px] border-t border-neutral-100 bg-white/95 px-3 pb-3 pt-2.5 shadow-[0_-10px_28px_rgba(23,23,23,0.08)] backdrop-blur-md lg:-mx-4 lg:px-4 lg:pb-4">
          {!gapValidation.isValid && (
            <div role="alert" className="absolute inset-x-3 bottom-full mb-2 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/95 px-3 py-2 text-xs text-amber-800 shadow-[0_8px_24px_rgba(23,23,23,0.12)] backdrop-blur-sm lg:inset-x-4">
              <AlertTriangle size={15} className="mt-0.5 shrink-0 text-amber-600" />
              <div className="min-w-0">
                <strong className="font-bold">{gapValidation.message}</strong>
                <span className="ml-1 font-medium text-amber-700">Vui lòng chọn thêm hoặc bỏ bớt ghế để không để trống 1 ghế lẻ.</span>
              </div>
            </div>
          )}
          <div className="grid items-center gap-3 sm:grid-cols-[1fr_auto]">
            <div className="grid min-w-0 grid-cols-1 gap-3 text-xs sm:grid-cols-[auto_minmax(0,1fr)_auto]">
              <div><span className="block text-[9px] font-bold uppercase tracking-wider text-neutral-400">Suất chiếu</span><strong className="text-neutral-950">{formatTime(currentSlot?.GioChieu || currentSlot?.time)}</strong></div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="block text-[9px] font-bold uppercase tracking-wider text-neutral-400">Ghế đã chọn ({selectedCapacity}/{MAX_CAPACITY_PER_BOOKING} người)</span>
                  {selectedSeats.length > 1 && (
                    <button type="button" onClick={handleClearSeats} className="text-[10px] font-semibold text-neutral-500 underline-offset-2 hover:text-(--client-primary) hover:underline">Bỏ chọn tất cả</button>
                  )}
                </div>
                {selectedSeats.length ? (
                  <div className="mt-1 flex max-h-14 flex-wrap items-center gap-1.5 overflow-y-auto pr-1">
                    {selectedSeats.map((seat) => (
                      <button
                        key={seat.MaGheSuatChieu}
                        type="button"
                        onClick={() => handleRemoveSeat(seat.MaGheSuatChieu)}
                        title={`Hủy chọn ghế ${seat.TenGhe}`}
                        aria-label={`Hủy chọn ghế ${seat.TenGhe}`}
                        className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-bold text-(--client-primary) transition hover:bg-(--client-primary) hover:text-white"
                      >
                        <span>{seat.TenGhe}</span>
                        <X size={11} />
                      </button>
                    ))}
                  </div>
                ) : (
                  <strong className="block text-neutral-950">Chưa chọn</strong>
                )}
              </div>
              <div><span className="block text-[9px] font-bold uppercase tracking-wider text-neutral-400">Tổng tiền</span><strong className="text-(--client-primary)">{formatVND(totalAmount)}</strong></div>
            </div>
            <button disabled={!selectedSeats.length || isHolding || !gapValidation.isValid || exceedsCapacity} onClick={handleConfirm} className="group flex h-11 items-center justify-center gap-3 rounded-full bg-(--client-primary) pl-5 pr-2 text-xs font-bold text-white transition-all duration-500 ease-[cubic-bezier(.32,.72,0,1)] enabled:hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-40">
              {isHolding ? 'Đang giữ ghế…' : `Tiếp tục (${selectedCapacity})`}<span className="grid size-7 place-items-center rounded-full bg-white/15 transition-transform duration-500 group-hover:translate-x-0.5"><ChevronRight size={15} /></span>
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};

export default SeatSelection;
