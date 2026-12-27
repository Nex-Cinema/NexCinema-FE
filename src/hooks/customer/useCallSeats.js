import { useCallback, useEffect, useRef, useState } from 'react';
import { getSeatMap } from '../../api/bookingApi';
import { matchesScreening, verifyCallOffer } from '../../utils/assistantHelper';
import { refreshSeats } from '../../utils/seatRefresh';
import { changeSeats, seatFacts, seatOffer, selectionIssue } from '../../services/voice/seatSelection';
import useLiveSeats from './useLiveSeats';

const changed = 'Giá hoặc vị trí đã thay đổi. Bạn chọn lại ghế nhé.';
const selection = (room, map, selected, notice = '') => ({
  ...room, map, selected, notice, offer: seatOffer(room.source, map, selected),
  issue: selectionIssue(map, selected), error: '', loading: false,
});

// The screen and all three input paths share the same draft. A manual edit is
// never replaced by the original recommendation when the caller says "ghế này".
const useCallSeats = (paused) => {
  const [room, setRoom] = useState(null);
  const current = useRef(null);
  const request = useRef(null);
  const read = useCallback(() => current.current, []);
  const update = useCallback(next => {
    current.current = next;
    setRoom(next);
    return next;
  }, []);
  useEffect(() => () => {
    request.current?.abort();
    current.current = null;
  }, []);
  const clear = useCallback(() => {
    request.current?.abort();
    update(null);
  }, [update]);
  const hide = useCallback(() => {
    if (current.current) update({ ...current.current, visible: false });
  }, [update]);

  const open = useCallback(async (source, reload = false) => {
    if (!source) return;
    const before = current.current;
    if (!reload && before?.source.showtimeId === source.showtimeId && before.map) {
      return before.visible ? before : update({ ...before, visible: true });
    }
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    update({ visible: true, loading: true, source, offer: source, selected: [] });
    try {
      const map = await getSeatMap(source.showtimeId, controller.signal);
      if (controller.signal.aborted) return;
      if (!matchesScreening(source, map) || !map.SoDoGhe?.TongCot || !map.Ghe?.length) {
        return update({ ...current.current, loading: false, error: 'Suất chiếu vừa thay đổi. Hãy nhờ Nex tìm lại.' });
      }
      const selected = verifyCallOffer(source, map);
      return update(selection({ ...current.current, seed: map }, map, selected, selected.length ? '' : changed));
    } catch {
      if (!controller.signal.aborted) {
        update({ ...current.current, loading: false, error: 'Chưa tải được sơ đồ. Bạn thử lại nhé.' });
      }
    } finally {
      if (request.current === controller) request.current = null;
    }
  }, [update]);

  useLiveSeats(room?.seed, Boolean(room?.visible && room?.map && !paused), map => {
    const active = current.current;
    if (!active?.map || map?.SuatChieu?.MaSuatChieu !== active.source.showtimeId) return;
    if (!matchesScreening(active.source, map)) {
      update({ ...active, seed: null, map: null, selected: [], error: 'Suất chiếu vừa thay đổi. Hãy nhờ Nex tìm lại.' });
      return;
    }
    const diff = refreshSeats(active.map, map, active.selected);
    if (!diff) return;
    const lost = diff.layout || (active.selected.length && !diff.selection.length);
    update(selection(diff.layout ? { ...active, view: null } : active, map, diff.selection, lost ? changed : active.notice));
  }, offline => {
    if (current.current?.map) update({ ...current.current, offline });
  });

  const edit = useCallback((action, labels = []) => {
    const active = current.current;
    if (!active?.map || !active.visible) return { status: 'unavailable' };
    const { selected, error, inspect, view } = changeSeats(active, action, labels);
    if (action === 'show' && inspect) return seatFacts(update({ ...active, view: null }));
    if (inspect) return seatFacts(active, inspect);
    if (view) return seatFacts(update({ ...active, view, notice: '' }));
    if (error) {
      update({ ...active, notice: error });
      return { ...seatFacts(active), error };
    }
    return seatFacts(update(selection(active, active.map, selected)));
  }, [update]);
  const setView = useCallback((map, view, noWebGL = false) => {
    const active = current.current;
    if (!active?.visible || active.map !== map || paused) return;
    update({ ...active, view, noWebGL, notice: noWebGL ? 'Thiết bị không hỗ trợ 3D. Đã quay về sơ đồ 2D.' : '' });
  }, [paused, update]);

  const tap = seat => {
    if (!room?.map || room !== current.current || paused) return;
    edit(room.selected.includes(seat) ? 'remove' : 'add', [seat.TenGhe]);
  };
  return { room, read, clear, hide, open, edit, tap, setView };
};

export default useCallSeats;
