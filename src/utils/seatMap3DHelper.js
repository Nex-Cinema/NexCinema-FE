import { isAislePosition, parseSeatMapStructure } from './seatMapHelper';

export const CAMERA_CONSTRAINTS = Object.freeze({
  minAzimuthAngle: -Infinity,
  maxAzimuthAngle: Infinity,
  minPolarAngle: 0.28,
  maxPolarAngle: Math.PI / 2.25,
  dragThresholdPx: 6,
});

export const SEAT_3D_DIMENSIONS = Object.freeze({
  colSpacing: 1.24,
  rowSpacing: 1.48,
  stepHeight: 0.24,
  screenOffsetZ: 3.6,
});

export const SEAT_3D_PALETTE = Object.freeze({
  standard: { fill: 0xe8f0fe, accent: 0x5b7bb2, text: '#233A62' },
  vip: { fill: 0xfff0b8, accent: 0xd97706, text: '#78350F' },
  couple: { fill: 0xede9fe, accent: 0x7c3aed, text: '#4C1D95' },
  selected: { fill: 0xd71920, accent: 0x991b1b, text: '#FFFFFF' },
  sold: { fill: 0xcbd5e1, accent: 0x64748b, text: '#334155' },
  held: { fill: 0xcffafe, accent: 0x0891b2, text: '#155E75' },
});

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
 * @returns {'available' | 'held' | 'sold'}
 */
export const getSeat3DState = (seat) => {
  if (seat?.TrangThai === 'DA_DAT') return 'sold';
  if (seat?.TrangThai === 'DANG_GIU') return 'held';
  return 'available';
};

/**
 * Tính trạng thái trực quan 3D của một ghế dựa trên lựa chọn và hover.
 *
 * @param {object} seat
 * @param {boolean} isSelected
 * @param {boolean} [isHovered=false]
 */
export const getSeat3DVisualState = (seat, isSelected, isHovered = false) => {
  const kind = getSeat3DKind(seat?.TenLoaiGhe);
  const state = getSeat3DState(seat);
  const selectable = state === 'available';

  let palette = SEAT_3D_PALETTE[kind];
  if (isSelected) {
    palette = SEAT_3D_PALETTE.selected;
  } else if (state === 'sold') {
    palette = SEAT_3D_PALETTE.sold;
  } else if (state === 'held') {
    palette = SEAT_3D_PALETTE.held;
  }

  return {
    kind,
    state,
    palette,
    selectable,
    elevationY: isSelected ? 0.14 : (isHovered && selectable ? 0.07 : 0),
    scale: isSelected ? 1.03 : (isHovered && selectable ? 1.02 : 1),
  };
};

