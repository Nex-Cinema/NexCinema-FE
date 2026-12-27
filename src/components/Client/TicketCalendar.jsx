import { CalendarArrowDown, CalendarPlus, Mail } from 'lucide-react';
import { hasReceipt } from '../../utils/receipt';
import { calendarInvitation, ticketCalendar } from '../../utils/ticketCalendar';

const hints = {
  CHO_GUI: 'Khi nhận được thư mời từ NexCinema, chọn “Có” (Yes) để lưu suất chiếu vào Google Calendar.',
  DA_GUI: 'Chọn “Có” (Yes) trong email từ NexCinema để lưu suất chiếu vào Google Calendar.',
  KHONG_GUI: 'Chưa gửi được thư mời qua email. Bạn có thể tải tệp lịch (.ics) ở đây.',
};

const receiptHints = {
  CHO_GUI: 'NexCinema đang gửi vé QR và biên nhận PDF qua email.',
  DA_GUI: 'Vé QR và biên nhận PDF đã được gửi qua email.',
  KHONG_GUI: 'Chưa gửi được email vé. Bạn có thể tải biên nhận PDF tại đây.',
};

export const CalendarInvitationHint = ({ booking }) => {
  if (booking?.DaCheckIn || !ticketCalendar(booking)) return null;
  const calendar = calendarInvitation(booking)?.TrangThai;
  const receipt = hasReceipt(booking) && receiptHints[booking.TrangThaiGuiBienNhan];
  const invitation = receipt && ['CHO_GUI', 'DA_GUI'].includes(calendar)
    ? 'Chọn “Có” (Yes) trong thư mời riêng để lưu suất chiếu vào Google Calendar.'
    : hints[calendar];
  const message = [receipt, invitation].filter(Boolean).join(' ');
  if (!message) return null;
  return (
    <p className="mt-3 flex items-start gap-2 text-sm leading-relaxed text-[var(--client-muted)]">
      <Mail size={16} aria-hidden="true" className="mt-1 shrink-0" />
      {message}
    </p>
  );
};

const TicketCalendar = ({ booking, className = '' }) => {
  if (booking?.DaCheckIn || !ticketCalendar(booking)) return null;
  const download = () => {
    const content = ticketCalendar(booking);
    if (!content) return;
    const url = URL.createObjectURL(new Blob([content], { type: 'text/calendar;charset=utf-8' }));
    const link = document.createElement('a');
    link.download = 'NexCinema.ics';
    link.href = url;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 10000);
  };
  return (
    <button type="button" className={className} onClick={download} title="Tải lịch chiếu (.ics)">
      {calendarInvitation(booking)
        ? <><CalendarArrowDown size={16} aria-hidden="true" />Tải lịch (.ics)</>
        : <><CalendarPlus size={16} aria-hidden="true" />Thêm vào lịch</>}
    </button>
  );
};

export default TicketCalendar;
