// UI affordance only. The server always rechecks the account, payment and booking state.
export const hasReceipt = (booking) => Boolean(
  booking?.MaPhieuDat && booking.TrangThai === 'DA_THANH_TOAN' && !booking.GiaLap && !booking.demo &&
  Array.isArray(booking.GiaoDichs) && booking.GiaoDichs.some(tx => tx?.TrangThai === 'THANH_CONG' &&
    ['VNPAY', 'PAYOS'].includes(tx.PhuongThuc) &&
    !/^REF_\d{13}_\d{4}$/.test(tx.MaGiaoDichNgoai || '')),
);

export function saveReceipt(blob) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.download = 'NexCinema-Bien-nhan.pdf';
  anchor.href = url;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export const receiptError = (error) =>
  [403, 404].includes(error?.status)
    ? 'Biên nhận không còn khả dụng. Vui lòng kiểm tra lại trạng thái vé.'
    : 'Chưa lấy được biên nhận. Vui lòng thử lại.';
