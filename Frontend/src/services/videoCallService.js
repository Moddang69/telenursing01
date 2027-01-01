import apiClient from '../config/apiClient.js';
import { getSocket } from '../config/socketClient.js';

/**
 * videoCallService.js
 * รวม REST (Metadata + ขอ Agora Token) + Socket.io (สถานะห้อง/แชท/จบสาย) เข้าด้วยกัน
 *
 * หมายเหตุ: ภาพ/เสียงวิดีโอคอลใช้ Agora RTC (ดู hooks/useAgoraCall.js)
 * Socket.io ใช้สำหรับคำสั่งห้องปรึกษา (call:*) และแชท
 */

const SESSION_KEY = 'telenursing_session';

// สถานะนัดหมายที่ยังเข้าห้องวิดีโอได้
const JOINABLE_STATUSES = ['SCHEDULED', 'WAITING', 'PATIENT_JOINED', 'NURSE_JOINED', 'IN_CONSULTATION'];
// เผื่อเวลาให้เข้าห้องได้หลังเวลานัด (นาที)
const JOIN_GRACE_MINUTES = 20; // ผู้ป่วยมาสายได้ 20 นาที (ตรงกับ Backend)
const REJOIN_LOOKBACK_MS = 3 * 60 * 60 * 1000;

const entityId = (ref) => (ref && typeof ref === 'object' ? ref._id : ref);

/**
 * หานัดหมายที่ "ควรเข้าห้องตอนนี้" — ทั้งผู้ป่วยและพยาบาลใช้กฎเดียวกัน
 * เพื่อให้ทั้งสองฝั่งเลือกนัดหมายเดียวกัน (= Agora channel เดียวกัน)
 *  - Patient: ไม่ต้องส่ง patientId (ใช้ roleRefId ของตัวเอง)
 *  - Nurse: ส่ง patientId ของผู้ป่วยที่จะคุยด้วย
 */
export async function findJoinableAppointment(targetPatientId) {
  const me = JSON.parse(localStorage.getItem(SESSION_KEY) || '{}');
  const patientId = targetPatientId || (await getCallPatientId());
  if (!patientId) return null;

  const res = await apiClient.get(`/appointments/${patientId}`);
  const earliest = Date.now() - JOIN_GRACE_MINUTES * 60 * 1000;

  const mine = (a) => me.role !== 'nurse' || String(entityId(a.nurseId)) === String(me.roleRefId);
  const recent = (res.data || [])
    .filter((a) => JOINABLE_STATUSES.includes(a.status) && mine(a))
    .filter((a) => {
      const due = new Date(a.dueDateTime).getTime();
      return due < earliest && due > Date.now() - REJOIN_LOOKBACK_MS;
    })
    .sort((a, b) => new Date(b.dueDateTime) - new Date(a.dueDateTime))
    .slice(0, 3);
  for (const a of recent) {
    const session = await getSession(a._id).catch(() => null);
    // คุยค้างอยู่ หรือผู้ป่วยเคยเข้าห้องแล้วและยังไม่ถูกปิด
    if ((session?.connectedAt || session?.presence?.patient?.joinedAt) && session.status !== 'ENDED') return { ...a, id: a._id };
  }

  let list = (res.data || []).filter(
    (a) => JOINABLE_STATUSES.includes(a.status) && new Date(a.dueDateTime).getTime() >= earliest
  );
  if (me.role === 'nurse') {
    list = list.filter((a) => String(entityId(a.nurseId)) === String(me.roleRefId));
  }
  list.sort((a, b) => new Date(a.dueDateTime) - new Date(b.dueDateTime));

  return list[0] ? { ...list[0], id: list[0]._id } : null;
}

// ฝั่งผู้ป่วยของการคอล: ผู้ป่วยเอง หรือผู้ป่วยที่ผู้ดูแลมีสิทธิ์เข้าคอลแทน
export async function getCallPatientId() {
  const me = JSON.parse(localStorage.getItem(SESSION_KEY) || '{}');
  if (me.role !== 'caregiver') return me.roleRefId;
  const res = await apiClient.get(`/caregivers/${me.roleRefId}/links`);
  const link = (res.data || []).find((l) => l.status === 'ACTIVE');
  if (!link) throw new Error('ยังไม่ได้เชื่อมโยงกับผู้ป่วย');
  return entityId(link.patientId);
}

// นัดล่าสุดที่ระบบปิดอัตโนมัติใน 24 ชั่วโมง — ใช้แสดงหน้าสรุปหลัง Refresh
export async function findRecentAutoClosed(targetPatientId) {
  const patientId = targetPatientId || (await getCallPatientId());
  const res = await apiClient.get(`/appointments/${patientId}`);
  return (res.data || [])
    .filter((a) => a.autoClose?.at && Date.now() - new Date(a.autoClose.at).getTime() < 24 * 60 * 60 * 1000)
    .sort((a, b) => new Date(b.autoClose.at) - new Date(a.autoClose.at))[0] || null;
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

// ส่งคำสั่งห้องปรึกษาและรอคำตอบ — คืน { ok, code?, message?, snapshot? }
export function callEmit(event, payload) {
  const socket = getSocket();
  if (!socket?.connected) return Promise.resolve({ ok: false, code: 'OFFLINE', message: 'ขณะนี้ไม่ได้เชื่อมต่ออินเทอร์เน็ต' });
  return new Promise((resolve) => {
    socket.timeout(5000).emit(event, payload, (err, res) =>
      resolve(err || !res ? { ok: false, code: 'TIMEOUT', message: 'เซิร์ฟเวอร์ไม่ตอบ กรุณาลองใหม่' } : res));
  });
}

export async function getSession(appointmentId) {
  const res = await apiClient.get(`/video-sessions/${appointmentId}`);
  return res.data;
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
    if (session?.connectedAt && session.status !== 'ENDED') return { ...a, id: a._id };
  }
  return null;
}

export default {
  findJoinableAppointment, findUnclosedAppointment, createOrGetSession, endSession, getAgoraToken, getSession, callEmit, getCallPatientId, findRecentAutoClosed,
};
