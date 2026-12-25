import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { buildSeatMap3DLayout } from '../src/utils/seatMap3DHelper.js';
import { createServer } from 'vite';

let server;
let rules;

const makeSeat = (row, col, overrides = {}) => {
  const width = overrides.DoRongCot ?? 1;
  const label = width === 2 ? `${row}${col}-${col + 1}` : `${row}${col}`;
  return {
    MaGheSuatChieu: `${row}${col}`,
    TenGhe: label,
    _row: row,
    SoThuTu: col,
    DoRongCot: width,
    SucChua: width,
    TrangThai: 'TRONG',
    ThoiGianGiuGhe: null,
    ...overrides,
  };
};

const makeMap = (seats, structure = null) => ({
  SoDoGhe: { CauTruc: structure ? JSON.stringify(structure) : null },
  Ghe: seats,
});

before(async () => {
  server = await createServer({
    server: { middlewareMode: true, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true },
    appType: 'custom',
  });
  rules = await server.ssrLoadModule('/src/utils/seatSelectionRules.js');
});

after(async () => server?.close());

test('blocks leaving a single seat at edge, in the middle, or between selected seats', () => {
  const row = [1, 2, 3, 4, 5].map((col) => makeSeat('C', col));
  const map = makeMap(row);

  const edge = rules.findSingleSeatGapViolations(map, [row[1]]);
  assert.equal(edge.isValid, false);
  assert.deepEqual([...edge.invalidSeatKeys], ['C1']);
  assert.match(edge.message, /C1 sát mép hàng/);

  const betweenOwn = rules.findSingleSeatGapViolations(map, [row[0], row[2]]);
  assert.equal(betweenOwn.isValid, false);
  assert.deepEqual([...betweenOwn.invalidSeatKeys], ['C2']);
  assert.match(betweenOwn.message, /C2 ở giữa/);

  const withBooked = makeMap([
    makeSeat('C', 1, { TrangThai: 'DA_DAT' }),
    makeSeat('C', 2),
    makeSeat('C', 3),
    makeSeat('C', 4),
  ]);
  const betweenBooked = rules.findSingleSeatGapViolations(withBooked, [withBooked.Ghe[2]]);
  assert.equal(betweenBooked.isValid, false);
  assert.deepEqual([...betweenBooked.invalidSeatKeys], ['C2', 'C4']);
});

test('allows buying 1 seat when pre-selection pocket has exactly 2 adjacent normal seats', () => {
  const middlePocket = makeMap([
    makeSeat('C', 1, { TrangThai: 'DA_DAT' }),
    makeSeat('C', 2),
    makeSeat('C', 3),
    makeSeat('C', 4, { TrangThai: 'DA_DAT' }),
  ]);
  assert.equal(rules.findSingleSeatGapViolations(middlePocket, [middlePocket.Ghe[1]]).isValid, true);
  assert.equal(rules.findSingleSeatGapViolations(middlePocket, [middlePocket.Ghe[2]]).isValid, true);

  const edgePocket = makeMap([
    makeSeat('C', 1),
    makeSeat('C', 2),
    makeSeat('C', 3, { TrangThai: 'DA_DAT' }),
  ]);
  assert.equal(rules.findSingleSeatGapViolations(edgePocket, [edgePocket.Ghe[1]]).isValid, true);

  const threeSeatPocket = makeMap([
    makeSeat('C', 1, { TrangThai: 'DA_DAT' }),
    makeSeat('C', 2),
    makeSeat('C', 3),
    makeSeat('C', 4),
    makeSeat('C', 5, { TrangThai: 'DA_DAT' }),
  ]);
  assert.equal(rules.findSingleSeatGapViolations(threeSeatPocket, [threeSeatPocket.Ghe[2]]).isValid, false);
  assert.equal(rules.findSingleSeatGapViolations(threeSeatPocket, [threeSeatPocket.Ghe[1]]).isValid, true);
});