const safeParseStructure = (value) => {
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
export const buildSeatMap3DLayout = (data) => {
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

  const grouped = seatsList.reduce((result, seat) => {
    const row = String(seat.TenGhe || '').charAt(0);
    const col = Number(seat.SoThuTu || Number.parseInt(String(seat.TenGhe || '').slice(1), 10));
    if (!row || !Number.isFinite(col)) return result;
    result[row] ||= {};
    result[row][col] = seat;
    return result;
  }, {});

  const sortedRows = Object.entries(grouped).sort(([a], [b]) => a.localeCompare(b));
  const totalRows = sortedRows.length;
  const totalColumns = Math.max(1, Number(data?.SoDoGhe?.TongCot) || 1);
  const structure = safeParseStructure(data?.SoDoGhe?.CauTruc);

  const { colSpacing, rowSpacing, stepHeight, screenOffsetZ } = SEAT_3D_DIMENSIONS;
  const halfCols = (totalColumns - 1) / 2;
  const halfRows = (totalRows - 1) / 2;
  const roomWidth = totalColumns * colSpacing;

  const seats = [];
  const rows = [];

  sortedRows.forEach(([rowName, columns], rowIndex) => {
    const z = (rowIndex - halfRows) * rowSpacing;
    const y = rowIndex * stepHeight;

    rows.push({
      rowName,
      rowIndex,
      y,
      z,
      width: roomWidth + 1.1,
      depth: rowSpacing,
      leftLabelX: -(roomWidth / 2) - 0.85,
      rightLabelX: (roomWidth / 2) + 0.85,
    });

    for (let colIndex = 0; colIndex < totalColumns; colIndex += 1) {
      const colNumber = colIndex + 1;
      const seat = columns[colNumber];
      const coveringSeat = Object.values(columns).find((item) => {
        const start = Number(item.SoThuTu || Number.parseInt(String(item.TenGhe || '').slice(1), 10));
        return start < colNumber && start + (Number(item.DoRongCot) || 1) > colNumber;
      });
      if (coveringSeat) continue;
      if (!seat || isAislePosition(structure, rowIndex, colIndex)) continue;

      const span = Math.max(1, Number(seat.DoRongCot) || 1);
      const capacity = Math.max(1, Number(seat.SucChua) || 1);
      const centerCol = colIndex + (span - 1) / 2;
      const x = (centerCol - halfCols) * colSpacing;

      seats.push({
        id: seat.MaGheSuatChieu,
        seat,
        label: seat.TenGhe,
        rowName,
        rowIndex,
        colIndex,
        span,
        capacity,
        kind: getSeat3DKind(seat.TenLoaiGhe),
        state: getSeat3DState(seat),
        position: { x, y, z },
      });
    }
  });

  const frontRowZ = rows[0]?.z ?? 0;
  const screenWidth = Math.max(roomWidth + 1.6, 7.2);
  const screenHeight = Math.min(Math.max(screenWidth * 0.3, 2.5), 4.2);
  const screen = {
    width: screenWidth,
    height: screenHeight,
    position: {
      x: 0,
      y: screenHeight / 2 + 0.55,
      z: frontRowZ - screenOffsetZ,
    },
  };

  const roomDepth = totalRows * rowSpacing;
  const spanRadius = Math.max(roomWidth, roomDepth + 2);
  const target = {
    x: 0,
    y: ((totalRows - 1) * stepHeight) / 2 + 0.35,
    z: -0.35,
  };
  const defaultDistance = Math.max(spanRadius * 1.15 + 3.2, 9.8);
  const minDistance = Math.max(spanRadius * 0.45, 4.5);
  const maxDistance = Math.max(spanRadius * 2.2 + 6, 20);

  const defaultPos = getCameraPresetPosition({ target, defaultDistance }, 'center');

  return {
    seats,
    rows,
    totalRows,
    totalColumns,
    screen,
    camera: {
      target,
      position: defaultPos,
      defaultDistance,
      minDistance,
      maxDistance,
    },
  };
};

/**
 * Tính vị trí camera cho từng góc nhìn đặt sẵn trong không gian xoay 360° hướng vào sơ đồ ghế.
 *
 * @param {{ target: { x: number, y: number, z: number }, defaultDistance: number }} cameraConfig
 * @param {'left' | 'center' | 'right' | 'back' | 'top'} [preset='center']
 */
export const getCameraPresetPosition = (cameraConfig, preset = 'center') => {
  const { target, defaultDistance } = cameraConfig;
  const presets = {
    left: { azimuth: -Math.PI / 3, polar: 1.02, distanceScale: 1.05 },
    center: { azimuth: 0, polar: 0.96, distanceScale: 1 },
    right: { azimuth: Math.PI / 3, polar: 1.02, distanceScale: 1.05 },
    back: { azimuth: Math.PI, polar: 0.96, distanceScale: 1.05 },
    top: { azimuth: 0, polar: 0.38, distanceScale: 1.08 },
  };
  const chosen = presets[preset] || presets.center;
  const clampedAzimuth = Math.min(
    CAMERA_CONSTRAINTS.maxAzimuthAngle,
    Math.max(CAMERA_CONSTRAINTS.minAzimuthAngle, chosen.azimuth),
  );
  const clampedPolar = Math.min(
    CAMERA_CONSTRAINTS.maxPolarAngle,
    Math.max(CAMERA_CONSTRAINTS.minPolarAngle, chosen.polar),
  );
  const radius = defaultDistance * chosen.distanceScale;

  return {
    x: target.x + radius * Math.sin(clampedPolar) * Math.sin(clampedAzimuth),
    y: target.y + radius * Math.cos(clampedPolar),
    z: target.z + radius * Math.sin(clampedPolar) * Math.cos(clampedAzimuth),
  };
};
