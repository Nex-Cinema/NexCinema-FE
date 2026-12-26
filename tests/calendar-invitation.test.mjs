import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

let server;
let calendar;
before(async () => {
  server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' });
  calendar = await server.ssrLoadModule('/src/components/Client/TicketCalendar.jsx');
});
after(async () => { await server?.close(); });

const paid = {
  TrangThai: 'DA_THANH_TOAN',
  Phim: {
    MaSuatChieu: 'test-slot', TenPhim: 'Phim thử', ThoiLuong: 100,
    NgayChieu: '2099-12-15', GioChieu: '21:30',
  },
};
const UID = '26ed08ec-dc8a-4c39-b8d6-74ec27cc7c52@example.test';
const render = (Component, booking) => renderToStaticMarkup(createElement(Component, { booking }));

test('the receipt offers native RSVP guidance and manual download only for eligible bookings', () => {
  for (const TrangThai of ['CHO_GUI', 'DA_GUI']) {
    const booking = { ...paid, LoiMoiLich: { UID, TrangThai } };
    assert.match(render(calendar.CalendarInvitationHint, booking), /“Có” \(Yes\).*Google Calendar/);
    assert.match(render(calendar.default, booking), /Tải lịch \(\.ics\)/);
  }
  const failed = { ...paid, LoiMoiLich: { UID, TrangThai: 'KHONG_GUI' } };
  assert.match(render(calendar.CalendarInvitationHint, failed), /Chưa gửi được thư mời/);
  assert.match(render(calendar.default, failed), /Tải lịch/);
});

test('legacy, demo, checked-in and cancelled bookings never suggest looking for a new email', () => {
  const booking = { ...paid, LoiMoiLich: { UID, TrangThai: 'DA_GUI' } };
  for (const patch of [{ GiaLap: true }, { demo: true }, { DaCheckIn: true }, { LoiMoiLich: null },
    { TrangThai: 'DA_HUY' }, { TrangThai: 'CHO_HOAN_TIEN' }, { Phim: { ...paid.Phim, NgayChieu: '2001-01-01' } }]) {
    assert.equal(render(calendar.CalendarInvitationHint, { ...booking, ...patch }), '');
  }
  assert.match(render(calendar.default, paid), /Thêm vào lịch/);
});
