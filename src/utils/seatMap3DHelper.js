import {
  compareRows,
  getSeatColumn,
  getSeatRow,
  isAislePosition,
  parseSeatMapStructure,
  rowNumber,
} from './seatMapHelper.js';

export const CAMERA_CONSTRAINTS = Object.freeze({
  minAzimuthAngle: -Infinity,
  maxAzimuthAngle: Infinity,
  minPolarAngle: 0.035,
  maxPolarAngle: 1.38,
  dragThresholdPx: 6,
});

export const SEAT_3D_DIMENSIONS = Object.freeze({
  // Approximate metres. The booking API supplies physical cells, not a surveyed room.
  colSpacing: 0.93,
  rowSpacing: 1.38,
  stepHeight: 0.29,
  screenOffsetZ: 4.4,
});

export const SEAT_3D_PALETTE = Object.freeze({
  standard: { fill: 0xb51d35, accent: 0xfa455b, text: '#fff8ed' },
  vip: { fill: 0xac2530, accent: 0xffc575, text: '#ffdd96' },
  couple: { fill: 0x8c2b52, accent: 0xfda8cf, text: '#ffe2ed' },
  selected: { fill: 0xff4533, accent: 0xff6943, text: '#ffffff' },
  sold: { fill: 0x303540, accent: 0x66656f, text: '#b5b8c1' },
  held: { fill: 0x235369, accent: 0x89c7d4, text: '#beecfe' },
  maintenance: { fill: 0x3a383d, accent: 0x817d82, text: '#c7c8ce' },
});

export const getSeat3DId = (seat, rowName = '', colNumber = '') =>
  seat?.MaGheSuatChieu || seat?.MaGhe || `${rowName}-${colNumber}`;

/**
 * Xác định nhóm ghế từ tên loại ghế.
 *
 * @param {string} [typeName]
 * @returns {'standard' | 'vip' | 'couple'}
 */
export const getSeat3DKind = (typeName = '') => {
  const normalized = String(typeName).toUpperCase();
  if (normalized.includes('ĐÔI') || normalized.includes('COUPLE') || normalized.includes('SWEETBOX')) {
    return 'couple';
  }
  if (normalized.includes('VIP')) {
    return 'vip';
  }
  return 'standard';
};

/**
 * Chuẩn hóa trạng thái ghế từ API sang trạng thái hiển thị.
 *
 * @param {object} seat
 * @returns {'available' | 'held' | 'sold' | 'maintenance'}
 */
export const getSeat3DState = seat => {
  if (seat?.TrangThai === 'DA_DAT') return 'sold';
  if (seat?.TrangThai === 'DANG_GIU') return 'held';
  if (seat?.TrangThai === 'TRONG' && seat?.MaGheSuatChieu && seat.KhaDung !== false && seat.KhaDung !== 0)
    return 'available';
  return 'maintenance';
};

/**
 * Tính trạng thái trực quan 3D của một ghế dựa trên lựa chọn và hover.
 *
 * @param {object} seat
 * @param {boolean} isSelected
 * @param {boolean} [isHovered=false]
 */
export const getSeat3DVisualState = (seat, isSelected, isHovered = false) => {
  const kind = Number(seat?.DoRongCot) > 1 ? 'couple' : getSeat3DKind(seat?.TenLoaiGhe);
  const state = getSeat3DState(seat);
  const selectable = state === 'available';
  const activeSelected = isSelected && selectable;

  let palette = SEAT_3D_PALETTE[kind];
  if (activeSelected) {
    palette = SEAT_3D_PALETTE.selected;
  } else if (state === 'sold') {
    palette = SEAT_3D_PALETTE.sold;
  } else if (state === 'held') {
    palette = SEAT_3D_PALETTE.held;
  } else if (state === 'maintenance') {
    palette = SEAT_3D_PALETTE.maintenance;
  }

  return {
    kind,
    state,
    palette,
    selectable,
    elevationY: activeSelected ? 0.035 : isHovered && selectable ? 0.016 : 0,
  };
};

const safeParseStructure = value => {
  try {
    return parseSeatMapStructure(value);
  } catch {
    return { aisles: { rows: [], cols: [], custom: [] }, couples: [] };
  }
};

