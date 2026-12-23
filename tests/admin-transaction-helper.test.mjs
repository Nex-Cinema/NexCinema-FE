import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import {
  canCancelPendingBooking,
  canReconcileTransaction,
  canRefundTransaction,
  formatVietnamDateTime,
  getReconcileFeedback,
  mapBookingsToTransactions,
} from '../src/utils/adminTransactionHelper.js';

describe('adminTransactionHelper', () => {
  it('map chính xác giao dịch thật, giữ KhaDung/NgayTao/NgayCapNhat và fallback không gắn nhầm TIEN_MAT', () => {
    const mapped = mapBookingsToTransactions([
      {
        MaPhieuDat: 'b-1',
        TrangThai: 'CHO_HOAN_TIEN',
        TongTien: '180000',
        KhaDung: true,
        NgayTao: '2026-12-23T10:00:00.000Z',
        NgayCapNhat: '2026-12-23T10:15:00.000Z',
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
        KhaDung: true,
        NgayTao: '2026-12-23T10:05:00.000Z',
        NgayCapNhat: null,
        GiaoDichs: [],
      },
    ]);

    assert.equal(mapped.length, 2);
    assert.equal(mapped[0].MaGiaoDich, 'tx-1');
    assert.equal(mapped[0].TrangThai, 'Success');
    assert.equal(mapped[0].RawTrangThai, 'THANH_CONG');
    assert.equal(mapped[0].TrangThaiPhieuDat, 'CHO_HOAN_TIEN');
    assert.equal(mapped[0].IsBookingFallback, false);
    assert.equal(mapped[0].KhaDung, true);
    assert.equal(mapped[0].NgayTao, '2026-12-23 17:00:00');
    assert.equal(mapped[0].NgayCapNhat, '2026-12-23 17:15:00');

    assert.equal(mapped[1].MaGiaoDich, 'BOOKING_b-2');
    assert.equal(mapped[1].PhuongThuc, '');
    assert.equal(mapped[1].TrangThai, 'Pending');
    assert.equal(mapped[1].TrangThaiPhieuDat, 'CHO_THANH_TOAN');
    assert.equal(mapped[1].IsBookingFallback, true);
    assert.equal(mapped[1].GhiChu, 'Chưa khởi tạo giao dịch');
    assert.equal(mapped[1].NgayTao, '2026-12-23 17:05:00');
  });

  it('chỉ fallback TIEN_MAT cho DA_THANH_TOAN và CHO_HOAN_TIEN khi không có GiaoDichs', () => {
    const mapped = mapBookingsToTransactions([
      { MaPhieuDat: 'b-paid', TrangThai: 'DA_THANH_TOAN', TongTien: '100000', GiaoDichs: [] },
      { MaPhieuDat: 'b-pending-refund', TrangThai: 'CHO_HOAN_TIEN', TongTien: '100000', GiaoDichs: [] },
      { MaPhieuDat: 'b-expired', TrangThai: 'HET_HAN', TongTien: '100000', GiaoDichs: [] },
      { MaPhieuDat: 'b-cancelled', TrangThai: 'DA_HUY', TongTien: '100000', GiaoDichs: [] },
    ]);

    assert.equal(mapped[0].PhuongThuc, 'TIEN_MAT');
    assert.equal(mapped[0].GhiChu, 'Thanh toán trực tiếp');
    assert.equal(mapped[1].PhuongThuc, 'TIEN_MAT');
    assert.equal(mapped[1].GhiChu, 'Thanh toán trực tiếp');
    assert.equal(mapped[2].PhuongThuc, '');
    assert.equal(mapped[2].GhiChu, 'Chưa khởi tạo giao dịch');
    assert.equal(mapped[3].PhuongThuc, '');
    assert.equal(mapped[3].GhiChu, 'Chưa khởi tạo giao dịch');
  });

  it('không fallback trạng thái lạ thành Success và an toàn với ngày không hợp lệ', () => {
    const mapped = mapBookingsToTransactions([
      {
        MaPhieuDat: 'b-unknown',
        TrangThai: 'TRANG_THAI_MOI',
        TongTien: '100000',
        GiaoDichs: [{ MaGiaoDich: 'tx-unknown', PhuongThuc: 'PAYOS', SoTien: '100000', TrangThai: 'NEW_ENUM', NgayGiaoDich: 'invalid-date' }],
      },
    ]);

    assert.equal(mapped[0].TrangThai, 'Unknown');
    assert.equal(mapped[0].NgayGiaoDich, '');
    assert.equal(canRefundTransaction(mapped[0]), false);
    assert.equal(formatVietnamDateTime('not-a-date'), '');
  });

  it('xác định chính xác quyền hiện nút Đối soát, Hoàn tiền và Hủy phiếu chờ', () => {
    const payosPending = { PhuongThuc: 'PAYOS', RawTrangThai: 'CHO_XU_LY', TrangThai: 'Pending', TrangThaiPhieuDat: 'CHO_THANH_TOAN', IsBookingFallback: false };
    const vnpayFailed = { PhuongThuc: 'VNPAY', RawTrangThai: 'THAT_BAI', TrangThai: 'Failed', TrangThaiPhieuDat: 'HET_HAN', IsBookingFallback: false };
    const payosSuccess = { PhuongThuc: 'PAYOS', RawTrangThai: 'THANH_CONG', TrangThai: 'Success', TrangThaiPhieuDat: 'DA_THANH_TOAN', IsBookingFallback: false };
    const cashSuccess = { PhuongThuc: 'TIEN_MAT', RawTrangThai: 'THANH_CONG', TrangThai: 'Success', TrangThaiPhieuDat: 'DA_THANH_TOAN', IsBookingFallback: false };
    const cashFallback = { PhuongThuc: 'TIEN_MAT', RawTrangThai: null, TrangThai: 'Success', TrangThaiPhieuDat: 'DA_THANH_TOAN', IsBookingFallback: true };
    const pendingNoTx = { PhuongThuc: '', RawTrangThai: null, TrangThai: 'Pending', TrangThaiPhieuDat: 'CHO_THANH_TOAN', IsBookingFallback: true };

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

  it('RefundDetailModal hiển thị LyDoTuChoi khi TU_CHOI và trạng thái phiếu đặt', async () => {
    const server = await createServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'custom',
    });
    try {
      const RefundDetailModal = (await server.ssrLoadModule('/src/pages/Admin/Transactions/RefundDetailModal.jsx')).default;
      const html = renderToStaticMarkup(createElement(RefundDetailModal, {
        isDetailModalOpen: true,
        setIsDetailModalOpen() {},
        handleOpenApproveConfirm() {},
        handleOpenRejectModal() {},
        activeRefund: {
          MaHoanTien: 'ht-1',
          SoTienHoan: 180000,
          TrangThai: 'TU_CHOI',
          LyDo: 'Đổi lịch xem',
          LyDoTuChoi: 'Đã quá hạn 60 phút trước giờ chiếu',
          GiaoDich: {
            MaGiaoDich: 'gd-1',
            PhuongThuc: 'PAYOS',
            PhieuDatVe: { MaPhieuDat: 'pd-1', TrangThai: 'DA_THANH_TOAN', ChiTietDatVes: [] },
          },
        },
      }));

      assert.match(html, /Đã quá hạn 60 phút trước giờ chiếu/);
      assert.match(html, /Đã thanh toán/);
      assert.match(html, /LyDoTuChoi/);
    } finally {
      await server.close();
    }
  });
});
