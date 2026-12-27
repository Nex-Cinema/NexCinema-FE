import SaveTicket from './SaveTicket';
import DownloadReceipt from './DownloadReceipt';
import TicketCalendar from './TicketCalendar';

const TicketFiles = ({ booking }) => (
  <div className="ticket-files" role="group" aria-label="Lưu vé và biên nhận">
    <SaveTicket booking={booking} className="contents" />
    <DownloadReceipt booking={booking} className="client-secondary-button" />
    <TicketCalendar booking={booking} className="client-secondary-button" />
  </div>
);

export default TicketFiles;
