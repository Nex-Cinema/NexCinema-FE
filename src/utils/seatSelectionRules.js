import { isAislePosition, parseSeatMapStructure } from './seatMapHelper';

export const MAX_CAPACITY_PER_BOOKING = 8;

export const getSeatCapacity = (seat) => Math.max(1, Number(seat?.SucChua) || 1);

export const getSelectedCapacity = (selectedSeats = []) =>
  selectedSeats.reduce((total, seat) => total + getSeatCapacity(seat), 0);

export const canAddSeatWithinCapacity = (
  selectedSeats = [],
  seatToAdd,
  maxCapacity = MAX_CAPACITY_PER_BOOKING,
) => {
  const nextCapacity = getSelectedCapacity(selectedSeats) + getSeatCapacity(seatToAdd);
  if (nextCapacity > maxCapacity) {
    return {
      allowed: false,
      nextCapacity,
      maxCapacity,
      message: `Mỗi lần đặt chỉ được chọn tối đa ${maxCapacity} chỗ ngồi (ghế đôi tính 2 chỗ).`,
    };
  }
  return {
    allowed: true,
    nextCapacity,
    maxCapacity,
    message: '',
  };
};

const getSeatRow = (seat) => seat?._row || seat?.ViTriDay || String(seat?.TenGhe || '').charAt(0);

