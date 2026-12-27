import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Banknote, Clock3, QrCode, RefreshCw, TicketCheck, UserRound } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import AdminLayout from '../../components/Admin/Layout/AdminLayout';
import CounterReceipt from '../../components/Admin/CounterReceipt';
import AdminButton from '../../components/Admin/Common/AdminButton';
import AdminPageHeader from '../../components/Admin/Common/AdminPageHeader';
import { AdminErrorState, AdminLoadingSkeleton } from '../../components/Admin/Common/AdminState';
import { CinemaSeat, SeatLegend } from '../../components/Seats/SeatVisuals';
import showtimeService from '../../services/admin/showtimeService';
import { createCounterSale, getCounterPayosStatus, recreateCounterPayosLink } from '../../services/admin/counterSaleService';
import { formatVND } from '../../utils/formatHelper';
import { formatShowtimeTime } from '../../utils/showtimeHelper';
import { getErrorMessage, showError, showSuccess, showWarning } from '../../utils/toastHelper';
import { getPaymentGateways } from '../../api/paymentApi';

const paymentMethods = [
  { id: 'TIEN_MAT', label: 'Tiền mặt', description: 'Xác nhận sau khi đã nhận đủ tiền', icon: Banknote },
  { id: 'PAYOS', label: 'Chuyển khoản QR', description: 'Khách quét mã PayOS ngay tại quầy', icon: QrCode },
];

const counterSeatLegend = [
  { label: 'Còn trống', typeName: 'Thường' },
  { label: 'Đang chọn', typeName: 'Thường', selected: true },
  { label: 'Đã đặt', typeName: 'Thường', state: 'sold' },
  { label: 'Đang giữ', typeName: 'Thường', state: 'held' },
  { label: 'Bảo trì', typeName: 'Thường', state: 'locked' },
  { label: 'Ghế VIP', typeName: 'VIP' },
  { label: 'Ghế đôi', typeName: 'Sweetbox' },
];

const getSeatState = (seat) => {
  if (seat.TrangThai === 1 || seat.RawTrangThai === 'DA_DAT') return 'sold';
  if (seat.TrangThai === 2 || seat.RawTrangThai === 'DANG_GIU') return 'held';
  if (seat.TrangThai === 3 || seat.KhaDung !== 1 || seat.RawTrangThai === 'BAO_TRI') return 'locked';
  return 'available';
};

const isSeatSelectable = (seat) => (
  seat.RawTrangThai === 'TRONG' && seat.KhaDung === 1 && seat.TrangThai === 0 && Boolean(seat.MaGheSuatChieu)
);

const bookingStatusLabels = {
  HET_HAN: 'Hết hạn giữ ghế',
  DA_HUY: 'Đã hủy',
  CHO_HOAN_TIEN: 'Chờ duyệt hoàn tiền',
};

const isFutureShowtime = (showtime) => {
  if (!showtime?.NgayChieu || !showtime?.GioChieu) return false;
  const datePart = String(showtime.NgayChieu).substring(0, 10);
  const rawTime = String(showtime.GioChieu).trim();
  const timePart = /^\d{2}:\d{2}$/.test(rawTime) ? `${rawTime}:00` : rawTime.substring(0, 8);
  const start = new Date(`${datePart}T${timePart}+07:00`);
  return !Number.isNaN(start.getTime()) && start > new Date();
};

