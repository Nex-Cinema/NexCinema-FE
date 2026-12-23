import axiosClient from '../../api/axiosClient';
import { fetchAllPages } from './pagination';
import { mapBookingsToTransactions } from '../../utils/adminTransactionHelper';

const getBookings = () => fetchAllPages(
  (params) => axiosClient.get('/admin/giao-dich/phieu-dat', { params }),
);

const transactionService = {
  getTransactions: async () => {
    const items = await getBookings();
    return mapBookingsToTransactions(items);
  },

  refundTransaction: async (maGiaoDich, reason, amount) => {
    const parsedAmount = Number(amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      throw new Error('Số tiền hoàn không hợp lệ.');
    }
    await axiosClient.post(`/admin/giao-dich/${maGiaoDich}/hoan-tien`, {
      SoTienHoan: parsedAmount,
      LyDo: reason,
    });
    return { success: true };
  },

  cancelPendingBooking: async (maPhieuDat) => {
    return axiosClient.patch(`/admin/giao-dich/phieu-dat/${maPhieuDat}/huy`);
  },

  reconcileTransaction: async (maGiaoDich) => {
    return axiosClient.post(`/admin/giao-dich/${maGiaoDich}/doi-soat`);
  },

  getRefundRequests: async (params) => {
    return axiosClient.get('/admin/hoan-tien', { params });
  },

  getRefundRequestDetail: async (maHoanTien) => {
    return axiosClient.get(`/admin/hoan-tien/${maHoanTien}`);
  },

  approveRefundRequest: async (maHoanTien, payload) => {
    return axiosClient.patch(`/admin/hoan-tien/${maHoanTien}/duyet`, payload);
  },

  rejectRefundRequest: async (maHoanTien, payload) => {
    return axiosClient.patch(`/admin/hoan-tien/${maHoanTien}/tu-choi`, payload);
  },
};

export default transactionService;
