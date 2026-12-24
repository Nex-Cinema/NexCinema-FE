import { useId, useState } from 'react';
import { Landmark } from 'lucide-react';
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
  { code: 'OTHER', name: 'Khác (Nhập thủ công)' },
];

/**
 * RefundRequestModal — form to submit a refund request for an already-cancelled booking.
 * Built on the unified BaseModal light shell.
 */
const RefundRequestModal = ({
  isOpen,
  refundReason,
  onRefundReasonChange,
  isSubmitting,
  onClose,
  onSubmit,
}) => {
  const formId = useId();
  const [selectedBank, setSelectedBank] = useState('');
  const [customBank, setCustomBank] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [accountHolder, setAccountHolder] = useState('');
  const [errors, setErrors] = useState({});

  const handleBankChange = (e) => {
    setSelectedBank(e.target.value);
    if (e.target.value !== 'OTHER') {
      setCustomBank('');
    }
  };

  const handleAccountHolderChange = (e) => {
    setAccountHolder(e.target.value.toUpperCase());
  };

  const validate = () => {
    const newErrors = {};
    const finalBank = selectedBank === 'OTHER' ? customBank.trim() : selectedBank;

    if (!finalBank) {
      newErrors.bank = 'Vui lòng chọn hoặc nhập tên ngân hàng.';
    }
    if (!accountNumber.trim()) {
      newErrors.accountNumber = 'Vui lòng nhập số tài khoản.';
    }
    if (!accountHolder.trim()) {
      newErrors.accountHolder = 'Vui lòng nhập tên chủ tài khoản.';
    }
    if (!refundReason.trim()) {
      newErrors.refundReason = 'Vui lòng nhập lý do hoàn tiền.';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleFormSubmit = (e) => {
    e.preventDefault();
    if (!validate()) return;

    const finalBank = selectedBank === 'OTHER' ? customBank.trim() : selectedBank;
    onSubmit(e, {
      TenNganHang: finalBank,
      SoTaiKhoan: accountNumber.trim(),
      TenChuTaiKhoan: accountHolder.trim(),
    });
  };

  return (
    <BaseModal
      isOpen={isOpen}
      onClose={onClose}
      size="sm"
      title="Yêu cầu hoàn tiền"
      description="Quản trị viên sẽ xem xét và chuyển khoản hoàn tiền thủ công cho bạn."
      disableClose={isSubmitting}
      footer={(
        <>
          <span className="text-[11px] text-neutral-500">Kiểm tra kỹ số tài khoản trước khi gửi</span>
          <div>
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="rounded-lg border border-neutral-300 bg-white px-4 py-2 text-xs font-semibold text-neutral-700 transition hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Hủy bỏ
            </button>
            <button
              type="submit"
              form={formId}
              disabled={isSubmitting}
              className="rounded-lg bg-amber-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isSubmitting ? 'Đang gửi…' : 'Gửi yêu cầu'}
            </button>
          </div>
        </>
      )}
    >
      <form id={formId} onSubmit={handleFormSubmit} className="flex flex-col gap-4">
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-medium leading-relaxed text-amber-900">
          <Landmark className="mt-0.5 shrink-0 text-amber-700" size={16} />
          <span>Yêu cầu này sẽ được chuyển tới quản trị viên để đối chiếu và hoàn tiền qua ngân hàng.</span>
        </div>

        <div className="flex flex-col gap-3 rounded-xl border border-neutral-200 bg-neutral-50 p-4">
          <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-700">
            Thông tin tài khoản nhận tiền
          </h4>

          <div className="flex flex-col gap-1.5">
            <label className="text-[11px] font-semibold text-neutral-600">
              Ngân hàng <span className="text-red-600">*</span>
            </label>
            <select
              value={selectedBank}
              onChange={handleBankChange}
              className="w-full rounded-lg border border-neutral-300 bg-white p-2.5 text-sm text-neutral-900 transition focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-100"
            >
              <option value="">-- Chọn ngân hàng --</option>
              {POPULAR_BANKS.map((b) => (
                <option key={b.code} value={b.code === 'OTHER' ? 'OTHER' : b.name}>
                  {b.name}
                </option>
              ))}
            </select>
            {errors.bank && <span className="text-[11px] text-red-600">{errors.bank}</span>}
          </div>

          {selectedBank === 'OTHER' && (
            <div className="flex flex-col gap-1.5">
              <label className="text-[11px] font-semibold text-neutral-600">
                Nhập tên ngân hàng khác <span className="text-red-600">*</span>
              </label>
              <input
                type="text"
                placeholder="Ví dụ: Shinhan Bank, HSBC..."
                value={customBank}
                onChange={(e) => setCustomBank(e.target.value)}
                className="w-full rounded-lg border border-neutral-300 bg-white p-2.5 text-sm text-neutral-900 placeholder:text-neutral-400 transition focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-100"
              />
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <label className="text-[11px] font-semibold text-neutral-600">
              Số tài khoản <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              placeholder="Nhập số tài khoản..."
              value={accountNumber}
              onChange={(e) => setAccountNumber(e.target.value.replace(/[^a-zA-Z0-9]/g, ''))}
              className="w-full rounded-lg border border-neutral-300 bg-white p-2.5 text-sm text-neutral-900 placeholder:text-neutral-400 transition focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-100"
            />
            {errors.accountNumber && <span className="text-[11px] text-red-600">{errors.accountNumber}</span>}
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-[11px] font-semibold text-neutral-600">
              Tên chủ tài khoản (Không dấu) <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              placeholder="Ví dụ: NGUYEN VAN A"
              value={accountHolder}
              onChange={handleAccountHolderChange}
              className="w-full rounded-lg border border-neutral-300 bg-white p-2.5 text-sm uppercase text-neutral-900 placeholder:text-neutral-400 transition focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-100"
            />
            {errors.accountHolder && <span className="text-[11px] text-red-600">{errors.accountHolder}</span>}
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-[11px] font-semibold text-neutral-600">
            Lý do hoàn tiền <span className="text-red-600">*</span>
          </label>
          <textarea
            required
            rows="2"
            placeholder="Vui lòng nhập lý do hoàn tiền cụ thể..."
            value={refundReason}
            onChange={(e) => onRefundReasonChange(e.target.value)}
            className="w-full resize-none rounded-lg border border-neutral-300 bg-white p-2.5 text-sm leading-relaxed text-neutral-900 placeholder:text-neutral-400 transition focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-100"
          />
          {errors.refundReason && <span className="text-[11px] text-red-600">{errors.refundReason}</span>}
        </div>
      </form>
    </BaseModal>
  );
};

export default RefundRequestModal;
