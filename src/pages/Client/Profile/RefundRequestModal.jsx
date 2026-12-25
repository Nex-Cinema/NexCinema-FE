import { useId, useState } from 'react';
import BaseModal from '../../../components/common/BaseModal';

const POPULAR_BANKS = [
  { code: 'MB', name: 'MBBank (Ngân hàng Quân đội)' },
  { code: 'VCB', name: 'Vietcombank (Ngân hàng Ngoại thương)' },
  { code: 'TCB', name: 'Techcombank (Ngân hàng Kỹ thương)' },
  { code: 'BIDV', name: 'BIDV (Ngân hàng Đầu tư và Phát triển)' },
  { code: 'CTG', name: 'VietinBank (Ngân hàng Công thương)' },
  { code: 'AGR', name: 'Agribank (Ngân hàng Nông nghiệp)' },
  { code: 'ACB', name: 'ACB (Ngân hàng Á Châu)' },
  { code: 'TPB', name: 'TPBank (Ngân hàng Tiên Phong)' },
  { code: 'VPB', name: 'VPBank (Ngân hàng Thịnh Vượng)' },
  { code: 'STB', name: 'Sacombank (Ngân hàng Sài Gòn Thương Tín)' },
  { code: 'OTHER', name: 'Khác (Nhập thủ công)' }
];


const RefundRequestModal = ({
  isOpen, cancel = false, booking, initialBankInfo, refundReason = '', onRefundReasonChange,
  isSubmitting, onClose, onSubmit,
}) => {
  const formId = useId();
  const previousBank = initialBankInfo?.TenNganHang?.trim() || '';
  const [bank, setBank] = useState(() => {
    if (!previousBank) return '';
    return POPULAR_BANKS.some(item => item.name === previousBank) ? previousBank : 'OTHER';
  });
  const title = cancel ? 'Xác nhận hủy vé' : 'Gửi lại yêu cầu hoàn tiền';
  const submit = (event) => {
    event.preventDefault();
    if (isSubmitting) return;
    const data = new FormData(event.currentTarget);
    onSubmit(event, {
      TenNganHang: bank === 'OTHER' ? data.get('customBank').trim() : bank,
      SoTaiKhoan: data.get('accountNumber').trim(),
      TenChuTaiKhoan: data.get('holder').trim().toUpperCase(),
    });
  };

  return (
    <BaseModal
      isOpen={isOpen}
      size="sm"
      title={title}
      onClose={onClose}
      disableClose={isSubmitting}
      description={cancel ? 'Vé sẽ tạm ngừng sử dụng trong lúc rạp xét duyệt yêu cầu hoàn tiền.'
        : 'Yêu cầu trước đã bị từ chối. Hãy kiểm tra lại thông tin chuyển khoản trước khi gửi.'}
      footer={(
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className="client-secondary-button" disabled={isSubmitting} onClick={onClose}>Quay lại</button>
          <button type="submit" form={formId} className="client-primary-button" disabled={isSubmitting || (!cancel && !refundReason.trim())}>
            {isSubmitting ? 'Đang gửi…' : cancel ? 'Xác nhận hủy' : 'Gửi yêu cầu'}
          </button>
        </div>
      )}
    >
      {booking?.Phim && <p className="mb-3 text-sm font-semibold">{booking.Phim.TenPhim} · {booking.DanhSachGhe?.join(', ')}</p>}
      <form id={formId} onSubmit={submit} className="wallet-refund grid gap-3" autoComplete="off"
        onInvalid={event => event.target.setCustomValidity(event.target.title || 'Vui lòng điền thông tin này.')}
        onInput={event => event.target.setCustomValidity('')}>
        <label>Ngân hàng nhận tiền
          <select title="Chọn ngân hàng nhận tiền." value={bank} required onChange={event => setBank(event.target.value)}>
            <option value="">Chọn ngân hàng</option>
            {POPULAR_BANKS.map(item => (
              <option key={item.code} value={item.code === 'OTHER' ? 'OTHER' : item.name}>{item.name}</option>
            ))}
          </select>
        </label>
        {bank === 'OTHER' && <label>Tên ngân hàng<input name="customBank" title="Nhập tên ngân hàng nhận tiền." defaultValue={previousBank} required pattern=".*\S.*" maxLength={100} /></label>}
        <label>Số tài khoản
          <input name="accountNumber" defaultValue={initialBankInfo?.SoTaiKhoan} required pattern="[a-zA-Z0-9]+" maxLength={50}
            title="Số tài khoản chỉ gồm chữ cái không dấu và chữ số, không có khoảng trắng." aria-describedby={`${formId}-account`} />
          <span id={`${formId}-account`} className="text-xs font-normal text-neutral-600">Chỉ dùng chữ cái không dấu và chữ số, viết liền.</span>
        </label>
        <label>Chủ tài khoản (không dấu)
          <input name="holder" title="Nhập tên chủ tài khoản không dấu." defaultValue={initialBankInfo?.TenChuTaiKhoan} required pattern=".*\S.*" className="uppercase" maxLength={255} placeholder="NGUYEN VAN A" />
        </label>
        <label>{cancel ? 'Lý do hủy vé (không bắt buộc)' : 'Lý do hoàn tiền'}
          <textarea rows={2} required={!cancel} value={refundReason} onChange={event => onRefundReasonChange(event.target.value)} />
        </label>
      </form>
    </BaseModal>
  );
};

export default RefundRequestModal;
