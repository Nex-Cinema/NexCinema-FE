import { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import Modal from '../../../components/Admin/Common/Modal';
import AdminButton from '../../../components/Admin/Common/AdminButton';
import FormField from '../../../components/Admin/Common/FormField';
import { formatPrice } from './formatPrice';

const TransactionRefundModalContent = ({
  setIsRefundModalOpen,
  selectedTx,
  refundReason,
  setRefundReason,
  handleRefundSubmit,
  isSubmitting,
}) => {
  const [confirmedManualTransfer, setConfirmedManualTransfer] = useState(false);
  const canSubmit = Boolean(refundReason.trim()) && confirmedManualTransfer && !isSubmitting;

  return (
    <Modal
      isOpen
      onClose={() => setIsRefundModalOpen(false)}
      title="Ghi nhận hoàn tiền trực tiếp?"
      description="Thao tác tài chính không thể hoàn tác sau khi xác nhận."
      disableClose={isSubmitting}
      footer={(
        <>
          <span className="admin-modal-footer-note text-[11px] text-neutral-500">Hệ thống không tự chuyển tiền qua ngân hàng</span>
          <div>
            <AdminButton
              type="button"
              variant="outline"
              disabled={isSubmitting}
              onClick={() => setIsRefundModalOpen(false)}
            >
              Đóng
            </AdminButton>
            <AdminButton
              type="button"
              variant="danger"
              disabled={!canSubmit}
              onClick={handleRefundSubmit}
            >
              {isSubmitting ? 'Đang ghi nhận…' : 'Xác nhận đã hoàn tiền'}
            </AdminButton>
          </div>
        </>
      )}
    >
      <div className="space-y-4">
        <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-xs leading-relaxed text-red-800">
          <AlertTriangle size={18} className="mt-0.5 shrink-0 text-red-600" />
          <p>
            Chỉ xác nhận sau khi đã hoàn tiền thủ công. Hệ thống sẽ ghi nhận kết quả, hủy vé và giải phóng ghế còn thuộc phiếu đặt.
          </p>
        </div>

        <div className="space-y-2.5 rounded-xl border border-neutral-200 bg-neutral-50 p-4 text-xs">
          <div className="flex justify-between gap-3">
            <span className="text-neutral-500">Khách hàng:</span>
            <span className="font-semibold text-neutral-900">{selectedTx?.KhachHang}</span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-neutral-500">Nội dung vé:</span>
            <span className="max-w-[240px] truncate text-right font-semibold text-neutral-900" title={selectedTx?.Phim}>
              {selectedTx?.Phim}
            </span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-neutral-500">Ghế đã chọn:</span>
            <span className="font-semibold text-neutral-900">{selectedTx?.Ghe}</span>
          </div>
          <div className="flex justify-between gap-3 border-t border-neutral-200 pt-2.5">
            <span className="text-neutral-500">Số tiền hoàn:</span>
            <span className="font-mono text-sm font-bold text-red-600">
              {selectedTx && formatPrice(selectedTx.SoTien)}
            </span>
          </div>
        </div>

        <FormField label="Lý do hoàn trả (LyDoHoan)" required helperText="Ghi rõ lý do hoàn tiền cho phiếu đặt này">
          <textarea
            required
            className="min-h-[90px] resize-y"
            placeholder="Nhập lý do hoàn tiền chi tiết..."
            value={refundReason}
            onChange={(e) => setRefundReason(e.target.value)}
            disabled={isSubmitting}
          />
        </FormField>

        <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-3 text-xs font-medium leading-relaxed text-neutral-800 select-none hover:border-neutral-300">
          <input
            type="checkbox"
            checked={confirmedManualTransfer}
            onChange={(e) => setConfirmedManualTransfer(e.target.checked)}
            disabled={isSubmitting}
            className="mt-0.5 size-4 shrink-0 accent-red-700"
          />
          <span>Tôi xác nhận đã chuyển khoản hoàn tiền thủ công cho khách hàng.</span>
        </label>
      </div>
    </Modal>
  );
};

export default function TransactionRefundModal(props) {
  if (!props.isRefundModalOpen) return null;
  return <TransactionRefundModalContent key={props.selectedTx?.MaGiaoDich || 'refund'} {...props} />;
}
