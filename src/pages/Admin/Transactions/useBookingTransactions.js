import { useState, useEffect, useRef } from 'react';
import adminService from '../../../services/adminService';
import { getErrorMessage, showSuccess, showError, showInfo, showWarning } from '../../../utils/toastHelper';
import { useClientPagination } from '../../../hooks/useClientPagination';
import { normalizePaymentMethod } from '../../../utils/paymentMethodHelper';
import { getReconcileFeedback } from './adminTransactionHelper';

export default function useBookingTransactions() {
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [reconcilingId, setReconcilingId] = useState(null);
  const submitting = useRef(false);

  // Direct transaction refund states
  const [isRefundModalOpen, setIsRefundModalOpen] = useState(false);
  const [selectedTx, setSelectedTx] = useState(null);
  const [refundReason, setRefundReason] = useState('');

  // Pending booking cancellation states
  const [cancelTarget, setCancelTarget] = useState(null);
  const [isCanceling, setIsCanceling] = useState(false);

  const loadTransactions = async () => {
    setLoading(true);
    setLoadError('');
    try {
      const data = await adminService.getTransactions();
      setTransactions(data);
    } catch (error) {
      console.error('Failed to load transactions:', error);
      setLoadError('Không thể tải giao dịch. Vui lòng thử lại.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timeoutId = window.setTimeout(loadTransactions, 0);
    return () => window.clearTimeout(timeoutId);
  }, []);

  const handleOpenRefund = (tx) => {
    setSelectedTx(tx);
    setRefundReason('');
    setIsRefundModalOpen(true);
  };

  const handleRefundSubmit = async () => {
    if (!selectedTx || !refundReason.trim() || submitting.current) return;
    submitting.current = true;
    setIsSubmitting(true);
    try {
      await adminService.refundTransaction(selectedTx.MaGiaoDich, refundReason.trim(), selectedTx.SoTien);
      await loadTransactions();
      setIsRefundModalOpen(false);
      showSuccess('Đã ghi nhận hoàn tiền và hủy vé trong hệ thống.');
    } catch (error) {
      console.error('Failed to refund transaction:', error);
      showError(getErrorMessage(error, 'Đã xảy ra lỗi khi ghi nhận hoàn tiền.'));
    } finally {
      submitting.current = false;
      setIsSubmitting(false);
    }
  };

  const handleReconcile = async (tx) => {
    if (!tx?.MaGiaoDich || reconcilingId) return;
    setReconcilingId(tx.MaGiaoDich);
    try {
      const result = await adminService.reconcileTransaction(tx.MaGiaoDich);
      const feedback = getReconcileFeedback(result);
      if (feedback.level === 'success') showSuccess(feedback.message);
      else if (feedback.level === 'warning') showWarning(feedback.message);
      else showInfo(feedback.message);
      await loadTransactions();
    } catch (error) {
      console.error('Failed to reconcile transaction:', error);
      showError(getErrorMessage(error, 'Không thể đối soát giao dịch với cổng thanh toán.'));
    } finally {
      setReconcilingId(null);
    }
  };

  const handleOpenCancelPending = (tx) => {
    setCancelTarget(tx);
  };

  const handleCloseCancelPending = () => {
    if (!isCanceling) setCancelTarget(null);
  };

  const handleConfirmCancelPending = async () => {
    if (!cancelTarget?.MaPhieuDatVe || isCanceling) return;
    setIsCanceling(true);
    try {
      await adminService.cancelPendingBooking(cancelTarget.MaPhieuDatVe);
      showSuccess('Đã hủy phiếu đặt vé đang chờ thanh toán và giải phóng ghế.');
      setCancelTarget(null);
      await loadTransactions();
    } catch (error) {
      console.error('Failed to cancel pending booking:', error);
      showError(getErrorMessage(error, 'Không thể hủy phiếu đặt vé chờ thanh toán.'));
    } finally {
      setIsCanceling(false);
    }
  };

  const {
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
  } = useClientPagination(
    transactions,
    ['MaGiaoDich', 'MaPhieuDatVe', 'MaGiaoDichNgoai', 'KhachHang', 'Phim'],
    (t, f) => {
      const matchStatus = !f.status || f.status === 'All' || t.TrangThai === f.status;
      const transactionMethod = normalizePaymentMethod(t.PhuongThucThanhToan || t.PhuongThuc);
      const filterMethod = normalizePaymentMethod(f.method);
      const matchMethod = !f.method || f.method === 'All' || transactionMethod === filterMethod;
      return matchStatus && matchMethod;
    },
  );

  return {
    loading,
    loadError,
    loadTransactions,
    isSubmitting,
    reconcilingId,
    isRefundModalOpen,
    setIsRefundModalOpen,
    selectedTx,
    refundReason,
    setRefundReason,
    cancelTarget,
    isCanceling,
    handleOpenRefund,
    handleRefundSubmit,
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
  };
}
