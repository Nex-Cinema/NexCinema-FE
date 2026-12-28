import assert from 'node:assert/strict';
import { test } from 'node:test';
import { refreshSeats } from '../src/utils/seatRefresh.js';
import { ticketActions } from '../src/utils/ticketActions.js';

const map = {
  SuatChieu: { GioChieu: '20:15', NgayChieu: '2027-01-01' }, Phim: { MaPhim: 'm1' },
  PhongChieu: { MaPhongChieu: 'room' }, SoDoGhe: { TongCot: 4 },
  Ghe: [1, 2, 3, 4].map(i => ({
    MaGheSuatChieu: String(i), TenGhe: 'A' + i, TrangThai: 'TRONG', GiaVeTinhToan: 85000, SucChua: 1,
  })),
};
const selection = map.Ghe.slice(1, 3);
const change = (index, update) => {
  const next = structuredClone(map);
  Object.assign(next.Ghe[index], update);
  return refreshSeats(map, next, selection);
};

test('holds and price changes elsewhere keep an active selection', () => {
  assert.equal(change(0, {}), null);
  assert.deepEqual(change(0, { TrangThai: 'DANG_GIU' }), { layout: false, selection });
  assert.deepEqual(change(3, { GiaVeTinhToan: 123000 }), { layout: false, selection });
});

test('changed capacity, price, location or availability removes the whole party', () => {
  for (const update of [
    { TrangThai: 'BAO_TRI' }, { TrangThai: 'DA_DAT' }, { GiaVeTinhToan: 84000 }, { TenGhe: 'A1–A2' }, { SucChua: 2 },
  ]) assert.deepEqual(change(1, update).selection, []);
  assert.equal(change(2, { TenGhe: 'B2' }).layout, true);
});

test('refund buttons follow paid status, actual server deadline, check-in and prior requests', () => {
  const record = { MaPhieuDat: 'ticket', TrangThai: 'DA_THANH_TOAN', Phim: map.SuatChieu, HanHuyVe: '2027-01-01T12:15:00Z' };
  const until = new Date(record.HanHuyVe);
  assert.equal(ticketActions(record, [], until).cancel, true);
  assert.equal(ticketActions(record, [], new Date(until.getTime() + 1)).cancel, false);
  for (const update of [{ GiaLap: true }, { DaCheckIn: true }, { TrangThai: 'DA_HUY' }, { TrangThai: 'CHO_HOAN_TIEN' }]) {
    assert.equal(ticketActions({ ...record, ...update }, [], until).cancel, false);
  }
  for (const unavailable of [null, undefined]) {
    const pending = ticketActions(record, unavailable, until);
    assert(!pending.cancel && !pending.resubmit && !pending.deadline);
  }
  const refund = status => ({ TrangThai: status, PhieuDatVe: record });
  const rejected = ticketActions(record, [refund('TU_CHOI')], until);
  assert(rejected.resubmit && !rejected.cancel);
  const pending = ticketActions(record, [refund('TU_CHOI'), refund('CHO_XU_LY')], until);
  assert(!pending.resubmit && !pending.cancel);
});

test('refreshing just the trailer updates the screen without clearing the current seats', () => {
  for (const update of [{ Trailer: 'https://youtu.be/irVNGjRFZGk' }, { Trailer3D: '/trailers/custom.mp4' }]) {
    const next = { ...map, Phim: { ...map.Phim, ...update } };
    assert.deepEqual(refreshSeats(map, next, selection), { layout: false, selection });
    assert.equal(refreshSeats(next, next, selection), null);
  }
});
