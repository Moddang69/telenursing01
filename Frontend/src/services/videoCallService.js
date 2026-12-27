import apiClient from '../config/apiClient.js';
import { getSocket } from '../config/socketClient.js';

/**
 * videoCallService.js
 * รวม REST (Metadata + ขอ Agora Token) + Socket.io (สถานะห้อง/แชท/จบสาย) เข้าด้วยกัน
 *
 * หมายเหตุ: ภาพ/เสียงวิดีโอคอลใช้ Agora RTC (ดู hooks/useAgoraCall.js)
 * Socket.io ยังใช้สำหรับ join-room, connection-state-change, end-call และแชท
 * ส่วน offer/answer/ice-candidate (WebRTC signaling เดิม) ไม่ได้ใช้แล้ว แต่คงฟังก์ชันไว้เพื่อไม่ให้โค้ดอื่นพัง
 */

const SESSION_KEY = 'telenursing_session';

// สถานะนัดหมายที่ยังเข้าห้องวิดีโอได้
const JOINABLE_STATUSES = ['SCHEDULED', 'WAITING', 'PATIENT_JOINED', 'NURSE_JOINED', 'IN_CONSULTATION'];
// เผื่อเวลาให้เข้าห้องได้หลังเวลานัด (นาที)
const JOIN_GRACE_MINUTES = 10;

const entityId = (ref) => (ref && typeof ref === 'object' ? ref._id : ref);

/**
 * หานัดหมายที่ "ควรเข้าห้องตอนนี้" — ทั้งผู้ป่วยและพยาบาลใช้กฎเดียวกัน
 * เพื่อให้ทั้งสองฝั่งเลือกนัดหมายเดียวกัน (= Agora channel เดียวกัน)
 *  - Patient: ไม่ต้องส่ง patientId (ใช้ roleRefId ของตัวเอง)
 *  - Nurse: ส่ง patientId ของผู้ป่วยที่จะคุยด้วย
 */
export async function findJoinableAppointment(targetPatientId) {
  const me = JSON.parse(localStorage.getItem(SESSION_KEY) || '{}');
  const patientId = targetPatientId || me.roleRefId;
  if (!patientId) return null;

  const res = await apiClient.get(`/appointments/${patientId}`);
  const earliest = Date.now() - JOIN_GRACE_MINUTES * 60 * 1000;

  let list = (res.data || []).filter(
    (a) => JOINABLE_STATUSES.includes(a.status) && new Date(a.dueDateTime).getTime() >= earliest
  );
  if (me.role === 'nurse') {
    list = list.filter((a) => String(entityId(a.nurseId)) === String(me.roleRefId));
  }
  list.sort((a, b) => new Date(a.dueDateTime) - new Date(b.dueDateTime));

  return list[0] ? { ...list[0], id: list[0]._id } : null;
}

export async function createOrGetSession(appointmentId) {
  const res = await apiClient.post(`/video-sessions/${appointmentId}`);
  return res.data;
}

// wasConnected: เคยเชื่อมต่อกับอีกฝั่งจริงแล้วหรือไม่ — ถ้ายัง Backend จะไม่ปิดนัดหมาย (เป็นแค่การออกจากห้อง)
export async function endSession(appointmentId, consultationNote, wasConnected = false) {
  const res = await apiClient.patch(`/video-sessions/${appointmentId}/end`, { consultationNote, wasConnected });
  return res.data;
}

// ขอ Agora RTC Token จาก Backend — { appId, channel, token, uid, expiresAt }
export async function getAgoraToken(appointmentId) {
  const res = await apiClient.post(`/video-sessions/${appointmentId}/agora-token`);
  return res.data;
}

export function joinRoom(appointmentId) {
  const socket = getSocket();
  if (!socket) throw new Error('Socket ยังไม่เชื่อมต่อ กรุณา login ใหม่');
  socket.emit('join-room', { appointmentId });
}

export function sendConnectionState(appointmentId, state) {
  getSocket()?.emit('connection-state-change', { appointmentId, state });
}

