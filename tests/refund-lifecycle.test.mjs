import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { formatShowtimeDate, getShowtimeStartFromBooking } from '../src/utils/showtimeHelper.js';
import {
  REFUND_CUTOFF_MINUTES,
  canRequestBookingRefund,
  getLatestRefundForBooking,
  isRefundWindowClosed,
  isUpcomingBooking,
} from '../src/utils/refundLifecycleHelper.js';

describe('refundLifecycleHelper', () => {
  const now = new Date('2026-12-23T10:00:00.000Z');
  const in30Min = new Date('2026-12-23T10:30:00.000Z');
  const in60Min = new Date('2026-12-23T11:00:00.000Z');
  const in2Hours = new Date('2026-12-23T12:00:00.000Z');
  const past1Hour = new Date('2026-12-23T09:00:00.000Z');

  it('giữ vé sắp chiếu DA_THANH_TOAN và CHO_HOAN_TIEN ở tab Vé sắp xem', () => {
    assert.equal(isUpcomingBooking({ TrangThai: 'DA_THANH_TOAN' }, in2Hours, now), true);
    assert.equal(isUpcomingBooking({ TrangThai: 'CHO_HOAN_TIEN' }, in2Hours, now), true);
    assert.equal(isUpcomingBooking({ TrangThai: 'DA_HUY' }, in2Hours, now), false);
    assert.equal(isUpcomingBooking({ TrangThai: 'HET_HAN' }, in2Hours, now), false);
    assert.equal(isUpcomingBooking({ TrangThai: 'DA_THANH_TOAN' }, past1Hour, now), false);
    assert.equal(isUpcomingBooking({ TrangThai: 'CHO_HOAN_TIEN' }, past1Hour, now), false);
  });

  it('ưu tiên bản ghi CHO_XU_LY/DA_HOAN, nếu không có thì lấy bản mới nhất theo NgayTao', () => {
    const refunds = [
      { MaHoanTien: 'r1', TrangThai: 'TU_CHOI', NgayTao: '2026-12-23T08:00:00.000Z', PhieuDatVe: { MaPhieuDat: 'b1' } },
      { MaHoanTien: 'r2', TrangThai: 'TU_CHOI', NgayTao: '2026-12-23T09:30:00.000Z', PhieuDatVe: { MaPhieuDat: 'b1' } },
      { MaHoanTien: 'r3', TrangThai: 'CHO_XU_LY', NgayTao: '2026-12-23T09:00:00.000Z', PhieuDatVe: { MaPhieuDat: 'b1' } },
      { MaHoanTien: 'r4', TrangThai: 'TU_CHOI', NgayTao: '2026-12-23T09:45:00.000Z', PhieuDatVe: { MaPhieuDat: 'b2' } },
      { MaHoanTien: 'r5', TrangThai: 'TU_CHOI', NgayTao: '2026-12-23T08:15:00.000Z', PhieuDatVe: { MaPhieuDat: 'b2' } },
    ];

    assert.equal(getLatestRefundForBooking(refunds, 'b1')?.MaHoanTien, 'r3');
    assert.equal(getLatestRefundForBooking(refunds, 'b2')?.MaHoanTien, 'r4');
    assert.equal(getLatestRefundForBooking(refunds, 'missing'), null);
  });

  it('kiểm tra đúng điều kiện >= 60 phút, chưa check-in và cho phép gửi lại sau TU_CHOI', () => {
    assert.equal(REFUND_CUTOFF_MINUTES, 60);

    const paid = { TrangThai: 'DA_THANH_TOAN', DaCheckIn: false };
    assert.equal(canRequestBookingRefund(paid, null, in60Min, now), true);
    assert.equal(canRequestBookingRefund(paid, null, in2Hours, now), true);
    assert.equal(canRequestBookingRefund(paid, null, in30Min, now), false);

    // Cho phép gửi lại khi yêu cầu trước bị TU_CHOI
    assert.equal(canRequestBookingRefund(paid, { TrangThai: 'TU_CHOI' }, in2Hours, now), true);

    // Chặn khi đang CHO_XU_LY hoặc đã DA_HOAN
    assert.equal(canRequestBookingRefund(paid, { TrangThai: 'CHO_XU_LY' }, in2Hours, now), false);
    assert.equal(canRequestBookingRefund(paid, { TrangThai: 'DA_HOAN' }, in2Hours, now), false);

    // Chặn khi đã soát vé (DaCheckIn = true)
    assert.equal(canRequestBookingRefund({ TrangThai: 'DA_THANH_TOAN', DaCheckIn: true }, null, in2Hours, now), false);

    // Không cho yêu cầu hoàn tiền trên DA_HUY hoặc CHO_HOAN_TIEN
    assert.equal(canRequestBookingRefund({ TrangThai: 'DA_HUY', DaCheckIn: false }, null, in2Hours, now), false);
    assert.equal(canRequestBookingRefund({ TrangThai: 'CHO_HOAN_TIEN', DaCheckIn: false }, null, in2Hours, now), false);
  });

  it('parse giờ chiếu theo múi giờ Việt Nam (+07:00) qua mốc 60 phút', () => {
    const booking = {
      TrangThai: 'DA_THANH_TOAN',
      DaCheckIn: false,
      Phim: {
        NgayChieu: '2026-12-23T00:00:00.000Z',
        GioChieu: '1970-01-01T19:00:00.000Z',
      },
    };
    const start = getShowtimeStartFromBooking(booking);
    assert.equal(start?.toISOString(), '2026-12-23T12:00:00.000Z');
    assert.equal(formatShowtimeDate(booking.Phim.NgayChieu), '23/12/2026');

    const at1759Ict = new Date('2026-12-23T10:59:00.000Z');
    const at1801Ict = new Date('2026-12-23T11:01:00.000Z');
    const at1905Ict = new Date('2026-12-23T12:05:00.000Z');

    assert.equal(canRequestBookingRefund(booking, null, start, at1759Ict), true);
    assert.equal(canRequestBookingRefund(booking, null, start, at1801Ict), false);
    assert.equal(isRefundWindowClosed(booking, null, start, at1801Ict), true);
    assert.equal(isUpcomingBooking(booking, start, at1905Ict), false);
  });

  it('parse đúng chuỗi TIME thuần và payload ChiTietDatVes[0].SuatChieu theo +07:00', () => {
    const pureTimeBooking = {
      Phim: {
        NgayChieu: '2026-12-23',
        GioChieu: '19:00:00',
      },
    };
    const shortTimeBooking = {
      Phim: {
        NgayChieu: '2026-12-23',
        GioChieu: '9:30',
      },
    };
    const detailShapeBooking = {
      ChiTietDatVes: [
        {
          SuatChieu: {
            NgayChieu: '2026-12-23T00:00:00.000Z',
            GioChieu: '19:30:00',
          },
        },
      ],
    };

    assert.equal(getShowtimeStartFromBooking(pureTimeBooking)?.toISOString(), '2026-12-23T12:00:00.000Z');
    assert.equal(getShowtimeStartFromBooking(shortTimeBooking)?.toISOString(), '2026-12-23T02:30:00.000Z');
    assert.equal(getShowtimeStartFromBooking(detailShapeBooking)?.toISOString(), '2026-12-23T12:30:00.000Z');
  });

  it('tie-breaker ổn định khi hai yêu cầu hoàn tiền trùng NgayTao', () => {
    const tied = [
      { MaHoanTien: 'r-01', TrangThai: 'TU_CHOI', NgayTao: '2026-12-23T09:00:00.000Z', NgayCapNhat: '2026-12-23T09:05:00.000Z', PhieuDatVe: { MaPhieuDat: 'b-tie' } },
      { MaHoanTien: 'r-02', TrangThai: 'TU_CHOI', NgayTao: '2026-12-23T09:00:00.000Z', NgayCapNhat: '2026-12-23T09:10:00.000Z', PhieuDatVe: { MaPhieuDat: 'b-tie' } },
    ];
    assert.equal(getLatestRefundForBooking(tied, 'b-tie')?.MaHoanTien, 'r-02');
  });

  it('nhận diện chính xác vé sắp chiếu đã quá hạn hủy (< 60 phút)', () => {
    const paid = { TrangThai: 'DA_THANH_TOAN', DaCheckIn: false };
    assert.equal(isRefundWindowClosed(paid, null, in30Min, now), true);
    assert.equal(isRefundWindowClosed(paid, null, in60Min, now), false);
    assert.equal(isRefundWindowClosed(paid, null, past1Hour, now), false);
    assert.equal(isRefundWindowClosed(paid, { TrangThai: 'CHO_XU_LY' }, in30Min, now), false);
    assert.equal(isRefundWindowClosed({ TrangThai: 'DA_THANH_TOAN', DaCheckIn: true }, null, in30Min, now), false);
  });
});