/**
 * Tính toàn bộ tọa độ 3D cho phòng chiếu (ghế đơn, ghế đôi, lối đi, bậc thang, màn hình và camera).
 *
 * @param {object | null} data - Payload trả về từ GET /suat-chieu/:id/ghe.
 */
export const buildSeatMap3DLayout = data => {
  const seatsList = Array.isArray(data?.Ghe) ? data.Ghe : [];
  if (!data || seatsList.length === 0) {
    return {
      seats: [],
      rows: [],
      totalRows: 0,
      totalColumns: 0,
      screen: null,
      camera: {
        target: { x: 0, y: 0.5, z: 0 },
        position: { x: 0, y: 7, z: 10 },
        defaultDistance: 12,
        minDistance: 5,
        maxDistance: 22,
      },
    };
  }

  const declaredRows = Number(data.SoDoGhe?.TongHang);
  const declaredColumns = Number(data.SoDoGhe?.TongCot);
  const grouped = seatsList.reduce((result, seat) => {
    const row = getSeatRow(seat);
    const col = getSeatColumn(seat);
    if (!/^[A-Z]+$/.test(row) || !Number.isSafeInteger(col) || col < 1) return result;
    const rowIndex = rowNumber(row);
    const span = Number(seat.DoRongCot ?? 1);
    if (!Number.isSafeInteger(span) || span < 1 || span > 2) return result;
    if ((declaredRows > 0 && rowIndex > declaredRows) ||
        (declaredColumns > 0 && col + span - 1 > declaredColumns)) return result;
    result[row] ||= {};
    result[row][col] = seat;
    return result;
  }, {});

  const sortedRows = Object.entries(grouped).sort(([a], [b]) => compareRows(a, b));
  if (!sortedRows.length) return buildSeatMap3DLayout(null);
  const { colSpacing, rowSpacing, stepHeight } = SEAT_3D_DIMENSIONS;
  const structure = safeParseStructure(data.SoDoGhe?.CauTruc);
  const totalColumns =
    declaredColumns ||
    Math.max(
      ...Object.values(grouped).flatMap(cols =>
        Object.values(cols).map(s => getSeatColumn(s) + (Number(s.DoRongCot) || 1) - 1),
      ),
    );
  // An aisle can occupy a whole row with no record in Ghe. Do not reindex E to D.
  const totalRows = declaredRows || rowNumber(sortedRows.at(-1)[0]);
  // Bad labels such as a whole movie title must not allocate thousands of tiers.
  if (![totalColumns, totalRows].every(n => Number.isSafeInteger(n) && n > 0 && n <= 256)) {
    return buildSeatMap3DLayout(null);
  }
  const width = totalColumns * colSpacing;
  const seats = [];
  const rows = [];
  for (const [rowName, columns] of sortedRows) {
    const rowIndex = rowNumber(rowName) - 1;
    const z = (rowIndex - (totalRows - 1) / 2) * rowSpacing;
    const y = rowIndex * stepHeight;
    const row = { rowName, rowIndex, y, z, seats: [] };
    let nextColumn = 0;
    for (const seat of Object.values(columns)) {
      const colIndex = getSeatColumn(seat) - 1;
      const span = Math.max(1, Number(seat.DoRongCot) || 1);
      if (colIndex < nextColumn || isAislePosition(structure, rowIndex, colIndex)) continue;
      nextColumn = colIndex + span;
      const x = (colIndex + span / 2 - totalColumns / 2) * colSpacing;
      const item = {
        id: getSeat3DId(seat, rowName, colIndex + 1),
        label: seat.TenGhe || `${rowName}${colIndex + 1}`,
        capacity: Math.max(1, Number(seat.SucChua) || 1),
        kind: span > 1 ? 'couple' : getSeat3DKind(seat.TenLoaiGhe),
        state: getSeat3DState(seat),
        seat,
        rowName,
        rowIndex,
        colIndex,
        span,
        position: { x, y, z },
      };
      seats.push(item);
      row.seats.push(item);
    }
    if (row.seats.length) rows.push(row);
  }
  if (!seats.length) return buildSeatMap3DLayout(null);

  const back = ((totalRows - 1) * rowSpacing) / 2;
  const rise = (totalRows - 1) * stepHeight;
  const screenWidth = Math.max(8.2, width + 1.25);
  const screenHeight = screenWidth / 2.15;
  const distance = Math.max(SEAT_3D_DIMENSIONS.screenOffsetZ, screenWidth * 0.49);
  const screen = {
    width: screenWidth,
    height: screenHeight,
    aspectRatio: 2.15,
    position: { x: 0, y: 1.15 + rise * 0.11 + screenHeight / 2, z: -back - distance },
  };
  const frontZ = screen.position.z - 0.45;
  const backZ = back + 2.6;
  const room = {
    width: Math.max(width + 3.5, screenWidth + 1.7),
    depth: backZ - frontZ,
    height: Math.max(screen.position.y + screen.height / 2 + 0.9, rise + 3.4),
    frontZ,
    backZ,
    centerZ: (frontZ + backZ) / 2,
    back,
    rise,
    bankWidth: width,
  };
  const camera = {
    target: { x: 0, y: rise / 2 + 0.8, z: 0 },
    defaultDistance: Math.max(5, back + 3.3, width * 0.9),
  };
  camera.position = getCameraPresetPosition(camera);
  return { seats, rows, totalRows, totalColumns, screen, room, camera };
};

