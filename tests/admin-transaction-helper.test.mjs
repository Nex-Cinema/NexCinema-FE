import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  canCancelPendingBooking,
  canReconcileTransaction,
  canRefundTransaction,
  getReconcileFeedback,
  mapBookingsToTransactions,
} from '../src/pages/Admin/Transactions/adminTransactionHelper.js';

describe('adminTransactionHelper', () => {
  it('map chính xác giao dịch thật và fallback không gắn nhầm TIEN_MAT cho đơn CHO_THANH_TOAN', () => {
    const mapped = mapBookingsToTransactions([
      {
        MaPhieuDat: 'b-1',
        TrangThai: 'CHO_HOAN_TIEN',
        TongTien: '180000',
        KhachHang: { TaiKhoan: { HoTen: 'Nguyễn Văn A' } },
        ChiTietDatVes: [
          { GheSuatChieu: { Ghe: { ViTriDay: 'A', ViTriCot: 1 }, SuatChieu: { Phim: { TenPhim: 'Mai' } } } },
        ],
        GiaoDichs: [
          {
            MaGiaoDich: 'tx-1',
            PhuongThuc: 'PAYOS',
            SoTien: '180000',
            TrangThai: 'THANH_CONG',
            NgayGiaoDich: '2026-12-23T10:00:00.000Z',
            MaGiaoDichNgoai: '123456',
          },
        ],
      },
      {
        MaPhieuDat: 'b-2',
        TrangThai: 'CHO_THANH_TOAN',
        TongTien: '90000',
        NgayTao: '2026-12-23T10:05:00.000Z',
        GiaoDichs: [],
      },
    ]);

    assert.equal(mapped.length, 2);
    assert.equal(mapped[0].MaGiaoDich, 'tx-1');
    assert.equal(mapped[0].TrangThai, 'Success');
    assert.equal(mapped[0].TrangThaiPhieuDat, 'CHO_HOAN_TIEN');
    assert.equal(mapped[0].IsBookingFallback, false);

    assert.equal(mapped[1].MaGiaoDich, 'BOOKING_b-2');
    assert.equal(mapped[1].PhuongThuc, '');
    assert.equal(mapped[1].TrangThai, 'Pending');
    assert.equal(mapped[1].TrangThaiPhieuDat, 'CHO_THANH_TOAN');
    assert.equal(mapped[1].IsBookingFallback, true);
    assert.equal(mapped[1].GhiChu, 'Chưa khởi tạo giao dịch');
  });

  it('xác định chính xác quyền hiện nút Đối soát, Hoàn tiền và Hủy phiếu chờ', () => {
    const payosPending = { PhuongThuc: 'PAYOS', TrangThai: 'Pending', TrangThaiPhieuDat: 'CHO_THANH_TOAN', IsBookingFallback: false };
    const vnpayFailed = { PhuongThuc: 'VNPAY', TrangThai: 'Failed', TrangThaiPhieuDat: 'HET_HAN', IsBookingFallback: false };
    const payosSuccess = { PhuongThuc: 'PAYOS', TrangThai: 'Success', TrangThaiPhieuDat: 'DA_THANH_TOAN', IsBookingFallback: false };
    const cashSuccess = { PhuongThuc: 'TIEN_MAT', TrangThai: 'Success', TrangThaiPhieuDat: 'DA_THANH_TOAN', IsBookingFallback: false };
    const cashFallback = { PhuongThuc: 'TIEN_MAT', TrangThai: 'Success', TrangThaiPhieuDat: 'DA_THANH_TOAN', IsBookingFallback: true };
    const pendingNoTx = { PhuongThuc: '', TrangThai: 'Pending', TrangThaiPhieuDat: 'CHO_THANH_TOAN', IsBookingFallback: true };

    assert.equal(canReconcileTransaction(payosPending), true);
    assert.equal(canReconcileTransaction(vnpayFailed), true);
    assert.equal(canReconcileTransaction(payosSuccess), false);
    assert.equal(canReconcileTransaction(cashSuccess), false);
    assert.equal(canReconcileTransaction(pendingNoTx), false);

    assert.equal(canRefundTransaction(payosSuccess), true);
    assert.equal(canRefundTransaction(cashSuccess), true);
    assert.equal(canRefundTransaction(cashFallback), false);
    assert.equal(canRefundTransaction(payosPending), false);

    assert.equal(canCancelPendingBooking(payosPending), true);
    assert.equal(canCancelPendingBooking(pendingNoTx), true);
    assert.equal(canCancelPendingBooking(payosSuccess), false);
    assert.equal(canCancelPendingBooking(vnpayFailed), false);
  });

  it('trả thông báo tiếng Việt rõ ràng theo từng outcome đối soát', () => {
    assert.equal(getReconcileFeedback({ outcome: 'CONFIRMED' }).level, 'success');
    assert.match(getReconcileFeedback({ outcome: 'LATE_PAYMENT_REFUND_CREATED' }).message, /thanh toán trễ/);
    assert.match(getReconcileFeedback({ outcome: 'DOUBLE_PAYMENT_REFUND_CREATED' }).message, /thanh toán trùng/);
    assert.equal(getReconcileFeedback({ outcome: 'FAILED' }).level, 'info');
    assert.equal(getReconcileFeedback({ outcome: 'ALREADY_PROCESSED' }).level, 'info');
    assert.match(getReconcileFeedback({ outcome: 'UNCHANGED', gatewayStatus: 'PENDING' }).message, /PENDING/);
  });
});
