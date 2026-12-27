import { buildSeatMap3DLayout, defaultSeatView, getSeatPovCamera, seatViewPositions } from '../../utils/seatMap3DHelper.js';

export const viewActions = [
  'preview', 'view_left', 'view_right', 'view_forward', 'view_back',
  'overview', 'top', 'lights_off', 'lights_on', 'audience_on', 'audience_off',
];

export function nextCallView(room, map, view, failed, paused) {
  if (!room?.map || !map) return null;
  if (failed) {
    // A refresh replaces the map object. A lost context still belongs to the
    // current screening, even while checkout has suspended camera actions.
    const show = map.SuatChieu?.MaSuatChieu;
    if (!show || show !== room.source.showtimeId || show !== room.map.SuatChieu?.MaSuatChieu) return null;
    return { ...room, view: null, noWebGL: true, notice: 'Thiết bị không hỗ trợ 3D. Đã quay về sơ đồ 2D.' };
  }
  if (!room.visible || room.map !== map || room.noWebGL || paused) return null;
  return { ...room, view, notice: '' };
}

const labelKey = value => value.toUpperCase().replace(/\s/g, '').replace(/–/g, '-').replace(/([A-Z])0(?=[1-9])/g, '$1');

// A seat map is immutable until a new live quote arrives. Reuse the geometry
// when only the transcript, camera or mic meter changes during a call.
const layouts = new WeakMap();

function geometry(map) {
  if (layouts.has(map)) return layouts.get(map);
  const layout = buildSeatMap3DLayout(map);
  const units = new Map(layout.seats.map(item => [item.id, item]));
  const places = seatViewPositions(layout).map(position => {
    const item = units.get(position.id);
    return { ...position, item, col: item.colIndex + (position.side === 1 ? 1 : 0) };
  });
  const find = label => label && places.find(p =>
    labelKey(p.label) === labelKey(label) || labelKey(p.item.label) === labelKey(label));
  const result = { layout, places, find };
  layouts.set(map, result);
  return result;
}

// Camera movement never enters the selection reducer. The displayed draft and
// its identity remain unchanged until the customer explicitly edits the seats.
export function changeView(room, action, labels = []) {
  if (action === 'show') return { view: null };
  if (room.noWebGL) return { error: 'Thiết bị đang dùng sơ đồ 2D vì không hỗ trợ 3D.' };
  if (!room.map || !viewActions.includes(action)) return { error: 'Chưa có sơ đồ để xem.' };
  const view = room.view || defaultSeatView;
  const { places, find } = geometry(room.map);
  if (!places.length) return { error: 'Suất này chưa có vị trí để xem thử.' };
  if (action === 'overview' || action === 'top') {
    return { view: { ...view, label: null, compare: [], preset: action === 'top' ? 'top' : 'center' } };
  }
  if (action.startsWith('lights_')) return { view: { ...view, dim: action === 'lights_off' } };
  if (action.startsWith('audience_')) return { view: { ...view, audience: action === 'audience_on' } };

  const current = find(view.label) || places.find(p => p.id === room.selected[0]?.MaGheSuatChieu);
  if (action === 'preview') {
    const points = labels.length ? labels.map(find) : [current];
    if (!points[0] || points.some(p => !p)) {
      return { error: labels.length ? 'Không có vị trí đó trong phòng này.' : 'Bạn muốn xem từ ghế nào?' };
    }
    const compare = [...new Set(points.map(p => p.label))];
    return { view: { ...view, label: points[0].label, compare: compare.length > 1 ? compare : [] } };
  }

  if (!current) return { error: 'Bạn muốn xem từ ghế nào trước?' };
  const across = action === 'view_right' || action === 'view_left';
  const sign = action === 'view_left' || action === 'view_forward' ? -1 : 1;
  const candidates = places.filter(p => across
    ? p.item.rowIndex === current.item.rowIndex && sign * (p.col - current.col) > 0
    : sign * (p.item.rowIndex - current.item.rowIndex) > 0);
  const [next] = candidates.sort((a, b) =>
    sign * (a.item.rowIndex - b.item.rowIndex) || Math.abs(a.col - current.col) - Math.abs(b.col - current.col));
  return next ? { view: { ...view, label: next.label, compare: [] } }
    : { error: 'Đã đến mép phòng. Góc nhìn và ghế đã chọn vẫn giữ nguyên.' };
}

export function viewFacts(room) {
  const { view, map, selected } = room;
  if (!view || !map) return null;
  const { layout, find } = geometry(map);
  const describe = label => {
    const p = find(label);
    if (!p) return null;
    const angles = getSeatPovCamera(p.item, layout.screen, p.side);
    const available = p.item.state === 'available';
    return {
      seat: p.label, unit: p.item.label, available,
      selected: available && selected.some(s => s.MaGheSuatChieu === p.id),
      ...(available && { priceVND: p.item.seat.GiaVeTinhToan }),
      screenAngleDeg: angles.screenAngle, offCenterDeg: angles.offCenter,
    };
  };
  const comparison = view.compare?.map(describe).filter(Boolean);
  return {
    mode: view.label ? 'seat' : view.preset || 'orbit',
    approximate: true, lights: view.dim ? 'dim' : 'on', simulatedAudience: view.audience,
    ...(view.label && describe(view.label)),
    ...(comparison?.length > 1 && { comparison }),
  };
}

export const previewConflict = room => {
  if (!room?.visible || !room.view?.label) return '';
  const view = viewFacts(room);
  return view?.selected ? '' : `Đang xem ${room.view.label}, chưa chọn vị trí này. Chọn ghế hoặc quay về sơ đồ trước khi chốt.`;
};