// คืน Promise<{ ok, completed } | null> — completed=false หมายถึงแค่ออกจากห้อง (คู่สนทนายังไม่เคยเชื่อมต่อ) เข้าร่วมใหม่ได้
// null = ไม่ได้รับคำตอบจากเซิร์ฟเวอร์ภายใน 4 วินาที (ผู้เรียกใช้ค่าที่ client รู้เอง)
export function endCall(appointmentId, consultationNote, wasConnected = false) {
  const socket = getSocket();
  if (!socket) return Promise.resolve(null);
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), 4000);
    socket.emit('end-call', { appointmentId, consultationNote, wasConnected }, (res) => {
      clearTimeout(timer);
      resolve(res || null);
    });
  });
}

export function subscribePeerHungUp(cb) {
  const socket = getSocket();
  if (!socket) return () => {};
  socket.on('peer-hung-up', cb);
  return () => socket.off('peer-hung-up', cb);
}

export async function getSession(appointmentId) {
  const res = await apiClient.get(`/video-sessions/${appointmentId}`);
  return res.data;
}

// สมัครรับ call-ended แล้วคืนฟังก์ชันยกเลิก (ไม่ไปลบ listener ของที่อื่น)
export function subscribeCallEnded(cb) {
  const socket = getSocket();
  if (!socket) return () => {};
  socket.on('call-ended', cb);
  return () => socket.off('call-ended', cb);
}

// ---------- เวลาคอล / ขยายเวลา ----------
export function subscribeCallTimer(cb) {
  const socket = getSocket();
  if (!socket) return () => {};
  socket.on('call-timer', cb);
  return () => socket.off('call-timer', cb);
}

// คืน Promise<{ ok, timer?, message? } | null> — null = ไม่ได้รับคำตอบภายใน 4 วินาที
function emitWithAck(event, payload) {
  const socket = getSocket();
  if (!socket?.connected) return Promise.resolve(null);
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), 4000);
    socket.emit(event, payload, (res) => {
      clearTimeout(timer);
      resolve(res || null);
    });
  });
}

export function syncCallTimer(appointmentId) {
  return emitWithAck('sync-call-timer', { appointmentId });
}

export function extendCall(appointmentId) {
  return emitWithAck('extend-call', { appointmentId });
}

export function leaveRoom(appointmentId) {
  getSocket()?.emit('leave-room', { appointmentId });
}

// พยาบาลปิดการปรึกษาเอง (ผู้ป่วยไม่กลับมา) — คืน { ok, message? } หรือ null ถ้าเซิร์ฟเวอร์ไม่ตอบ
export function closeConsultation(appointmentId, consultationNote) {
  return emitWithAck('close-consultation', { appointmentId, consultationNote });
}

// นัดที่เคยคุยกันแล้วแต่ยังไม่ปิด (รวมที่เลยช่วงเข้าห้อง 10 นาทีแล้ว) — ให้พยาบาลยังปิดได้
export async function findUnclosedAppointment(patientId) {
  const me = JSON.parse(localStorage.getItem(SESSION_KEY) || '{}');
  const res = await apiClient.get(`/appointments/${patientId}`);
  const candidates = (res.data || [])
    .filter((a) => JOINABLE_STATUSES.includes(a.status)
      && String(entityId(a.nurseId)) === String(me.roleRefId)
      && new Date(a.dueDateTime).getTime() <= Date.now())
    .sort((a, b) => new Date(b.dueDateTime) - new Date(a.dueDateTime))
    .slice(0, 5);
  for (const a of candidates) {
    const session = await getSession(a._id).catch(() => null);
    if (session?.connectedAt && session.state !== 'CALL_ENDED') return { ...a, id: a._id };
  }
  return null;
}

export function removeAllListeners() {
  const socket = getSocket();
  if (!socket) return;
  ['peer-joined', 'offer', 'answer', 'ice-candidate', 'call-ended', 'peer-disconnected'].forEach((e) =>
    socket.off(e)
  );
}

export default {
  findJoinableAppointment, createOrGetSession, endSession, getAgoraToken, joinRoom, sendConnectionState,
  endCall, subscribeCallEnded, subscribePeerHungUp, getSession, leaveRoom, closeConsultation, findUnclosedAppointment, subscribeCallTimer, syncCallTimer, extendCall, removeAllListeners,
};