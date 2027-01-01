import { io } from 'socket.io-client';
import { TOKEN_KEY } from './apiClient.js';

const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || 'http://localhost:5000';

let socket = null;

export function connectSocket() {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) return null;

  // กำลังเชื่อมต่อ/ต่อใหม่อยู่ด้วย token เดิม → ใช้ตัวเดิม (สร้างซ้อนจะทำให้ listener ค้างอยู่กับตัวเก่า)
  if (socket && (socket.connected || (socket.active && socket.auth?.token === token))) return socket;
  socket?.disconnect();

  socket = io(SOCKET_URL, {
    auth: { token },
    transports: ['websocket'],
  });

  return socket;
}

export function getSocket() {
  return socket;
}

export function disconnectSocket() {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}

export default { connectSocket, getSocket, disconnectSocket };
