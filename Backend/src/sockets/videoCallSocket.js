import { socketAuthMiddleware } from './socketAuth.js';
import { registerChatHandlers } from './chatHandlers.js';
import { registerCallHandlers } from './callHandlers.js';

/**
 * videoCallSocket.js (Phase 5 sockets/videoCallSocket.js)
 * จัดการการเชื่อมต่อ: วิดีโอคอลอยู่ที่ callHandlers.js, แชทอยู่ที่ chatHandlers.js
 * Room Convention: ใช้ appointmentId เป็นชื่อ Room เสมอ (1 นัดหมาย = 1 ห้อง)
 *
 * Security: ทุก Socket ต้องผ่าน socketAuthMiddleware ก่อน (JWT) และตรวจสิทธิ์ก่อน join-room
 * เพื่อป้องกันคนแปลกหน้าเข้าฟัง/เข้าดู Video Call ของคนอื่น
 */
export function initVideoCallSocket(io) {
  io.use(socketAuthMiddleware);

  io.on('connection', (socket) => {
    console.log(`🔌 Socket connected: ${socket.id} (user: ${socket.user.userId}, role: ${socket.user.role}) - videoCallSocket.js:17`);

    // ห้องส่วนตัวของผู้ใช้ — ใช้ส่งการแจ้งเตือน Realtime (event 'notification') ไปทุกแท็บ/อุปกรณ์ที่ล็อกอินบัญชีนี้
    socket.join(`user-${socket.user.userId}`);

    // ---------- VIDEO CALL (callHandlers.js) ----------
    registerCallHandlers(io, socket);

    // ---------- REAL-TIME CHAT ----------
    // แยกไปอยู่ chatHandlers.js (ตรวจสิทธิ์ก่อน join/ส่ง, Consent, rate limit, typing, read receipt)
    registerChatHandlers(io, socket);

    socket.on('disconnect - videoCallSocket.js:29', () => console.log(`🔌 Socket disconnected: ${socket.id}`));
  });
}

export default initVideoCallSocket;