import { io } from 'socket.io-client';

const DEFAULT_API_URL = 'http://localhost:5000/api/v1';

/**
 * Suy ra URL gốc của Socket.IO server từ VITE_SOCKET_URL hoặc VITE_API_URL.
 */
export const resolveSocketServerUrl = (
  socketUrl = import.meta.env.VITE_SOCKET_URL,
  apiUrl = import.meta.env.VITE_API_BASE_URL || import.meta.env.VITE_API_URL || DEFAULT_API_URL,
) => {
  if (socketUrl && typeof socketUrl === 'string' && socketUrl.trim()) {
    return socketUrl.trim().replace(/\/+$/, '');
  }
  try {
    const parsed = new URL(apiUrl, typeof window !== 'undefined' ? window.location.origin : DEFAULT_API_URL);
    return parsed.origin;
  } catch {
    return 'http://localhost:5000';
  }
};

let socketInstance = null;

/**
 * Trả về singleton Socket.IO client (không tự động connect cho tới khi có màn hình sử dụng).
 */
export const getSocketClient = () => {
  if (!socketInstance) {
    socketInstance = io(resolveSocketServerUrl(), {
      autoConnect: false,
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
    });
  }
  return socketInstance;
};