// Older responses may omit dimensions or send null/zero. Use the same physical
// grid for 2D, the 3D view and the call's seat validation before selecting.
export const withSeatMapDimensions = data => {
  const grid = data?.SoDoGhe;
  if (!data?.Ghe?.length || (Number(grid?.TongHang) > 0 && Number(grid?.TongCot) > 0)) return data;
  const { totalRows, totalColumns } = buildSeatMap3DLayout(data);
  if (!totalRows || !totalColumns) return data;
  return { ...data, SoDoGhe: { ...grid, TongHang: totalRows, TongCot: totalColumns } };
};

// In a loveseat, sit in the chosen cushion rather than hovering on its centre seam.
export const getSeatPovCamera = (seatItem, screen, side = 0) => {
  if (!seatItem?.position || !screen) return null;
  const { x, y, z } = seatItem.position;
  const shift = ((seatItem.span - 1) * SEAT_3D_DIMENSIONS.colSpacing) / 2;
  const eye = { x: x + side * shift, y: y + 1.21, z: z + 0.013 };
  const dx = screen.position.x - eye.x;
  const dy = screen.position.y - eye.y;
  const distance = eye.z - screen.position.z;
  const length = Math.hypot(dx, dy, distance);
  const angle = Math.atan2(dx + screen.width / 2, distance) - Math.atan2(dx - screen.width / 2, distance);
  return {
    position: {
      x: eye.x - (dx / length) * 0.02,
      y: eye.y - (dy / length) * 0.02,
      z: eye.z + (distance / length) * 0.02,
    },
    target: eye,
    lookAt: screen.position,
    screenAngle: Math.round((angle * 180) / Math.PI),
    offCenter: Math.round((Math.atan2(Math.abs(dx), distance) * 180) / Math.PI),
  };
};

export const PRESET_ANGLES = {
  center: [0, 0.48],
  left: [-0.82, 0.48],
  right: [0.82, 0.48],
  back: [Math.PI, 0.45],
  top: [0, 1.48],
};

export const getCameraPresetPosition = ({ target, defaultDistance }, preset = 'center') => {
  const [yaw, elevation] = PRESET_ANGLES[preset] ?? PRESET_ANGLES.center;
  return {
    x: target.x + defaultDistance * Math.sin(yaw) * Math.cos(elevation),
    y: target.y + defaultDistance * Math.sin(elevation),
    z: target.z + defaultDistance * Math.cos(yaw) * Math.cos(elevation),
  };
};
// A double seat has a single booking ID and two physical eye positions.
export const seatViewPositions = layout => layout.seats.flatMap(s => s.span === 2
  ? [-1, 1].map(side => ({ id: s.id, side, label: `${s.rowName}${s.colIndex + (side < 0 ? 1 : 2)}` }))
  : [{ id: s.id, side: 0, label: s.label }]);

export const defaultSeatView = { preset: 'center', label: null, dim: false, audience: true };
