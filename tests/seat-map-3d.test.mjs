import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'vite';

let server;
let buildSeatMap3DLayout;
let CAMERA_CONSTRAINTS;
let getCameraPresetPosition;
let getSeat3DVisualState;
let getSeatPovCamera;
let SEAT_3D_PALETTE;
let getYoutubeEmbedUrl;
let applySeatStatusDelta;
let splitConflictingSelectedSeats;
let resolveSocketServerUrl;

const sampleSeatMap = {
  SoDoGhe: {
    TongHang: 3,
    TongCot: 4,
    CauTruc: JSON.stringify({
      aisles: { rows: [], cols: [3], custom: [] },
      couples: [{ row: 3, startCol: 1 }],
    }),
  },
  Ghe: [
    { MaGheSuatChieu: 's-a1', TenGhe: 'A1', SoThuTu: 1, DoRongCot: 1, SucChua: 1, TenLoaiGhe: 'Thường', TrangThai: 'TRONG', GiaVeTinhToan: 75000 },
    { MaGheSuatChieu: 's-a2', TenGhe: 'A2', SoThuTu: 2, DoRongCot: 1, SucChua: 1, TenLoaiGhe: 'Thường', TrangThai: 'DA_DAT', GiaVeTinhToan: 75000 },
    { MaGheSuatChieu: 's-a4', TenGhe: 'A4', SoThuTu: 4, DoRongCot: 1, SucChua: 1, TenLoaiGhe: 'Thường', TrangThai: 'DANG_GIU', GiaVeTinhToan: 75000 },
    { MaGheSuatChieu: 's-b1', TenGhe: 'B1', SoThuTu: 1, DoRongCot: 1, SucChua: 1, TenLoaiGhe: 'VIP', TrangThai: 'TRONG', GiaVeTinhToan: 95000 },
    { MaGheSuatChieu: 's-c12', TenGhe: 'C1-C2', SoThuTu: 1, DoRongCot: 2, SucChua: 2, TenLoaiGhe: 'Ghế đôi', TrangThai: 'TRONG', GiaVeTinhToan: 190000 },
  ],
};

before(async () => {
  server = await createServer({
    server: { middlewareMode: true, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true },
    appType: 'custom',
  });
  const mod = await server.ssrLoadModule('/src/utils/seatMap3DHelper.js');
  buildSeatMap3DLayout = mod.buildSeatMap3DLayout;
  CAMERA_CONSTRAINTS = mod.CAMERA_CONSTRAINTS;
  getCameraPresetPosition = mod.getCameraPresetPosition;
  getSeat3DVisualState = mod.getSeat3DVisualState;
  getSeatPovCamera = mod.getSeatPovCamera;
  SEAT_3D_PALETTE = mod.SEAT_3D_PALETTE;
  const videoMod = await server.ssrLoadModule('/src/utils/video.js');
  getYoutubeEmbedUrl = videoMod.getYoutubeEmbedUrl;
  const rtHookMod = await server.ssrLoadModule('/src/hooks/useShowtimeSeatRealtime.js');
  applySeatStatusDelta = rtHookMod.applySeatStatusDelta;
  splitConflictingSelectedSeats = rtHookMod.splitConflictingSelectedSeats;
  const socketClientMod = await server.ssrLoadModule('/src/services/socketClient.js');
  resolveSocketServerUrl = socketClientMod.resolveSocketServerUrl;
});

after(async () => {
  await server?.close();
});

test('buildSeatMap3DLayout computes tiered rows, couple seat center, aisles, and screen placement', () => {
  const layout = buildSeatMap3DLayout(sampleSeatMap);

  assert.equal(layout.totalRows, 3);
  assert.equal(layout.totalColumns, 4);
  assert.equal(layout.seats.length, 5);
  assert.ok(layout.screen, 'screen layout should be created');

  const seatA1 = layout.seats.find((item) => item.id === 's-a1');
  const seatA2 = layout.seats.find((item) => item.id === 's-a2');
  const seatB1 = layout.seats.find((item) => item.id === 's-b1');
  const seatC12 = layout.seats.find((item) => item.id === 's-c12');

  // Bậc thang tăng dần từ hàng A -> B -> C
  assert.ok(seatB1.position.y > seatA1.position.y);
  assert.ok(seatC12.position.y > seatB1.position.y);

  // Màn hình nằm phía trước hàng A, nâng cao bao quát và đúng tỉ lệ điện ảnh (~2:1)
  assert.ok(layout.screen.position.z < seatA1.position.z);
  assert.ok(layout.screen.height >= 3.8);
  assert.ok(layout.screen.position.y > 2.8);
  assert.ok(layout.screen.aspectRatio >= 1.8 && layout.screen.aspectRatio <= 2.3);
  assert.ok(layout.room.height > layout.screen.position.y + layout.screen.height / 2);

  // Ghế đôi C1-C2 có tâm nằm đúng giữa cột 1 và cột 2
  const expectedCoupleCenterX = (seatA1.position.x + seatA2.position.x) / 2;
  assert.ok(Math.abs(seatC12.position.x - expectedCoupleCenterX) < 1e-6);
  assert.equal(seatC12.span, 2);
  assert.equal(seatC12.capacity, 2);
  assert.equal(seatC12.kind, 'couple');
});