const getSeatColumn = (seat) => {
  const raw = Number(seat?.SoThuTu ?? seat?.ViTriCot);
  if (Number.isInteger(raw) && raw > 0) return raw;
  const parsed = Number.parseInt(String(seat?.TenGhe || '').slice(1), 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 0;
};

const getSeatWidth = (seat) => Math.max(1, Number(seat?.DoRongCot) || 1);

const groupSeatsByRow = (seats) => {
  const grouped = new Map();
  for (const seat of seats) {
    const row = getSeatRow(seat);
    if (!row) continue;
    const list = grouped.get(row) || [];
    list.push(seat);
    grouped.set(row, list);
  }
  return Array.from(grouped.entries()).sort(([a], [b]) => a.localeCompare(b));
};

const isSeatHoldExpired = (seat, nowMs) => {
  if (!seat?.ThoiGianGiuGhe) return false;
  const expiryMs = new Date(seat.ThoiGianGiuGhe).getTime();
  return Number.isFinite(expiryMs) && expiryMs < nowMs;
};

const isSeatUsable = (seat, structure, rowIndex) => {
  if (!seat?.MaGheSuatChieu || seat.TrangThai === 'BAO_TRI') return false;
  const column = getSeatColumn(seat);
  if (column <= 0) return false;
  const width = getSeatWidth(seat);
  if (structure) {
    for (let offset = 0; offset < width; offset += 1) {
      if (isAislePosition(structure, rowIndex, column - 1 + offset)) {
        return false;
      }
    }
  }
  return true;
};

const splitRowIntoSegments = (rowSeats, structure, rowIndex) => {
  const sorted = [...rowSeats].sort((a, b) => getSeatColumn(a) - getSeatColumn(b));
  const segments = [];
  let current = [];

  for (const seat of sorted) {
    if (!isSeatUsable(seat, structure, rowIndex)) {
      if (current.length > 0) {
        segments.push(current);
        current = [];
      }
      continue;
    }

    const prev = current[current.length - 1];
    if (!prev || getSeatColumn(seat) === getSeatColumn(prev) + getSeatWidth(prev)) {
      current.push(seat);
    } else {
      segments.push(current);
      current = [seat];
    }
  }

  if (current.length > 0) {
    segments.push(current);
  }
  return segments;
};

const classifySeatState = (seat, selectedSet, nowMs) => {
  if (selectedSet.has(seat.MaGheSuatChieu)) return 'SELECTED';
  if (seat.TrangThai === 'DA_DAT') return 'OCCUPIED';
  if (seat.TrangThai === 'DANG_GIU' && !isSeatHoldExpired(seat, nowMs)) return 'OCCUPIED';
  return 'AVAILABLE';
};

const collectTwoSingleSeatPocketIndices = (segment, states) => {
  const allowedIndices = new Set();
  let index = 0;

  while (index < states.length) {
    if (states[index] === 'OCCUPIED') {
      index += 1;
      continue;
    }

    const start = index;
    while (index + 1 < states.length && states[index + 1] !== 'OCCUPIED') {
      index += 1;
    }

    if (
      index - start + 1 === 2
      && getSeatWidth(segment[start]) === 1
      && getSeatWidth(segment[index]) === 1
    ) {
      allowedIndices.add(start);
      allowedIndices.add(index);
    }
    index += 1;
  }

  return allowedIndices;
};

const formatViolationMessage = (violations) => {
  if (violations.length === 0) return '';
  if (violations.length === 1) {
    const item = violations[0];
    return item.reason === 'edge'
      ? `Không thể chọn ghế vì sẽ để trống ghế lẻ ${item.label} sát mép hàng.`
      : `Không thể chọn ghế vì sẽ để trống ghế lẻ ${item.label} ở giữa.`;
  }

  const details = violations
    .map((item) => `${item.label} (${item.reason === 'edge' ? 'sát mép hàng' : 'ở giữa'})`)
    .join(', ');
  return `Không thể chọn ghế vì sẽ để trống các ghế lẻ: ${details}.`;
};

const safeParseStructure = (rawStructure) => {
  if (!rawStructure) return null;
  try {
    return parseSeatMapStructure(rawStructure);
  } catch {
    return null;
  }
};

/**
 * Mirrors backend Seat Gap Rule (validateNoSingleSeatGap) on the client:
 * detects isolated single normal seats (DoRongCot = 1) touching a selected seat,
 * except when the pre-selection available pocket has exactly 2 adjacent normal seats.
 */
export const findSingleSeatGapViolations = (seatMapData, selectedSeats = [], nowMs = Date.now()) => {
  const seats = seatMapData?.Ghe;
  if (!Array.isArray(seats) || seats.length === 0 || !Array.isArray(selectedSeats) || selectedSeats.length === 0) {
    return { isValid: true, violations: [], invalidSeatKeys: new Set(), message: '' };
  }

  const structure = safeParseStructure(seatMapData?.SoDoGhe?.CauTruc);
  const selectedSet = new Set(selectedSeats.map((seat) => seat.MaGheSuatChieu).filter(Boolean));
  const rows = groupSeatsByRow(seats);
  const violations = [];

  rows.forEach(([, rowSeats], rowIndex) => {
    const segments = splitRowIntoSegments(rowSeats, structure, rowIndex);
    for (const segment of segments) {
      const states = segment.map((seat) => classifySeatState(seat, selectedSet, nowMs));
      const twoSeatPocketIndices = collectTwoSingleSeatPocketIndices(segment, states);
      let index = 0;

      while (index < states.length) {
        if (states[index] !== 'AVAILABLE') {
          index += 1;
          continue;
        }

        const start = index;
        while (index + 1 < states.length && states[index + 1] === 'AVAILABLE') {
          index += 1;
        }

        if (start === index && !twoSeatPocketIndices.has(start)) {
          const seat = segment[start];
          if (getSeatWidth(seat) === 1) {
            const touchesLeftSelected = start > 0 && states[start - 1] === 'SELECTED';
            const touchesRightSelected = start + 1 < states.length && states[start + 1] === 'SELECTED';
            if (touchesLeftSelected || touchesRightSelected) {
              const reason = start === 0 || start === states.length - 1 ? 'edge' : 'middle';
              const label = seat.TenGhe || `${getSeatRow(seat)}${getSeatColumn(seat)}`;
              violations.push({
                key: seat.MaGheSuatChieu,
                label,
                row: getSeatRow(seat),
                column: getSeatColumn(seat),
                reason,
              });
            }
          }
        }
        index += 1;
      }
    }
  });

  const invalidSeatKeys = new Set(violations.map((item) => item.key));
  return {
    isValid: violations.length === 0,
    violations,
    invalidSeatKeys,
    message: formatViolationMessage(violations),
  };
};
