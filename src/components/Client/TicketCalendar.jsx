import { CalendarPlus } from 'lucide-react';
import { ticketCalendar } from '../../utils/ticketCalendar';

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
      <CalendarPlus size={16} />Thêm vào lịch
    </button>
  );
};

export default TicketCalendar;