test('camera constraints allow full 360-degree horizontal orbit around the seat map', () => {
  assert.equal(CAMERA_CONSTRAINTS.minAzimuthAngle, -Infinity);
  assert.equal(CAMERA_CONSTRAINTS.maxAzimuthAngle, Infinity);

  const layout = buildSeatMap3DLayout(sampleSeatMap);
  const left = getCameraPresetPosition(layout.camera, 'left');
  const center = getCameraPresetPosition(layout.camera, 'center');
  const right = getCameraPresetPosition(layout.camera, 'right');
  const back = getCameraPresetPosition(layout.camera, 'back');

  assert.ok(left.x < center.x);
  assert.ok(right.x > center.x);
  assert.ok(center.z > layout.camera.target.z);
  assert.ok(back.z < layout.camera.target.z);
});

test('getSeat3DVisualState reflects selection, deselection, and locked seat states', () => {
  const vipSeat = sampleSeatMap.Ghe[3];
  const soldSeat = sampleSeatMap.Ghe[1];
  const heldSeat = sampleSeatMap.Ghe[2];

  const idleVip = getSeat3DVisualState(vipSeat, false, false);
  assert.equal(idleVip.selectable, true);
  assert.equal(idleVip.palette, SEAT_3D_PALETTE.vip);
  assert.equal(idleVip.elevationY, 0);

  const selectedVip = getSeat3DVisualState(vipSeat, true, false);
  assert.equal(selectedVip.palette, SEAT_3D_PALETTE.selected);
  assert.ok(selectedVip.elevationY > 0);

  const soldState = getSeat3DVisualState(soldSeat, false, true);
  assert.equal(soldState.selectable, false);
  assert.equal(soldState.palette, SEAT_3D_PALETTE.sold);
  assert.equal(soldState.elevationY, 0);

  const heldState = getSeat3DVisualState(heldSeat, false, false);
  assert.equal(heldState.selectable, false);
  assert.equal(heldState.palette, SEAT_3D_PALETTE.held);

  // Ghế đã đặt/bảo trì dù còn trong selectedIds vẫn không được hiện màu selected
  const soldSelectedState = getSeat3DVisualState(soldSeat, true, false);
  assert.equal(soldSelectedState.selectable, false);
  assert.equal(soldSelectedState.palette, SEAT_3D_PALETTE.sold);
  assert.equal(soldSelectedState.elevationY, 0);

  const maintenanceSeat = { MaGheSuatChieu: 's-m1', TenGhe: 'A3', TenLoaiGhe: 'Thường', TrangThai: 'BAO_TRI' };
  const maintenanceState = getSeat3DVisualState(maintenanceSeat, true, true);
  assert.equal(maintenanceState.state, 'maintenance');
  assert.equal(maintenanceState.selectable, false);
  assert.equal(maintenanceState.palette, SEAT_3D_PALETTE.maintenance);
});

test('buildSeatMap3DLayout assigns distinct fallback IDs and maintenance state when MaGheSuatChieu is null', () => {
  const layout = buildSeatMap3DLayout({
    SoDoGhe: { TongHang: 1, TongCot: 2, CauTruc: JSON.stringify({ aisles: { rows: [], cols: [], custom: [] } }) },
    Ghe: [
      { MaGheSuatChieu: null, MaGhe: null, TenGhe: 'A1', SoThuTu: 1, DoRongCot: 1, SucChua: 1, TenLoaiGhe: 'Thường', TrangThai: 'TRONG', GiaVeTinhToan: 75000 },
      { MaGheSuatChieu: null, MaGhe: null, TenGhe: 'A2', SoThuTu: 2, DoRongCot: 1, SucChua: 1, TenLoaiGhe: 'Thường', TrangThai: 'BAO_TRI', GiaVeTinhToan: 75000 },
    ],
  });

  assert.equal(layout.seats.length, 2);
  assert.notEqual(layout.seats[0].id, layout.seats[1].id);
  assert.equal(layout.seats[0].state, 'maintenance');
  assert.equal(layout.seats[1].state, 'maintenance');
});

