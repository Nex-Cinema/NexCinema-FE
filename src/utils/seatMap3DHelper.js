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
  rowSpacing: 1.52,
  stepHeight: 0.38,
  screenOffsetZ: 6.2,
});

export const SEAT_3D_PALETTE = Object.freeze({
  standard: { fill: 0xe8f0fe, accent: 0x5b7bb2, text: '#233A62' },
  vip: { fill: 0xfff0b8, accent: 0xd97706, text: '#78350F' },
  couple: { fill: 0xede9fe, accent: 0x7c3aed, text: '#4C1D95' },
  selected: { fill: 0xd71920, accent: 0x991b1b, text: '#FFFFFF' },
  sold: { fill: 0xcbd5e1, accent: 0x64748b, text: '#334155' },
  held: { fill: 0xcffafe, accent: 0x0891b2, text: '#155E75' },
  maintenance: { fill: 0x9ca3af, accent: 0x6b7280, text: '#374151' },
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
export const getSeat3DState = (seat) => {
  if (seat?.TrangThai === 'DA_DAT') return 'sold';
  if (seat?.TrangThai === 'DANG_GIU') return 'held';
  if (seat?.TrangThai === 'TRONG' && seat?.MaGheSuatChieu) return 'available';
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
  const kind = getSeat3DKind(seat?.TenLoaiGhe);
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
    elevationY: activeSelected ? 0.14 : (isHovered && selectable ? 0.07 : 0),
    scale: activeSelected ? 1.03 : (isHovered && selectable ? 1.02 : 1),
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
      leftLabelX: -(roomWidth / 2) - 0.15,
      rightLabelX: (roomWidth / 2) + 0.15,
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
        id: getSeat3DId(seat, rowName, colNumber),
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
  const backRow = rows[rows.length - 1];
  const backRowZ = backRow?.z ?? 0;
  const backRowY = backRow?.y ?? 0;

  // Màn hình chiếu chuẩn tỉ lệ điện ảnh 2.0:1, đặt xa hàng đầu và nâng cao bao quát toàn phòng
  const screenWidth = Math.max(roomWidth + 2.6, 9.0);
  const screenHeight = Math.min(Math.max(screenWidth / 2.0, 4.0), 6.8);
  const screenBottomY = Math.max(1.25, backRowY * 0.28 + 0.95);
  const screenZ = frontRowZ - screenOffsetZ;
  const screen = {
    width: screenWidth,
    height: screenHeight,
    aspectRatio: Number((screenWidth / screenHeight).toFixed(2)),
    position: {
      x: 0,
      y: screenBottomY + screenHeight / 2,
      z: screenZ,
    },
  };

  // Không gian phòng chiếu cân đối, trần cao; tường sau màn hình nằm sát phía sau màn hình chiếu
  const roomShellWidth = Math.max(roomWidth + 9.2, screenWidth + 5.6);
  const roomFrontZ = screenZ - 0.55;
  const roomBackZ = backRowZ + 8.0;
  const roomShellDepth = roomBackZ - roomFrontZ;
  const roomShellHeight = Math.max(screen.position.y + screenHeight / 2 + 4.2, backRowY + 8.4);
  const room = {
    width: roomShellWidth,
    depth: roomShellDepth,
    height: roomShellHeight,
    frontZ: roomFrontZ,
    backZ: roomBackZ,
    centerZ: (roomFrontZ + roomBackZ) / 2,
  };

  const roomDepth = totalRows * rowSpacing;
  const spanRadius = Math.max(roomWidth, roomDepth + 4.2);
  const target = {
    x: 0,
    y: backRowY * 0.45 + 1.35,
    z: -0.9,
  };

  // Cho phép camera lùi ra ngoài phòng vừa đủ (~4-6 đơn vị ngoài tường) để bao quát trọn căn phòng
  const roomDiagonal = Math.hypot(roomShellWidth, roomShellDepth);
  const defaultDistance = Math.max(spanRadius * 1.24 + 2.8, 11.8);
  const minDistance = Math.max(spanRadius * 0.42, 4.2);
  const maxDistance = Math.max(
    Math.min(roomDiagonal * 0.72 + 2.5, Math.max(roomShellWidth, roomShellDepth) * 0.92 + 3.5),
    defaultDistance + 4.5,
  );

  const defaultPos = getCameraPresetPosition({ target, defaultDistance }, 'center');

  return {
    seats,
    rows,
    totalRows,
    totalColumns,
    screen,
    room,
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
 * Tính vị trí camera và tâm xoay đặt ngay tại tầm mắt ghế để người dùng
 * nhìn thẳng ra màn hình ban đầu và có thể xoay đầu nhìn tự do 360° xung quanh phòng.
 *
 * @param {{ position: { x: number, y: number, z: number } }} seatItem
 * @param {{ position: { x: number, y: number, z: number } } | null} screen
 */
export const getSeatPovCamera = (seatItem, screen) => {
  if (!seatItem?.position) return null;
  const eyePosition = {
    x: seatItem.position.x,
    y: seatItem.position.y + 1.24,
    z: seatItem.position.z + 0.06,
  };
  const lookTarget = screen?.position
    ? { x: screen.position.x, y: screen.position.y, z: screen.position.z }
    : { x: 0, y: 2.2, z: seatItem.position.z - 6 };

  const dx = lookTarget.x - eyePosition.x;
  const dy = lookTarget.y - eyePosition.y;
  const dz = lookTarget.z - eyePosition.z;
  const len = Math.hypot(dx, dy, dz) || 1;
  const orbitOffset = 0.02;

  return {
    position: {
      x: eyePosition.x - (dx / len) * orbitOffset,
      y: eyePosition.y - (dy / len) * orbitOffset,
      z: eyePosition.z - (dz / len) * orbitOffset,
    },
    target: eyePosition,
    lookAt: lookTarget,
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
    left: { azimuth: -Math.PI / 3, polar: 1.08, distanceScale: 1.04 },
    center: { azimuth: 0, polar: 1.06, distanceScale: 1 },
    right: { azimuth: Math.PI / 3, polar: 1.08, distanceScale: 1.04 },
    back: { azimuth: Math.PI, polar: 1.02, distanceScale: 1.04 },
    top: { azimuth: 0, polar: 0.42, distanceScale: 1.06 },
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