const CounterSales = () => {
  const [showtimes, setShowtimes] = useState([]);
  const [selectedShowtimeId, setSelectedShowtimeId] = useState('');
  const [seats, setSeats] = useState([]);
  const [selectedSeatIds, setSelectedSeatIds] = useState([]);
  const [paymentMethod, setPaymentMethod] = useState('TIEN_MAT');
  const [guest, setGuest] = useState({ name: '', phone: '' });
  const [loading, setLoading] = useState(true);
  const [seatLoading, setSeatLoading] = useState(false);
  const [error, setError] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [isRecreating, setIsRecreating] = useState(false);
  const [result, setResult] = useState(null);
  const [payosAvailable, setPayosAvailable] = useState(false);
  const loadSeqRef = useRef(0);
  const seatRequestSeqRef = useRef(0);
  const activeShowtimeIdRef = useRef('');
  const seatsRef = useRef([]);
  const selectedSeatIdsRef = useRef([]);
  const resultRef = useRef(null);
  const issuedTicket = useRef(null);
  const isSubmittingRef = useRef(false);
  const isRecreatingRef = useRef(false);

  useEffect(() => {
    activeShowtimeIdRef.current = selectedShowtimeId;
  }, [selectedShowtimeId]);

  useEffect(() => {
    seatsRef.current = seats;
  }, [seats]);

  useEffect(() => {
    selectedSeatIdsRef.current = selectedSeatIds;
  }, [selectedSeatIds]);

  useEffect(() => {
    resultRef.current = result;
  }, [result]);

  useEffect(() => {
    if (result?.TrangThai === 'DA_THANH_TOAN') {
      issuedTicket.current?.focus({ preventScroll: true });
      issuedTicket.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [result?.MaPhieuDat, result?.TrangThai]);

  const loadSeats = useCallback(async (showtimeId) => {
    if (!showtimeId) return;
    const requestSeq = ++seatRequestSeqRef.current;
    setSeatLoading(true);
    try {
      const seatItems = await showtimeService.getShowtimeSeats(showtimeId);
      if (requestSeq !== seatRequestSeqRef.current || showtimeId !== activeShowtimeIdRef.current) return;
      const selectableIds = new Set(
        seatItems.filter(isSeatSelectable).map((seat) => seat.MaGheSuatChieu)
      );
      const prevSelectedIds = selectedSeatIdsRef.current;
      const nextSelectedIds = prevSelectedIds.filter((id) => selectableIds.has(id));
      const removedIds = prevSelectedIds.filter((id) => !selectableIds.has(id));
      if (removedIds.length > 0) {
        const labelById = new Map(
          [...seatsRef.current, ...seatItems]
            .filter((seat) => seat.MaGheSuatChieu)
            .map((seat) => [seat.MaGheSuatChieu, seat.TenGhe || seat.MaGheSuatChieu])
        );
        const removedLabels = removedIds.map((id) => labelById.get(id) || id);
        showWarning(`Đã bỏ chọn ghế không còn khả dụng: ${removedLabels.join(', ')}`);
      }
      seatsRef.current = seatItems;
      selectedSeatIdsRef.current = nextSelectedIds;
      setSeats(seatItems);
      setSelectedSeatIds(nextSelectedIds);
    } catch (requestError) {
      if (requestSeq !== seatRequestSeqRef.current || showtimeId !== activeShowtimeIdRef.current) return;
      showError(getErrorMessage(requestError, 'Không thể tải sơ đồ ghế'));
      seatsRef.current = [];
      selectedSeatIdsRef.current = [];
      setSeats([]);
      setSelectedSeatIds([]);
    } finally {
      if (requestSeq === seatRequestSeqRef.current) setSeatLoading(false);
    }
  }, []);

  const load = async () => {
    if (isSubmittingRef.current || isRecreatingRef.current) return;
    const reqSeq = ++loadSeqRef.current;
    setLoading(true);
    setError(false);
    try {
      const [showtimeItems, gateways] = await Promise.all([showtimeService.getShowtimes(), getPaymentGateways()]);
      if (reqSeq !== loadSeqRef.current) return;
      const items = showtimeItems.filter((showtime) => showtime.KhaDung === 1 && isFutureShowtime(showtime));
      setPayosAvailable(gateways.some((gateway) => gateway.provider === 'PAYOS' && gateway.available));
      setShowtimes(items);
      const currentId = activeShowtimeIdRef.current;
      const nextId = items.some((item) => item.MaSuatChieu === currentId)
        ? currentId
        : (items[0]?.MaSuatChieu || '');
      const switchedShowtime = nextId !== currentId;
      activeShowtimeIdRef.current = nextId;
      setSelectedShowtimeId(nextId);
      if (switchedShowtime) {
        selectedSeatIdsRef.current = [];
        setSelectedSeatIds([]);
        setResult((current) => {
          const next = current?.TrangThai === 'CHO_THANH_TOAN' || current?.TrangThai === 'LATE_PAYMENT'
            ? current
            : null;
          resultRef.current = next;
          return next;
        });
      }
      if (nextId) {
        await loadSeats(nextId);
      } else {
        seatsRef.current = [];
        selectedSeatIdsRef.current = [];
        setSeats([]);
        setSelectedSeatIds([]);
      }
    } catch {
      if (reqSeq === loadSeqRef.current) setError(true);
    } finally {
      if (reqSeq === loadSeqRef.current) setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    const initSeq = ++loadSeqRef.current;
    const loadInitialData = async () => {
      try {
        const [showtimeItems, gateways] = await Promise.all([showtimeService.getShowtimes(), getPaymentGateways()]);
        if (!active || initSeq !== loadSeqRef.current) return;
        const items = showtimeItems.filter((showtime) => showtime.KhaDung === 1 && isFutureShowtime(showtime));
        setShowtimes(items);
        setPayosAvailable(gateways.some((gateway) => gateway.provider === 'PAYOS' && gateway.available));
        const firstId = items[0]?.MaSuatChieu || '';
        activeShowtimeIdRef.current = firstId;
        setSelectedShowtimeId(firstId);
        if (firstId) {
          await loadSeats(firstId);
        } else {
          seatsRef.current = [];
          selectedSeatIdsRef.current = [];
          setSeats([]);
          setSelectedSeatIds([]);
        }
      } catch {
        if (active && initSeq === loadSeqRef.current) setError(true);
      } finally {
        if (active && initSeq === loadSeqRef.current) setLoading(false);
      }
    };
    loadInitialData();
    return () => { active = false; };
  }, [loadSeats]);

  useEffect(() => {
    const transactionId = result?.payment?.maGiaoDich;
    if (!transactionId || result?.TrangThai !== 'CHO_THANH_TOAN') return undefined;

    let active = true;
    let checking = false;
    const timer = window.setInterval(async () => {
      if (checking || isRecreatingRef.current) return;
      checking = true;
      try {
        const status = await getCounterPayosStatus(transactionId);
        if (!active || isRecreatingRef.current) return;
        const targetShowtimeId = activeShowtimeIdRef.current;
        if (status.trangThaiGiaoDich === 'THANH_CONG') {
          window.clearInterval(timer);
          const bookingStatus = status.trangThaiPhieuDatVe;
          if (!bookingStatus || bookingStatus === 'DA_THANH_TOAN') {
            setResult((current) => {
              if (!current || current.payment?.maGiaoDich !== transactionId || current.TrangThai !== 'CHO_THANH_TOAN') {
                return current;
              }
              const next = { ...current, TrangThai: 'DA_THANH_TOAN', QRPayload: `QR_${status.maPhieuDat}` };
              resultRef.current = next;
              return next;
            });
            showSuccess('Đã nhận chuyển khoản và phát hành vé');
          } else {
            setResult((current) => {
              if (!current || current.payment?.maGiaoDich !== transactionId || current.TrangThai !== 'CHO_THANH_TOAN') {
                return current;
              }
              const next = { ...current, TrangThai: 'LATE_PAYMENT', bookingStatus, maGiaoDich: transactionId };
              resultRef.current = next;
              return next;
            });
            showWarning('Đã nhận chuyển khoản sau khi hết hạn giữ ghế. Hệ thống đã tạo yêu cầu hoàn tiền.');
          }
          if (targetShowtimeId === activeShowtimeIdRef.current) await loadSeats(targetShowtimeId);
        } else if (status.trangThaiGiaoDich === 'THAT_BAI') {
          window.clearInterval(timer);
          if (status.trangThaiPhieuDatVe === 'CHO_THANH_TOAN') {
            showWarning('Mã QR PayOS hiện tại không còn hiệu lực. Bạn có thể bấm "Tạo lại mã QR PayOS".');
            return;
          }
          setResult((current) => {
            if (!current || current.payment?.maGiaoDich !== transactionId || current.TrangThai !== 'CHO_THANH_TOAN') {
              return current;
            }
            const next = { ...current, TrangThai: 'DA_HUY' };
            resultRef.current = next;
            return next;
          });
          showError('Giao dịch chuyển khoản không thành công');
          if (targetShowtimeId === activeShowtimeIdRef.current) await loadSeats(targetShowtimeId);
        } else if (status.trangThaiGiaoDich === 'DA_HOAN_TIEN') {
          window.clearInterval(timer);
          setResult((current) => {
            if (!current || current.payment?.maGiaoDich !== transactionId || current.TrangThai !== 'CHO_THANH_TOAN') {
              return current;
            }
            const next = { ...current, TrangThai: 'DA_HOAN_TIEN', maGiaoDich: transactionId };
            resultRef.current = next;
            return next;
          });
          showWarning('Giao dịch đã được hoàn tiền. Vui lòng kiểm tra tại Quản lý giao dịch.');
          if (targetShowtimeId === activeShowtimeIdRef.current) await loadSeats(targetShowtimeId);
        }
      } catch {
        // Keep polling; a transient gateway error must not discard the counter sale.
      } finally {
        checking = false;
      }
    }, 3000);

    return () => { active = false; window.clearInterval(timer); };
  }, [result?.payment?.maGiaoDich, result?.TrangThai, loadSeats]);

  const selectedShowtime = showtimes.find((item) => item.MaSuatChieu === selectedShowtimeId);
  const selectedSeats = useMemo(
    () => seats.filter((seat) => selectedSeatIds.includes(seat.MaGheSuatChieu)),
    [seats, selectedSeatIds],
  );
  const estimatedTotal = selectedSeats.reduce((total, seat) => total + Number(seat.GiaVe || 0), 0);

  const changeShowtime = async (event) => {
    if (isSubmittingRef.current || isRecreatingRef.current) return;
    const nextId = event.target.value;
    activeShowtimeIdRef.current = nextId;
    selectedSeatIdsRef.current = [];
    resultRef.current = null;
    setSelectedShowtimeId(nextId);
    setSelectedSeatIds([]);
    setResult(null);
    await loadSeats(nextId);
  };

  const toggleSeat = (seat) => {
    if (!isSeatSelectable(seat) || submitting || isRecreating || isSubmittingRef.current || isRecreatingRef.current) return;
    setSelectedSeatIds((current) => {
      const next = current.includes(seat.MaGheSuatChieu)
        ? current.filter((id) => id !== seat.MaGheSuatChieu)
        : [...current, seat.MaGheSuatChieu];
      selectedSeatIdsRef.current = next;
      return next;
    });
  };

  const handleRecreatePayos = async () => {
    const targetBookingId = result?.MaPhieuDat;
    const targetShowtimeId = selectedShowtimeId;
    if (!targetBookingId || result?.TrangThai !== 'CHO_THANH_TOAN' || isRecreating || isRecreatingRef.current) return;
    if (!payosAvailable) {
      showError('PayOS chưa được cấu hình trên máy chủ');
      return;
    }

    isRecreatingRef.current = true;
    setIsRecreating(true);
    try {
      const data = await recreateCounterPayosLink(targetBookingId);
      const nextPayment = data?.payment ?? data;
      if (!nextPayment?.maGiaoDich) {
        throw new Error('Phản hồi tạo lại mã QR PayOS không hợp lệ');
      }
      const current = resultRef.current;
      if (current && current.MaPhieuDat === targetBookingId && current.TrangThai === 'CHO_THANH_TOAN') {
        resultRef.current = { ...current, payment: nextPayment };
        setResult((prev) => (
          prev && prev.MaPhieuDat === targetBookingId && prev.TrangThai === 'CHO_THANH_TOAN'
            ? { ...prev, payment: nextPayment }
            : prev
        ));
        showSuccess('Đã tạo lại mã QR PayOS mới');
      }
    } catch (requestError) {
      showError(getErrorMessage(requestError, 'Không thể tạo lại mã QR PayOS'));
      if (targetShowtimeId === activeShowtimeIdRef.current) {
        await loadSeats(targetShowtimeId);
      }
    } finally {
      isRecreatingRef.current = false;
      setIsRecreating(false);
    }
  };

  const submit = async () => {
    if (isSubmittingRef.current || isRecreatingRef.current) return;
    const targetShowtimeId = selectedShowtimeId;
    const targetSeatIds = selectedSeatIdsRef.current;
    if (!targetShowtimeId || targetSeatIds.length === 0) {
      showError('Vui lòng chọn suất chiếu và ít nhất một ghế');
      return;
    }
    if (paymentMethod === 'PAYOS' && !payosAvailable) {
      showError('PayOS chưa được cấu hình trên máy chủ');
      return;
    }
    if (guest.phone && !/^0\d{9}$/.test(guest.phone)) {
      showError('Số điện thoại phải gồm 10 chữ số và bắt đầu bằng 0');
      return;
    }

    isSubmittingRef.current = true;
    setSubmitting(true);
    try {
      const data = await createCounterSale({
        MaSuatChieu: targetShowtimeId,
        DanhSachMaGheSuatChieu: targetSeatIds,
        PhuongThucThanhToan: paymentMethod,
        ...(guest.name.trim() && { TenKhachHang: guest.name.trim() }),
        ...(guest.phone.trim() && { SoDienThoai: guest.phone.trim() }),
      });
      resultRef.current = data;
      setResult(data);
      selectedSeatIdsRef.current = [];
      setSelectedSeatIds([]);
      if (data.TrangThai === 'DA_THANH_TOAN') {
        showSuccess('Bán vé tại quầy thành công');
      }
      if (targetShowtimeId === activeShowtimeIdRef.current) {
        await loadSeats(targetShowtimeId);
      }
    } catch (requestError) {
      showError(getErrorMessage(requestError, 'Không thể bán vé tại quầy'));
      if (targetShowtimeId === activeShowtimeIdRef.current) {
        await loadSeats(targetShowtimeId);
      }
    } finally {
      isSubmittingRef.current = false;
      setSubmitting(false);
    }
  };

  if (loading) return <AdminLayout><AdminLoadingSkeleton rows={6} /></AdminLayout>;
  if (error) return <AdminLayout><AdminErrorState onRetry={load} /></AdminLayout>;

  return (
    <AdminLayout>
      <AdminPageHeader title="Bán vé tại quầy" subtitle="Bán vé cho khách vãng lai bằng tiền mặt hoặc chuyển khoản QR." action={<AdminButton variant="outline" icon={RefreshCw} onClick={load} disabled={isRecreating || submitting}>Làm mới</AdminButton>} />

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.35fr)_380px]">
        <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-black/5">
          <label className="mb-5 block text-sm font-bold text-neutral-800">
            Suất chiếu
            <select value={selectedShowtimeId} onChange={changeShowtime} disabled={isRecreating || submitting} className="mt-2 w-full rounded-xl border border-neutral-200 bg-white px-4 py-3 text-sm font-semibold outline-none focus:border-(--admin-brand) disabled:cursor-not-allowed disabled:opacity-60">
              {showtimes.map((showtime) => <option key={showtime.MaSuatChieu} value={showtime.MaSuatChieu}>{showtime.TenPhim} · {formatShowtimeTime(showtime.GioChieu)} · {showtime.TenPhong}</option>)}
            </select>
          </label>

          <SeatLegend className="mb-4 border-y border-neutral-100 py-3" items={counterSeatLegend} />
          {seatLoading ? <AdminLoadingSkeleton rows={4} /> : seats.length === 0 ? <p className="py-14 text-center text-sm text-neutral-500">Suất chiếu chưa có ghế khả dụng.</p> : (
            <div className="overflow-auto rounded-2xl bg-neutral-50 p-5">
              <div className="mx-auto mb-8 max-w-lg border-b-2 border-neutral-300 pb-2 text-center text-[10px] font-bold uppercase tracking-widest text-(--admin-text-secondary)">Màn hình</div>
              <div className="mx-auto flex max-w-3xl flex-wrap justify-center gap-3">
                {seats.map((seat) => {
                  const seatState = getSeatState(seat);
                  return (
                    <CinemaSeat
                      key={seat.MaGheSuatChieu || seat.MaGhe}
                      label={seat.TenGhe}
                      typeName={seat.TenLoaiGhe}
                      state={seatState}
                      selected={Boolean(seat.MaGheSuatChieu) && selectedSeatIds.includes(seat.MaGheSuatChieu)}
                      disabled={!isSeatSelectable(seat)}
                      title={seatState === 'locked' ? 'Ghế đang bảo trì hoặc bị khóa' : undefined}
                      onClick={() => toggleSeat(seat)}
                    />
                  );
                })}
              </div>
            </div>
          )}
        </section>

        <aside className="space-y-5 xl:sticky xl:top-6">
          <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-black/5">
            <div className="mb-4 flex items-center gap-3"><UserRound className="text-(--admin-brand)" size={20} /><div><h2 className="font-bold text-neutral-950">Khách vãng lai</h2><p className="text-xs text-neutral-500">Thông tin liên hệ không bắt buộc.</p></div></div>
            <div className="space-y-3">
              <input value={guest.name} onChange={(event) => setGuest((current) => ({ ...current, name: event.target.value }))} placeholder="Tên khách hàng" className="w-full rounded-xl border border-neutral-200 px-4 py-3 text-sm outline-none focus:border-(--admin-brand)" />
              <input value={guest.phone} onChange={(event) => setGuest((current) => ({ ...current, phone: event.target.value }))} placeholder="Số điện thoại" inputMode="tel" className="w-full rounded-xl border border-neutral-200 px-4 py-3 text-sm outline-none focus:border-(--admin-brand)" />
            </div>
          </section>

          <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-black/5">
            <h2 className="mb-3 font-bold text-neutral-950">Thanh toán</h2>
            <div className="space-y-2">
              {paymentMethods.map(({ id, label, description, icon: Icon }) => {
                const available = id !== 'PAYOS' || payosAvailable;
                return (
                <button key={id} type="button" disabled={!available} onClick={() => setPaymentMethod(id)} className={`flex w-full items-center gap-3 rounded-xl p-3 text-left ring-1 transition disabled:cursor-not-allowed disabled:opacity-45 ${paymentMethod === id ? 'bg-red-50 ring-red-200' : 'bg-neutral-50 ring-neutral-200 hover:bg-white'}`}>
                  <span className="grid size-10 place-items-center rounded-xl bg-white text-(--admin-brand) ring-1 ring-neutral-100"><Icon size={18} /></span>
                  <span><strong className="block text-sm text-neutral-950">{label}</strong><small className="text-[11px] text-(--admin-text-secondary)">{available ? description : 'PayOS chưa được cấu hình'}</small></span>
                </button>
                );
              })}
            </div>
            <dl className="mt-5 space-y-2 border-t border-neutral-100 pt-4 text-sm">
              <div className="flex justify-between"><dt className="text-neutral-500">Suất</dt><dd className="font-semibold text-neutral-900">{selectedShowtime ? `${formatShowtimeTime(selectedShowtime.GioChieu)} · ${selectedShowtime.TenPhong}` : 'Chưa chọn'}</dd></div>
              <div className="flex justify-between"><dt className="text-neutral-500">Ghế</dt><dd className="max-w-48 text-right font-semibold text-neutral-900">{selectedSeats.map((seat) => seat.TenGhe).join(', ') || 'Chưa chọn'}</dd></div>
              <div className="flex justify-between text-base"><dt className="font-bold text-neutral-900">Tạm tính</dt><dd className="font-black text-(--admin-brand)">{formatVND(estimatedTotal)}</dd></div>
            </dl>
            <AdminButton className="mt-5 w-full justify-center" icon={TicketCheck} onClick={submit} disabled={submitting || isRecreating || selectedSeatIds.length === 0}>{submitting ? 'Đang xử lý…' : paymentMethod === 'TIEN_MAT' ? 'Xác nhận đã nhận tiền' : 'Tạo mã chuyển khoản'}</AdminButton>
          </section>

          {result && (
            <section ref={issuedTicket} tabIndex={-1} aria-label="Kết quả bán vé"
              className="scroll-m-4 rounded-2xl bg-white p-5 text-center shadow-sm ring-1 ring-black/5">
              {result.TrangThai === 'CHO_THANH_TOAN' ? (
                <>
                  <Clock3 className="mx-auto text-amber-500" size={24} />
                  <h2 className="mt-2 font-bold text-neutral-950">Đang chờ chuyển khoản</h2>
                  <p className="mt-1 text-xs text-neutral-500">Hệ thống tự kiểm tra trạng thái mỗi 3 giây.</p>
                  {(result.payment?.qrCode || result.payment?.checkoutUrl) && (
                    <div className="mx-auto mt-4 w-fit rounded-xl bg-white p-3 ring-1 ring-neutral-200">
                      <QRCodeSVG value={result.payment.qrCode || result.payment.checkoutUrl} size={210} />
                    </div>
                  )}
                  <AdminButton
                    variant="outline"
                    icon={RefreshCw}
                    onClick={handleRecreatePayos}
                    disabled={isRecreating || !payosAvailable}
                    className="mt-4 w-full justify-center"
                  >
                    {isRecreating ? 'Đang tạo mã mới…' : 'Tạo lại mã QR PayOS'}
                  </AdminButton>
                </>
              ) : result.TrangThai === 'LATE_PAYMENT' ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-left">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="mt-0.5 shrink-0 text-amber-600" size={20} />
                    <div className="min-w-0">
                      <h2 className="font-bold text-amber-900">Thanh toán trễ — đã tạo yêu cầu hoàn tiền</h2>
                      <p className="mt-1 text-xs leading-relaxed text-amber-800">
                        Đã nhận chuyển khoản sau khi hết hạn giữ ghế ({bookingStatusLabels[result.bookingStatus] || result.bookingStatus}). Hệ thống đã ghi nhận và tạo yêu cầu hoàn tiền, vui lòng kiểm tra tại Quản lý giao dịch.
                      </p>
                      <dl className="mt-3 space-y-1 text-xs text-amber-900">
                        <div className="flex justify-between gap-2">
                          <dt className="text-amber-700">Mã phiếu đặt:</dt>
                          <dd><code className="break-all font-semibold">{result.MaPhieuDat}</code></dd>
                        </div>
                        {result.maGiaoDich && (
                          <div className="flex justify-between gap-2">
                            <dt className="text-amber-700">Mã giao dịch:</dt>
                            <dd><code className="break-all font-semibold">{result.maGiaoDich}</code></dd>
                          </div>
                        )}
                      </dl>
                      <Link
                        to="/admin/transactions"
                        className="mt-4 inline-flex w-full items-center justify-center rounded-xl bg-amber-600 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-amber-700"
                      >
                        Xem Quản lý giao dịch
                      </Link>
                    </div>
                  </div>
                </div>
              ) : result.TrangThai === 'DA_HOAN_TIEN' ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-left">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="mt-0.5 shrink-0 text-amber-600" size={20} />
                    <div className="min-w-0">
                      <h2 className="font-bold text-amber-900">Giao dịch đã được hoàn tiền</h2>
                      <p className="mt-1 text-xs leading-relaxed text-amber-800">
                        Giao dịch PayOS này đã được hoàn tiền. Vui lòng kiểm tra trạng thái tại Quản lý giao dịch.
                      </p>
                      <dl className="mt-3 space-y-1 text-xs text-amber-900">
                        <div className="flex justify-between gap-2">
                          <dt className="text-amber-700">Mã phiếu đặt:</dt>
                          <dd><code className="break-all font-semibold">{result.MaPhieuDat}</code></dd>
                        </div>
                        {result.maGiaoDich && (
                          <div className="flex justify-between gap-2">
                            <dt className="text-amber-700">Mã giao dịch:</dt>
                            <dd><code className="break-all font-semibold">{result.maGiaoDich}</code></dd>
                          </div>
                        )}
                      </dl>
                      <Link
                        to="/admin/transactions"
                        className="mt-4 inline-flex w-full items-center justify-center rounded-xl bg-amber-600 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-amber-700"
                      >
                        Xem Quản lý giao dịch
                      </Link>
                    </div>
                  </div>
                </div>
              ) : result.TrangThai === 'DA_THANH_TOAN' ? (
                <>
                  <TicketCheck className="mx-auto text-emerald-600" size={26} />
                  <h2 className="mt-2 font-bold text-neutral-950">Vé đã được phát hành</h2>
                  <p className="mt-1 text-xs text-neutral-600">Một mã QR dùng cho toàn bộ ghế trong phiếu.</p>
                  <div className="mx-auto mt-4 w-fit max-w-full rounded-xl bg-white p-3 ring-1 ring-neutral-200">
                    <QRCodeSVG value={result.QRPayload} size={210} className="h-auto max-w-full" title="Mã QR vào rạp" />
                  </div>
                  <code className="mt-3 block break-all text-xs text-neutral-600">{result.MaPhieuDat}</code>
                  <div className="mt-4 flex flex-wrap justify-center gap-2">
                    <CounterReceipt key={result.MaPhieuDat} bookingId={result.MaPhieuDat} />
                  </div>
                </>
              ) : <p className="text-sm font-semibold text-red-600">Giao dịch đã kết thúc nhưng chưa phát hành vé.</p>}
            </section>
          )}
        </aside>
      </div>
    </AdminLayout>
  );
};

export default CounterSales;