test('getSeatPovCamera places camera at seat eye level aimed at the screen for 360 look-around', () => {
  const layout = buildSeatMap3DLayout(sampleSeatMap);
  const seatB1 = layout.seats.find((item) => item.id === 's-b1');

  assert.ok(layout.screen.position.z - layout.room.frontZ <= 1.0, 'screen should sit close to the front wall');

  const pov = getSeatPovCamera(seatB1, layout.screen);
  assert.equal(pov.target.x, seatB1.position.x);
  assert.ok(pov.target.y > seatB1.position.y + 1);
  // Camera đặt rất sát tâm mắt để kéo chuột xoay đầu nhìn xung quanh tại chỗ
  const orbitRadius = Math.hypot(
    pov.target.x - pov.position.x,
    pov.target.y - pov.position.y,
    pov.target.z - pov.position.z,
  );
  assert.ok(orbitRadius > 0 && orbitRadius < 0.05);
  assert.equal(pov.lookAt.x, layout.screen.position.x);
  assert.equal(pov.lookAt.y, layout.screen.position.y);
  assert.equal(pov.lookAt.z, layout.screen.position.z);
});

test('video helper converts YouTube URL to embed URL', () => {
  assert.equal(
    getYoutubeEmbedUrl('https://youtu.be/TcMBFSGVi1c'),
    'https://www.youtube-nocookie.com/embed/TcMBFSGVi1c?autoplay=1',
  );
  assert.equal(getYoutubeEmbedUrl(''), '');
});

test('realtime seat delta helpers merge status updates, handle BAO_TRI, and prune conflicting selections', () => {
  const updated = applySeatStatusDelta(sampleSeatMap, [
    { MaGheSuatChieu: 's-a1', TrangThai: 'DANG_GIU', ThoiGianGiuGhe: '2026-12-24T10:10:00.000Z' },
    { MaGheSuatChieu: 's-b1', TrangThai: 'BAO_TRI', ThoiGianGiuGhe: null },
  ]);

  assert.equal(updated.Ghe.find((s) => s.MaGheSuatChieu === 's-a1').TrangThai, 'DANG_GIU');
  const b1 = updated.Ghe.find((s) => s.MaGheSuatChieu === 's-b1');
  assert.equal(b1.TrangThai, 'BAO_TRI');
  const b1Visual = getSeat3DVisualState(b1, false, false);
  assert.equal(b1Visual.selectable, false);
  assert.equal(b1Visual.palette, SEAT_3D_PALETTE.maintenance);

  const noOp = applySeatStatusDelta(updated, [
    { MaGheSuatChieu: 's-a1', TrangThai: 'DANG_GIU', ThoiGianGiuGhe: '2026-12-24T10:10:00.000Z' },
  ]);
  assert.equal(noOp, updated, 'applySeatStatusDelta should return the exact same reference on no-op');

  const selected = [sampleSeatMap.Ghe[0], sampleSeatMap.Ghe[3], sampleSeatMap.Ghe[4]];
  const { remainingSeats, removedSeats } = splitConflictingSelectedSeats(selected, [
    { MaGheSuatChieu: 's-a1', TrangThai: 'DANG_GIU' },
    { MaGheSuatChieu: 's-b1', TrangThai: 'BAO_TRI' },
  ]);
  assert.deepEqual(removedSeats.map((s) => s.MaGheSuatChieu), ['s-a1', 's-b1']);
  assert.deepEqual(remainingSeats.map((s) => s.MaGheSuatChieu), ['s-c12']);

  assert.equal(resolveSocketServerUrl('', 'http://localhost:5000/api/v1'), 'http://localhost:5000');
  assert.equal(resolveSocketServerUrl('https://ws.nexcinema.vn/', 'http://localhost:5000/api/v1'), 'https://ws.nexcinema.vn');
});

test('socketClient disconnects idle singleton even while reconnecting', async () => {
  const socketSource = await readFile(new URL('../src/services/socketClient.js', import.meta.url), 'utf8');
  assert.match(socketSource, /if \(activeConsumers === 0 && socketInstance\)\s*\{\s*socketInstance\.disconnect\(\)/);
  assert.doesNotMatch(socketSource, /socketInstance\?\.connected/);
});
