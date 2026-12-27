import { CreditCard, DollarSign, Landmark, RefreshCw, RotateCcw, XCircle } from 'lucide-react';
import CounterReceipt from '../../../components/Admin/CounterReceipt';
import AdminTable from '../../../components/Admin/Common/AdminTable';
import StatusBadge from '../../../components/Admin/Common/StatusBadge';
import AdminToolbar from '../../../components/Admin/Common/AdminToolbar';
import AdminPagination from '../../../components/Admin/Common/AdminPagination';
import AdminFilterSelect from '../../../components/Admin/Common/AdminFilterSelect';
import ConfirmDialog from '../../../components/common/ConfirmDialog';
import { getPaymentMethodLabel, normalizePaymentMethod } from '../../../utils/paymentMethodHelper';
import { formatPrice } from './formatPrice';
import {
  canCancelPendingBooking,
  canReconcileTransaction,
  canRefundTransaction,
} from '../../../utils/adminTransactionHelper';
import useBookingTransactions from './useBookingTransactions';
import TransactionRefundModal from './TransactionRefundModal';

export default function BookingTransactionsTab() {
  const model = useBookingTransactions();
  const {
    loading,
    loadError,
    loadTransactions,
    reconcilingId,
    cancelTarget,
    isCanceling,
    handleOpenRefund,
    handleReconcile,
    handleOpenCancelPending,
    handleCloseCancelPending,
    handleConfirmCancelPending,
    searchQuery,
    setSearchQuery,
    filters,
    setFilterVal,
    page,
    setPage,
    pageSize,
    setPageSize,
    totalItems,
    paginatedItems,
  } = model;

  const columns = [
    {
      header: 'Khách hàng',
      render: (t) => <span className="font-bold text-slate-200 text-sm">{t.KhachHang}</span>,
    },
    {
      header: 'Nội dung mua vé',
      render: (t) => (
        <div className="flex flex-col max-w-[165px]">
          <span className="font-bold text-slate-300 text-xs truncate" title={t.Phim}>{t.Phim}</span>
          <span className="text-[10px] text-slate-500 font-medium truncate">Ghế: {t.Ghe}</span>
        </div>
      ),
    },
    {
      header: 'Số tiền',
      render: (t) => <span className="font-bold font-mono text-emerald-500 text-sm">{formatPrice(t.SoTien)}</span>,
    },
    {
      header: 'Phương thức',
      render: (t) => {
        const rawMethod = t.PhuongThucThanhToan || t.PhuongThuc;
        if (!rawMethod) return <span className="text-xs text-slate-500">--</span>;
        const normalized = normalizePaymentMethod(rawMethod);
        const label = getPaymentMethodLabel(rawMethod);
        return (
          <div className="flex items-center gap-1.5 text-xs text-slate-400">
            {normalized === 'VNPAY' && <Landmark size={14} className="text-blue-400" />}
            {normalized === 'PAYOS' && <Landmark size={14} className="text-cyan-400" />}
            {normalized === 'MOMO' && <Landmark size={14} className="text-pink-400" />}
            {normalized === 'CARD' && <CreditCard size={14} className="text-amber-400" />}
            {normalized === 'TIEN_MAT' && <DollarSign size={14} className="text-emerald-400" />}
            {normalized === 'CHUYEN_KHOAN' && <CreditCard size={14} className="text-indigo-400" />}
            <span>{label}</span>
          </div>
        );
      },
    },
    {
      header: 'Trạng thái',
      render: (t) => (
        <div className="flex flex-col items-start gap-1">
          <StatusBadge status={t.TrangThai} />
          {t.TrangThaiPhieuDat && (
            <span className="inline-flex items-center gap-1 text-[10px] text-slate-500">
              <span>Vé:</span>
              <StatusBadge status={t.TrangThaiPhieuDat} />
            </span>
          )}
        </div>
      ),
    },
    {
      header: 'Ngày giao dịch',
      render: (t) => {
        if (!t.NgayGiaoDich) return <span className="text-xs text-slate-400 font-mono">--</span>;
        return (
          <div className="flex flex-col text-[11px] text-slate-400 font-mono leading-tight">
            <span>{t.NgayGiaoDich.slice(0, 10)}</span>
            <span className="text-[10px] text-slate-500">{t.NgayGiaoDich.slice(11, 16)}</span>
          </div>
        );
      },
    },
    {
      header: 'Ghi chú',
      render: (t) => <span className="text-xs text-slate-500 truncate max-w-[115px] inline-block" title={t.GhiChu}>{t.GhiChu || '--'}</span>,
    },
    {
      header: 'Hành động',
      className: 'text-right',
      render: (t) => {
        const showReconcile = canReconcileTransaction(t);
        const showRefund = canRefundTransaction(t);
        const showCancelPending = canCancelPendingBooking(t);
        const isReconciling = reconcilingId === t.MaGiaoDich;
        const isBusy = Boolean(reconcilingId) || isCanceling;

        const reprint = t.KenhDat === 'TAI_QUAY' && t.TrangThaiPhieuDat === 'DA_THANH_TOAN' &&
          t.RawTrangThai === 'THANH_CONG' && t.KhaDung && Boolean(t.MaPhieuDatVe);
        if (!showReconcile && !showRefund && !showCancelPending && !reprint) {
          return <span className="text-xs text-slate-600 font-semibold px-2 py-1 select-none">--</span>;
        }

        return (
          <div className="flex justify-end gap-1.5 flex-wrap">
            {reprint && <CounterReceipt key={t.MaPhieuDatVe} bookingId={t.MaPhieuDatVe} reprint disabled={isBusy} />}
            {showReconcile && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => handleReconcile(t)}
                className="px-2.5 py-1.5 bg-blue-500/10 hover:bg-blue-500 text-blue-400 hover:text-white rounded-xl transition-all cursor-pointer flex items-center gap-1.5 border border-blue-500/20 text-xs font-bold disabled:opacity-50 disabled:cursor-not-allowed"
                title="Đối soát trạng thái với cổng thanh toán"
              >
                <RefreshCw size={13} className={isReconciling ? 'animate-spin' : ''} />
                <span>{isReconciling ? 'Đang đối soát' : 'Đối soát'}</span>
              </button>
            )}
            {showRefund && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => handleOpenRefund(t)}
                className="px-2.5 py-1.5 bg-red-500/10 hover:bg-red-500 text-red-500 hover:text-white rounded-xl transition-all cursor-pointer flex items-center gap-1.5 border border-red-500/20 text-xs font-bold disabled:opacity-50 disabled:cursor-not-allowed"
                title="Ghi nhận hoàn tiền trực tiếp & hủy vé"
              >
                <RotateCcw size={13} />
                <span>Hoàn tiền</span>
              </button>
            )}
            {showCancelPending && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => handleOpenCancelPending(t)}
                className="px-2.5 py-1.5 bg-amber-500/10 hover:bg-amber-500 text-amber-500 hover:text-white rounded-xl transition-all cursor-pointer flex items-center gap-1.5 border border-amber-500/20 text-xs font-bold disabled:opacity-50 disabled:cursor-not-allowed"
                title="Hủy phiếu đặt đang chờ thanh toán & giải phóng ghế"
              >
                <XCircle size={13} />
                <span>Hủy phiếu chờ</span>
              </button>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <>
      <AdminToolbar
        searchPlaceholder="Tìm theo mã giao dịch, mã vé, khách hàng, tên phim..."
        searchValue={searchQuery}
        onSearchChange={setSearchQuery}
        filterSlot={
          <>
            <AdminFilterSelect
              aria-label="Lọc giao dịch theo trạng thái"
              value={filters.status || 'All'}
              onChange={(e) => setFilterVal('status', e.target.value)}
            >
              <option value="All">Tất cả trạng thái</option>
              <option value="Pending">Chờ xử lý (Pending)</option>
              <option value="Success">Thành công (Success)</option>
              <option value="Refunded">Đã hoàn tiền (Refunded)</option>
              <option value="Failed">Thất bại (Failed)</option>
            </AdminFilterSelect>

            <AdminFilterSelect
              aria-label="Lọc theo phương thức thanh toán"
              value={filters.method || 'All'}
              onChange={(e) => setFilterVal('method', e.target.value)}
            >
              <option value="All">Phương thức thanh toán</option>
              <option value="PAYOS">PayOS</option>
              <option value="VNPAY">VNPay Sandbox</option>
              <option value="CARD">Thẻ Quốc tế</option>
              <option value="TIEN_MAT">Tiền mặt</option>
              <option value="CHUYEN_KHOAN">Chuyển khoản</option>
              <option value="MOMO">MoMo (cũ)</option>
            </AdminFilterSelect>
          </>
        }
      />

      {loading ? (
        <div className="bg-white/5 border border-white/5 rounded-3xl h-64 animate-pulse" />
      ) : loadError ? (
        <div role="alert" className="p-6"><p>{loadError}</p><button onClick={loadTransactions}>Thử lại</button></div>
      ) : paginatedItems.length === 0 ? (
        <div className="flex flex-col items-center justify-center h-64 text-slate-500 bg-white/[0.02] border border-white/10 rounded-3xl text-sm font-semibold">
          Không tìm thấy dữ liệu phù hợp
        </div>
      ) : (
        <>
          <div className="overflow-x-auto w-full custom-scrollbar">
            <AdminTable columns={columns} data={paginatedItems} rowKey="MaGiaoDich" />
          </div>
          <AdminPagination
            page={page}
            pageSize={pageSize}
            total={totalItems}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
          />
        </>
      )}

      <TransactionRefundModal {...model} />

      <ConfirmDialog
        isOpen={Boolean(cancelTarget)}
        title="Hủy phiếu đặt chờ thanh toán"
        message={cancelTarget ? `Bạn có chắc chắn muốn hủy phiếu đặt của "${cancelTarget.KhachHang}" (${cancelTarget.Phim} · Ghế ${cancelTarget.Ghe}) và giải phóng ghế?` : ''}
        confirmText="Xác nhận hủy"
        cancelText="Quay lại"
        variant="warning"
        isLoading={isCanceling}
        onConfirm={handleConfirmCancelPending}
        onCancel={handleCloseCancelPending}
      />
    </>
  );
}
