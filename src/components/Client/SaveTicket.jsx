import { useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { QRCodeCanvas } from 'qrcode.react';
import { ticketPass, paintTicketPass } from '../../utils/ticketPass';

const SaveTicket = ({ booking, className = '' }) => {
  const pass = ticketPass(booking);
  const code = useRef(null);
  const [message, setMessage] = useState('');
  if (!pass) return null;
  const save = () => {
    try {
      const current = ticketPass(booking);
      if (!current || !code.current) throw new Error();
      const image = paintTicketPass(current, code.current);
      const link = document.createElement('a');
      link.download = `NexCinema-${current.day.replaceAll('/', '-')}.png`;
      link.href = image.toDataURL('image/png');
      link.click();
      setMessage('Ảnh vé chứa mã QR riêng tư. Không chia sẻ công khai.');
    } catch {
      setMessage('Chưa lưu được ảnh. Bạn vẫn có thể xem mã QR trong mục Vé của tôi.');
    }
  };
  return (
    <div className={className}>
      <button type="button" className="client-secondary-button w-full" onClick={save}
        title="Lưu ảnh PNG có mã QR riêng tư"><Download size={16} /> Lưu ảnh vé</button>
      <div hidden><QRCodeCanvas ref={code} value={pass.qr} size={444} level="M" marginSize={4} /></div>
      <p role="status" className="mt-1 max-w-64 text-xs leading-relaxed text-neutral-600 empty:hidden">{message}</p>
    </div>
  );
};

export default SaveTicket;
