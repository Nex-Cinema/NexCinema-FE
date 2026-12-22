import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

let server;
let buildSeatMap3DLayout;
let CAMERA_CONSTRAINTS;
let getCameraPresetPosition;
let getSeat3DVisualState;
let SEAT_3D_PALETTE;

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
  SEAT_3D_PALETTE = mod.SEAT_3D_PALETTE;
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

  // Màn hình nằm phía trước hàng A (z nhỏ hơn)
  assert.ok(layout.screen.position.z < seatA1.position.z);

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
});