test('allows couple seats, pre-existing gaps, aisles, and ignores expired holds', () => {
  const coupleMap = makeMap([
    makeSeat('E', 1, { DoRongCot: 2, SucChua: 2 }),
    makeSeat('E', 3, { DoRongCot: 2, SucChua: 2 }),
    makeSeat('E', 5, { DoRongCot: 2, SucChua: 2 }),
  ]);
  assert.equal(rules.findSingleSeatGapViolations(coupleMap, [coupleMap.Ghe[1]]).isValid, true);

  const preExistingGap = makeMap([
    makeSeat('B', 1, { TrangThai: 'DA_DAT' }),
    makeSeat('B', 2),
    makeSeat('B', 3, { TrangThai: 'DA_DAT' }),
    makeSeat('B', 4),
    makeSeat('B', 5),
  ]);
  assert.equal(rules.findSingleSeatGapViolations(preExistingGap, [preExistingGap.Ghe[3], preExistingGap.Ghe[4]]).isValid, true);

  const aisleMap = makeMap([
    makeSeat('A', 1),
    makeSeat('A', 2),
    makeSeat('A', 4),
    makeSeat('A', 5),
  ]);
  assert.equal(rules.findSingleSeatGapViolations(aisleMap, [aisleMap.Ghe[0], aisleMap.Ghe[1]]).isValid, true);

  const expiredHoldMap = makeMap([
    makeSeat('D', 1, { TrangThai: 'DANG_GIU', ThoiGianGiuGhe: '2020-01-01T00:00:00.000Z' }),
    makeSeat('D', 2),
    makeSeat('D', 3),
    makeSeat('D', 4),
  ]);
  const nowMs = new Date('2026-12-25T00:00:00.000Z').getTime();
  assert.equal(rules.findSingleSeatGapViolations(expiredHoldMap, [expiredHoldMap.Ghe[2]], nowMs).isValid, false);
});

test('enforces MAX_CAPACITY_PER_BOOKING (8) by seat capacity (SucChua)', () => {
  const fourCouples = [1, 3, 5, 7].map((col) => makeSeat('E', col, { DoRongCot: 2, SucChua: 2 }));
  const extraSingle = makeSeat('A', 1, { SucChua: 1 });
  const extraCouple = makeSeat('E', 9, { DoRongCot: 2, SucChua: 2 });

  assert.equal(rules.getSelectedCapacity(fourCouples), 8);
  assert.equal(rules.canAddSeatWithinCapacity(fourCouples, extraSingle).allowed, false);
  assert.equal(rules.canAddSeatWithinCapacity(fourCouples.slice(0, 3), extraCouple).allowed, true);
  assert.equal(rules.canAddSeatWithinCapacity(fourCouples.slice(0, 3).concat(extraSingle), extraCouple).allowed, false);
});
test('2D and 3D maps distinguish A, Z and AA and lock seats missing a showtime ID', async () => {
  const SeatMap2D = (await server.ssrLoadModule('/src/components/Seats/SeatMap2D.jsx')).default;
  const data = { SoDoGhe: { TongCot: 2 }, Ghe: ['AA2', 'Z1', 'A1'].map(label => ({
    TenGhe: label, TrangThai: 'TRONG', SucChua: 1, GiaVeTinhToan: 50000,
    MaGheSuatChieu: label === 'AA2' ? null : label,
  })) };
  const html = renderToStaticMarkup(createElement(SeatMap2D, { data, selectedSeats: [] }));
  assert.match(html, /grid-row:1;grid-column:1/);
  assert.match(html, /grid-row:26;grid-column:1/);
  assert.match(html, /grid-row:27;grid-column:2/);
  const blocked = html.match(/<button[^>]*aria-label="Ghế AA2[^>]+>/)?.[0];
  assert.match(blocked, /disabled/);
  assert.match(blocked, /Không mở bán/);
  const layout = buildSeatMap3DLayout(data);
  assert.deepEqual(layout.rows.map(r => r.rowName), ['A', 'Z', 'AA']);
  assert.equal(layout.seats.find(s => s.label === 'AA2')?.state, 'maintenance');
});
