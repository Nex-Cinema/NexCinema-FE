import { useEffect, useRef, useState } from 'react';
import { acquireSocketClient, releaseSocketClient } from '../services/socketClient';

/**
 * Gộp danh sách ghế vừa thay đổi từ Socket vào dữ liệu sơ đồ ghế hiện tại mà không làm mất tham chiếu không cần thiết.
 *
 * @param {object | null} seatMapData
 * @param {Array<{ MaGheSuatChieu: string, TrangThai: string, ThoiGianGiuGhe?: string | null }>} updatedSeats
 * @returns {object | null}
 */
export const applySeatStatusDelta = (seatMapData, updatedSeats) => {
  if (!seatMapData || !Array.isArray(seatMapData.Ghe) || !Array.isArray(updatedSeats) || updatedSeats.length === 0) {
    return seatMapData;
  }

  const updatesById = new Map(updatedSeats.map((item) => [item.MaGheSuatChieu, item]));
  let hasChanged = false;

  const nextSeats = seatMapData.Ghe.map((seat) => {
    const delta = updatesById.get(seat.MaGheSuatChieu);
    if (!delta) return seat;
    const nextExpiry = delta.ThoiGianGiuGhe ?? null;
    if (seat.TrangThai === delta.TrangThai && (seat.ThoiGianGiuGhe ?? null) === nextExpiry) {
      return seat;
    }
    hasChanged = true;
    return {
      ...seat,
      TrangThai: delta.TrangThai,
      ThoiGianGiuGhe: nextExpiry,
    };
  });

  if (!hasChanged) return seatMapData;
  return {
    ...seatMapData,
    Ghe: nextSeats,
  };
};

/**
 * Lọc các ghế đang được chọn cục bộ nhưng vừa chuyển sang trạng thái không còn trống trên server.
 *
 * @param {Array<object>} selectedSeats
 * @param {Array<{ MaGheSuatChieu: string, TrangThai: string }>} updatedSeats
 */
export const splitConflictingSelectedSeats = (selectedSeats, updatedSeats) => {
  if (!Array.isArray(selectedSeats) || selectedSeats.length === 0 || !Array.isArray(updatedSeats) || updatedSeats.length === 0) {
    return { remainingSeats: selectedSeats || [], removedSeats: [] };
  }

  const updatesById = new Map(updatedSeats.map((item) => [item.MaGheSuatChieu, item]));
  const remainingSeats = [];
  const removedSeats = [];

  for (const seat of selectedSeats) {
    const delta = updatesById.get(seat.MaGheSuatChieu);
    if (delta && delta.TrangThai !== 'TRONG') {
      removedSeats.push(seat);
    } else {
      remainingSeats.push(seat);
    }
  }

  return { remainingSeats, removedSeats };
};

/**
 * Kết nối Socket.IO tới room suất chiếu để nhận cập nhật ghế realtime và tự đồng bộ lại khi reconnect.
 *
 * @param {string} showtimeId
 * @param {{ onSeatsUpdated?: (payload: object) => void, onReconnect?: () => void }} [handlers]
 */
export const useShowtimeSeatRealtime = (showtimeId, { onSeatsUpdated, onReconnect } = {}) => {
  const [connectionState, setConnectionState] = useState('reconnecting');
  const onSeatsUpdatedRef = useRef(onSeatsUpdated);
  const onReconnectRef = useRef(onReconnect);

  useEffect(() => {
    onSeatsUpdatedRef.current = onSeatsUpdated;
  }, [onSeatsUpdated]);

  useEffect(() => {
    onReconnectRef.current = onReconnect;
  }, [onReconnect]);

  useEffect(() => {
    if (!showtimeId) {
      return undefined;
    }

    let active = true;
    const socket = acquireSocketClient();
    let needsResyncOnConnect = false;

    const joinRoom = () => {
      socket.emit('showtime:join', showtimeId, (ack) => {
        if (!active) return;
        if (ack?.ok) {
          setConnectionState('connected');
        } else {
          setConnectionState('error');
        }
      });
    };

    const handleConnect = () => {
      if (!active) return;
      joinRoom();
      if (needsResyncOnConnect) {
        needsResyncOnConnect = false;
        onReconnectRef.current?.();
      }
    };

    const handleDisconnect = () => {
      if (!active) return;
      needsResyncOnConnect = true;
      setConnectionState('reconnecting');
    };

    const handleConnectError = () => {
      if (!active) return;
      needsResyncOnConnect = true;
      setConnectionState('reconnecting');
    };

    const handleSeatUpdated = (payload) => {
      if (!active || !payload || payload.MaSuatChieu !== showtimeId) return;
      onSeatsUpdatedRef.current?.(payload);
    };

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.on('connect_error', handleConnectError);
    socket.on('seat:updated', handleSeatUpdated);

    if (socket.connected) {
      joinRoom();
    } else {
      socket.connect();
    }

    return () => {
      active = false;
      if (socket.connected) {
        socket.emit('showtime:leave', showtimeId);
      }
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.off('connect_error', handleConnectError);
      socket.off('seat:updated', handleSeatUpdated);
      releaseSocketClient();
    };
  }, [showtimeId]);

  return { connectionState: showtimeId ? connectionState : 'disconnected' };
};
