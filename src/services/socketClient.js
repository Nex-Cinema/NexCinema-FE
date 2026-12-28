import { io } from 'socket.io-client';

// The private 3D preview uses same-origin seat polling, including on mobile.
// A missing/invalid socket setting must not point it at the visitor's machine.
const DEFAULT_ORIGIN = import.meta.env.VITE_HOSTED_PREVIEW === 'true'
  ? globalThis.location?.origin
  : 'http://localhost:5000';

/**
 * Suy ra URL gốc của Socket.IO server từ VITE_SOCKET_URL hoặc VITE_API_URL.
 */
export const resolveSocketServerUrl = (
  socketUrl = import.meta.env.VITE_SOCKET_URL,
  apiUrl = import.meta.env.VITE_API_BASE_URL || import.meta.env.VITE_API_URL || DEFAULT_ORIGIN,
) => {
  if (socketUrl && typeof socketUrl === 'string' && socketUrl.trim()) {
    return socketUrl.trim().replace(/\/+$/, '');
  }
  try {
    const parsed = new URL(apiUrl, globalThis.location?.origin || DEFAULT_ORIGIN);
    return parsed.origin;
  } catch {
    return DEFAULT_ORIGIN;
  }
};

let socketInstance = null;
let activeConsumers = 0;
let disconnectTimer = null;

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

/**
 * Tăng bộ đếm consumer đang dùng Socket.IO và hủy hẹn giờ ngắt kết nối nếu có.
 */
export const acquireSocketClient = () => {
  if (disconnectTimer) {
    clearTimeout(disconnectTimer);
    disconnectTimer = null;
  }
  activeConsumers += 1;
  return getSocketClient();
};

/**
 * Giảm bộ đếm consumer; tự động disconnect sau trễ ngắn khi không còn màn hình nào dùng.
 */
export const releaseSocketClient = () => {
  activeConsumers = Math.max(0, activeConsumers - 1);
  if (activeConsumers === 0 && socketInstance) {
    disconnectTimer = setTimeout(() => {
      disconnectTimer = null;
      if (activeConsumers === 0 && socketInstance) {
        socketInstance.disconnect();
      }
    }, 300);
  }
};
