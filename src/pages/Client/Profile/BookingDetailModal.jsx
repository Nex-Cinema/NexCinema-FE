import PendingPaymentActions from './PendingPaymentActions';
import { Check, Copy, X } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import BaseModal from '../../../components/common/BaseModal';
import SaveTicket from '../../../components/Client/SaveTicket';
import TicketCalendar, { CalendarInvitationHint } from '../../../components/Client/TicketCalendar';
import { formatVND, formatDateTime } from '../../../utils/formatHelper';
import { ticketActions } from '../../../utils/ticketActions';
import { formatCinemaDateTime } from '../../../utils/cinemaCalendar';
import { getBookingStatusLabel, getTransactionStatusLabel, getRefundStatusLabel } from '../../../utils/statusHelper';

import { hostedPreview } from '../../../utils/hostedPreview';

const BookingDetailModal = ({
  isOpen, detailLoading, bookingDetail: booking, refundRequests, copiedTicketId, onClose, onCopyTicketId,
  onCancelBooking, onRefundRequest, now, ...pendingActions
}) => {
  if (!isOpen) return null;
  const tickets = booking?.ChiTietDatVes ?? [];
  const show = tickets[0]?.SuatChieu;
  const { start, deadline, refund, cancel, resubmit } = ticketActions(booking, refundRequests, now);
  const paid = booking?.TrangThai === 'DA_THANH_TOAN';
  const qr = paid && booking.QRPayload;
  const used = booking?.DaCheckIn;
  const demo = booking?.GiaLap;
  const guests = tickets.reduce((sum, ticket) => sum + Number(ticket.Ghe?.SucChua || 1), 0);

  return (
    <BaseModal native isOpen panelClassName="wallet-detail" ariaLabel="Chi tiết đặt vé" onClose={onClose}>
      <section className="relative p-5 sm:p-7">
        <button type="button" onClick={onClose} aria-label="Đóng chi tiết đặt vé" className="icon-control absolute right-2 top-2"><X size={20} /></button>
        {detailLoading || !booking ? (
          <p className="py-20 text-center text-sm" role="status">Đang tải chi tiết đặt vé…</p>
        ) : (
          <>
            <header className="pr-7">
              <p className={`text-xs font-bold ${demo ? 'text-amber-900' : 'text-red-700'}`}>
                {demo ? 'Vé thử cục bộ · Không dùng để vào rạp' : getBookingStatusLabel(booking.TrangThai).text}
                {used && ' · Đã soát vé'}
              </p>
              <h2 className="mt-1 text-2xl font-bold tracking-tight">{show?.Phim?.TenPhim || 'Thông tin vé'}</h2>
              <p className="mt-2 text-sm font-semibold">{formatCinemaDateTime(start)}</p>
              <p className="mt-1 text-sm text-neutral-600">
                {[show?.PhongChieu?.TenPhong, show?.PhongChieu?.TenLoaiPhong, guests && `${guests} người`].filter(Boolean).join(' · ')}
              </p>
            </header>
            {booking.TrangThai === 'CHO_HOAN_TIEN' && (
              <p role="status" className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-950">
                Mã QR tạm khóa trong lúc chờ quản trị viên duyệt yêu cầu hoàn tiền.
              </p>
            )}
            <div className="my-5 grid gap-5 sm:grid-cols-[minmax(0,1fr)_230px]">
              {qr && (
                <div className="ticket-code self-start sm:col-start-2 sm:row-start-1">
                  <QRCodeSVG value={qr} size={180} level="M" marginSize={4} role="img" title="Mã QR soát vé vào rạp" />
                  <div className="flex max-w-full items-center gap-1">
                    <code className="select-all text-xs" title={qr}>{qr}</code>
                    <button type="button" aria-label="Sao chép mã QR" className="icon-control" onClick={() => onCopyTicketId(qr)}>
                      {copiedTicketId === qr ? <Check size={16} /> : <Copy size={16} />}
                    </button>
                  </div>
                </div>
              )}
              <div className={qr ? 'sm:col-start-1 sm:row-start-1' : 'sm:col-span-2'}>
                <div className="divide-y divide-neutral-200 border-y border-neutral-200">
                  {tickets.map(ticket => (
                    <article key={ticket.MaChiTietDat} className="flex justify-between gap-3 py-3 text-sm">
                      <div>
                        <strong>Ghế {ticket.Ghe?.TenGhe || 'Chưa rõ'}</strong>
                        <p className="mt-0.5 text-xs text-neutral-600">{ticket.Ghe?.TenLoaiGhe} · {ticket.Ghe?.SucChua || 1} người</p>
                      </div>
                      <span>{formatVND(ticket.GiaVe)}</span>
                    </article>
                  ))}
                </div>
                <p className="flex justify-between gap-3 py-4 text-sm font-bold">
                  {demo ? 'Giá vé mô phỏng' : 'Tổng tiền'}<strong className="text-red-700">{formatVND(booking.TongTien)}</strong>
                </p>
                {paid && <div className="flex flex-wrap gap-2">
                  <SaveTicket booking={booking} className="w-full sm:w-auto" />
                  <TicketCalendar booking={booking} className="client-secondary-button w-full sm:w-auto" />
                </div>}
                <CalendarInvitationHint booking={booking} />
                {!paid && <div className="wallet-actions">
                  <PendingPaymentActions booking={booking} now={now} start={start} refund={refund} {...pendingActions} />
                </div>}
                {used && booking.ThoiGianCheckIn && <p className="mt-2 text-sm">Đã soát vé lúc {formatDateTime(booking.ThoiGianCheckIn)}</p>}
              </div>
            </div>

            <details className="border-t border-dashed border-neutral-300 pt-2 text-sm">
              <summary className="cursor-pointer py-2 font-semibold">Mã đặt vé và giao dịch</summary>
              <dl className="grid gap-2 rounded-xl bg-neutral-50 p-4 text-sm">
                <div><dt className="text-neutral-600">Mã đặt vé</dt><dd className="select-all break-all font-mono">{booking.MaPhieuDat}</dd></div>
                {tickets.map(ticket => (
                  <div key={ticket.MaChiTietDat}>
                    <dt className="text-neutral-600">Mã vé ghế {ticket.Ghe?.TenGhe}</dt>
                    <dd className="select-all break-all font-mono">{ticket.MaChiTietDat}</dd>
                  </div>
                ))}
                <div><dt className="text-neutral-600">Ngày đặt</dt><dd>{formatDateTime(booking.NgayTao)}</dd></div>
                {booking.GiaoDichs?.map(tx => (
                  <div key={tx.MaGiaoDich}>
                    <dt className="text-neutral-600">{demo ? 'Giao dịch giả lập' : tx.PhuongThuc?.replaceAll('_', ' ')}</dt>
                    <dd>{getTransactionStatusLabel(tx.TrangThai).text} · {formatDateTime(tx.NgayGiaoDich)}</dd>
                  </div>
                ))}
              </dl>
            </details>
            {refund && (
              <div className="mt-3 space-y-1 break-words text-sm">
                <p>{getRefundStatusLabel(refund.TrangThai).text} · {formatVND(refund.SoTienHoan)}</p>
                {refund.LyDo && <p><strong>Lý do yêu cầu</strong> · {refund.LyDo}</p>}
                {refund.TrangThai === 'TU_CHOI' && refund.LyDoTuChoi && (
                  <p className="rounded-xl bg-amber-50 p-3 text-amber-950"><strong>Lý do từ chối</strong> · {refund.LyDoTuChoi}</p>
                )}
              </div>
            )}
            {!hostedPreview && deadline && (
              <p className="mt-2 text-xs text-neutral-600">
                {cancel || resubmit ? 'Hạn yêu cầu hoàn tiền' : 'Đã hết hạn yêu cầu hoàn tiền'} · {formatCinemaDateTime(deadline)}
              </p>
            )}
            {!hostedPreview && cancel && (
              <button type="button" onClick={() => onCancelBooking(booking.MaPhieuDat)} className="mt-2 py-2 text-sm font-semibold text-red-700">Hủy vé &amp; hoàn tiền</button>
            )}
            {!hostedPreview && resubmit && (
              <button type="button" onClick={() => onRefundRequest(booking.MaPhieuDat)} className="mt-2 py-2 text-sm font-semibold text-red-700">Gửi lại yêu cầu hoàn tiền</button>
            )}
          </>
        )}
      </section>
    </BaseModal>
  );
};

export default BookingDetailModal;
