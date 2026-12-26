import { CalendarArrowDown, CalendarPlus, Mail } from 'lucide-react';
import { calendarInvitation, ticketCalendar } from '../../utils/ticketCalendar';

const hints = {
  CHO_GUI: 'Khi nhận được thư mời từ NexCinema, chọn “Có” (Yes) để lưu suất chiếu vào Google Calendar.',
  DA_GUI: 'Chọn “Có” (Yes) trong email từ NexCinema để lưu suất chiếu vào Google Calendar.',
  KHONG_GUI: 'Chưa gửi được thư mời qua email. Bạn có thể tải tệp lịch (.ics) ở đây.',
};

export const CalendarInvitationHint = ({ booking }) => {
  const message = hints[calendarInvitation(booking)?.TrangThai];
  if (!message || booking.DaCheckIn || !ticketCalendar(booking)) return null;
  return (
    <p className="mt-3 flex items-start gap-2 text-sm leading-relaxed text-[var(--client-muted)]">
      <Mail size={16} aria-hidden="true" className="mt-1 shrink-0" />
      {message}
    </p>
  );
};

const TicketCalendar = ({ booking, className = '' }) => {
  if (!ticketCalendar(booking)) return null;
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
