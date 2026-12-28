import axiosClient from './axiosClient';
import { withSeatMapDimensions } from '../utils/seatMap3DHelper';

/**
 * Lấy sơ đồ ghế của một suất chiếu.
 *
 * @param {string} maSuatChieu - Mã suất chiếu.
 * @param {AbortSignal} [signal] - Signal để hủy request khi component unmount/đổi suất.
 * @returns {Promise<object>} Sơ đồ ghế đã được axios interceptor unwrap.
 */
export const getSeatMap = (maSuatChieu, signal, after) => {
  return axiosClient.get(`/suat-chieu/${maSuatChieu}/ghe`, {
    signal,
    params: Number.isInteger(after) ? { after } : undefined,
    timeout: Number.isInteger(after) ? 26000 : 10000,
  }).then(withSeatMapDimensions);
};

/**
 * Giữ ghế cho khách hàng
 * @param {string} maSuatChieu 
 * @param {string[]} seatIds 
 */
export const holdSeats = (maSuatChieu, seatIds, expectedTotal, options) => {
  return axiosClient.post('/dat-ve/giu-ghe', {
    MaSuatChieu: maSuatChieu,
    DanhSachMaGheSuatChieu: seatIds,
    TongTienDuKien: expectedTotal,
  }, options);
};

/**
 * Hủy giữ ghế thủ công
 * @param {string} maSuatChieu 
 * @param {string[]} seatIds 
 */
export const cancelHeldSeats = (maSuatChieu, seatIds, options) => {
  return axiosClient.post('/dat-ve/huy-giu-ghe', {
    MaSuatChieu: maSuatChieu,
    DanhSachMaGheSuatChieu: seatIds,
  }, options);
};

/**
 * Thanh toán giả lập kết quả đặt vé
 * @param {object} payload
 * @param {string} payload.MaSuatChieu
 * @param {string[]} payload.DanhSachMaGheSuatChieu
 * @param {string} payload.PhuongThucThanhToan - 'TIEN_MAT'
 * @param {string} payload.KetQuaThanhToan - 'THANH_CONG' | 'THAT_BAI'
 */
export const simulatedCheckout = (payload) => {
  return axiosClient.post('/dat-ve/thanh-toan-gia-lap', payload);
};

/**
 * Thực hiện thanh toán đặt vé thực tế (chỉ hỗ trợ cổng online).
 * @param {object} payload
 * @param {string} payload.MaSuatChieu
 * @param {string[]} payload.DanhSachMaGheSuatChieu
 * @param {string} payload.PhuongThucThanhToan - 'VNPAY' | 'PAYOS'
 * @param {string} [idempotencyKey] - Khóa chống tạo trùng đơn khi bấm nhiều lần.
 */
export const realCheckout = (payload, idempotencyKey) => {
  return axiosClient.post('/dat-ve/thanh-toan', payload, {
    ...(idempotencyKey ? { headers: { 'Idempotency-Key': idempotencyKey } } : {}),
  });
};

