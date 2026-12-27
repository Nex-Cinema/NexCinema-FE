import axiosClient from './axiosClient';

const receiptPath = (bookingId, counter) => {
  const base = counter ? '/admin/ban-ve-tai-quay' : '/lich-su-giao-dich';
  return `${base}/${encodeURIComponent(bookingId)}/bien-nhan`;
};

export const getReceiptPDF = async (bookingId, { counter = false, signal } = {}) => {
  const blob = await axiosClient.get(receiptPath(bookingId, counter), {
    responseType: 'blob', timeout: 20000, signal,
  });
  if (!blob?.type?.startsWith('application/pdf') || await blob.slice(0, 5).text() !== '%PDF-') {
    throw new Error('Dữ liệu biên nhận không hợp lệ.');
  }
  return blob;
};

export const getReceiptForPrint = (bookingId, signal) =>
  axiosClient.get(receiptPath(bookingId, true), { params: { format: 'print' }, timeout: 20000, signal });
