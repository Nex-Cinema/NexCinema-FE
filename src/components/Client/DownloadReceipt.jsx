import { LoaderCircle, ReceiptText } from 'lucide-react';
import useReceipt from '../../hooks/useReceipt';
import { hasReceipt } from '../../utils/receipt';

const DownloadReceipt = ({ booking, className = '' }) => {
  const { busy, download, message } = useReceipt(booking?.MaPhieuDat);
  if (!hasReceipt(booking)) return null;
  return <>
    <button type="button" className={className} onClick={download} disabled={Boolean(busy)}
      aria-busy={Boolean(busy)} title="Tải biên nhận thanh toán (.pdf)">
      {busy ? <LoaderCircle className="animate-spin motion-reduce:animate-none" size={16} aria-hidden="true" />
        : <ReceiptText size={16} aria-hidden="true" />}
      {busy ? 'Đang tải…' : 'Tải biên nhận'}
    </button>
    {message && <span role="status" className="basis-full text-xs leading-relaxed text-(--client-muted)">{message}</span>}
  </>;
};

export default DownloadReceipt;
