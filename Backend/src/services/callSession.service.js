/**
 * callSession.service.js — กติกาของห้องปรึกษา (ใช้ร่วมกันทั้ง Socket, REST และตัวกวาดเวลา)
 * เวลาและสถานะทั้งหมดคำนวณจากค่าใน MongoDB จึงไม่รีเซ็ตเมื่อ Refresh หรือรีสตาร์ตเซิร์ฟเวอร์
 */
import { VideoSession, Appointment } from '../models/index.js';
import { logAudit } from '../middleware/auditLogger.js';
import {
  CALL_DURATION_MINUTES, CALL_EXTENSION_MINUTES, MAX_CALL_EXTENSIONS,
  AUTO_RECONNECT_MS, GRACE_MS, EMPTY_ROOM_MS,
  NURSE_ABSENT_MINUTES, PATIENT_ABSENT_MINUTES, NURSE_AWAY_MS, AUTO_END_LOOKBACK_MS, AUTO_END_REASONS,
} from '../constants/videoCall.js';

export const ROLES = ['patient', 'nurse'];
const MAX_EVENTS = 200;
const at = (d) => (d ? new Date(d).getTime() : 0);

export class CallError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

function addEvent(s, type, role, now, actor) {
  s.events.push({ type, role, actor, at: new Date(now) });
  if (s.events.length > MAX_EVENTS) s.events.splice(0, s.events.length - MAX_EVENTS);
}

export function isTimeUp(s, now = Date.now()) {
  return !!s.sessionEndsAt && at(s.sessionEndsAt) <= now;
}

/**
 * เส้นตายปิดห้องอัตโนมัติ คืน { reason, at } หรือ null (เลือกข้อที่ถึงก่อน)
 * - พยาบาลไม่เคยเข้า: เวลานัด + 15
 * - ผู้ป่วยไม่เคยเข้า: เวลานัด + 20
 * - พยาบาลเคยเข้าแล้วหลุด/ออก: + 5 นาที (ถ้ายังไม่เคยคุยกัน ไม่ปิดก่อนเวลานัด + 15)
 * - ผู้ป่วยกดออกหรือหลุดหลังเริ่มปรึกษา: + 5 นาที
 * - ผู้ป่วยกดออกหรือหลุดก่อนเริ่มปรึกษา ขณะพยาบาลอยู่ในห้อง: + 5 นาที
 *   (ไม่นับก่อนเวลานัด และไม่นับช่วงที่พยาบาลยังไม่อยู่)
 * หลุดทั้งคู่ → ใครครบ 5 นาทีก่อนใช้เหตุผลนั้น (เท่ากันพอดีถือเป็นฝั่งพยาบาล)
 * ทั้งสองฝ่ายอยู่ในห้อง = ไม่มีเส้นตาย
 */
export function autoEndDeadline(s, now = Date.now()) {
  if (s.status === 'ENDED' || !s.dueDateTime) return null;
  const due = at(s.dueDateTime);
  const { patient, nurse } = s.presence;
  // ข้อมูลก่อนมีระบบ presence หรือนัดเก่าที่ไม่เคยคุย → ไม่แตะ
  if (s.connectedAt && !nurse.joinedAt) return null;
  if (!s.connectedAt && now - due > AUTO_END_LOOKBACK_MS) return null;

  const list = [];
  const nurseAway = nurse.joinedAt && nurse.state !== 'IN' && nurse.awaySince;
  if (!nurse.joinedAt) {
    list.push({ reason: 'NURSE_ABSENT', at: due + NURSE_ABSENT_MINUTES * 60000 });
  } else if (nurseAway) {
    const lost = at(nurse.awaySince) + NURSE_AWAY_MS;
    if (s.connectedAt) list.push({ reason: 'NURSE_DISCONNECTED', at: lost });
    else {
      list.push({
        reason: at(nurse.awaySince) <= due ? 'NURSE_ABSENT' : 'NURSE_DISCONNECTED',
        at: Math.max(lost, due + NURSE_ABSENT_MINUTES * 60000),
      });
    }
  }
  const patientAway = ['LEFT', 'DROPPED'].includes(patient.state) && patient.awaySince;
  if (patientAway && s.connectedAt) {
    list.push({ reason: 'PATIENT_DISCONNECTED', at: at(patient.awaySince) + GRACE_MS });
  } else if (patientAway && nurse.state === 'IN') {
    list.push({ reason: 'PATIENT_LEFT_EARLY', at: Math.max(at(patient.awaySince), due, at(nurse.inSince)) + GRACE_MS });
  }
  if (!patient.joinedAt && !s.connectedAt) list.push({ reason: 'PATIENT_ABSENT', at: due + PATIENT_ABSENT_MINUTES * 60000 });
  return list.sort((a, b) => a.at - b.at)[0] || null;
}

function close(s, reason, endedBy, now) {
  Object.assign(s, {
    status: 'ENDED', state: 'CALL_ENDED', endedAt: new Date(now), endedBy, endReason: reason,
    graceEndsAt: null, emptyRoomEndsAt: null,
  });
  addEvent(s, 'endedBy', endedBy, now);
}

/** คำนวณ status / graceEndsAt / emptyRoom จาก presence (แก้ค่าใน document แต่ไม่บันทึก) */
export function refresh(s, now = Date.now()) {
  if (s.status === 'ENDED') return s;
  const parties = ROLES.map((r) => s.presence[r]);
  const dropped = parties.filter((p) => p.state === 'DROPPED');

  let status = 'WAITING';
  if (dropped.some((p) => now - at(p.droppedAt) >= AUTO_RECONNECT_MS)) status = 'RECONNECTING_WAIT';
  else if (s.connectedAt && parties.some((p) => p.state === 'LEFT')) status = 'PAUSED_BY_USER';
  else if (parties.every((p) => p.state === 'IN') || (s.connectedAt && dropped.length)) status = 'ACTIVE';
  s.status = status;

  const graces = dropped.map((p) => at(p.graceEndsAt)).filter(Boolean);
  s.graceEndsAt = graces.length ? new Date(Math.min(...graces)) : null;

  // ห้องว่าง (เคยคุยกันแล้วและไม่มีใครอยู่) — ครบเวลาแล้วแค่บันทึกไว้ ไม่ตัดจบเอง
  const empty = !!s.connectedAt && parties.every((p) => p.state !== 'IN');
  if (!empty) {
    s.emptyRoomEndsAt = null;
    s.emptyRoomExpired = false;
  } else if (!s.emptyRoomEndsAt) {
    const left = s.sessionEndsAt ? Math.max(0, at(s.sessionEndsAt) - now) : EMPTY_ROOM_MS;
    s.emptyRoomEndsAt = new Date(now + Math.min(EMPTY_ROOM_MS, left));
  }
  if (empty && !s.emptyRoomExpired && at(s.emptyRoomEndsAt) <= now) {
    s.emptyRoomExpired = true;
    addEvent(s, 'emptyRoomExpired', 'system', now);
  }
  return s;
}

/** ส่งเป็น "เวลาที่เหลือ" (กันนาฬิกาเครื่องผู้ใช้คลาดเคลื่อน) */
export function snapshot(s, now = Date.now()) {
  const ended = s.status === 'ENDED';
  const party = (r) => {
    const p = s.presence[r];
    return {
      state: p.state,
      actor: p.actor,
      droppedForMs: p.state === 'DROPPED' ? now - at(p.droppedAt) : null,
      graceRemainingMs: p.state === 'DROPPED' ? Math.max(0, at(p.graceEndsAt) - now) : null,
    };
  };
  return {
    appointmentId: String(s.appointmentId),
    rev: s.__v,
    autoEnd: (() => {
      const d = autoEndDeadline(s, now);
      // left = ผู้ป่วยกดออกเอง (หน้าจอแจ้งเวลาทันที ไม่ต้องรอพ้น 30 วินาทีแบบสายหลุด)
      return d ? { reason: d.reason, remainingMs: Math.max(0, d.at - now), left: s.presence.patient.state === 'LEFT' } : null;
    })(),
    status: s.status,
    everConnected: !!s.connectedAt,
    remainingMs: !ended && s.sessionEndsAt ? Math.max(0, at(s.sessionEndsAt) - now) : null,
    extensionCount: s.extensionCount || 0,
    maxExtensions: MAX_CALL_EXTENSIONS,
    extensionMinutes: CALL_EXTENSION_MINUTES,
    patient: party('patient'),
    nurse: party('nurse'),
    endReason: s.endReason,
    durationMs: ended && s.connectedAt ? Math.max(0, at(s.endedAt) - at(s.connectedAt)) : null,
  };
}

/** อ่าน → แก้ → บันทึก โดยลองใหม่เมื่อมีคำสั่งอื่นบันทึกตัดหน้า (optimistic concurrency) */
export async function mutate(appointmentId, fn) {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const s = await VideoSession.findOne({ appointmentId });
    if (!s) throw new CallError('NO_SESSION', 'ไม่พบข้อมูลห้องปรึกษา');
    // ข้อมูลเก่าที่จบไปก่อนมีฟิลด์ status
    if (s.state === 'CALL_ENDED' && s.status !== 'ENDED') s.status = 'ENDED';
    if (!s.dueDateTime) {
      const a = await Appointment.findById(appointmentId).select('dueDateTime');
      if (a) s.dueDateTime = a.dueDateTime;
    }
    const now = Date.now();
    // เลยเส้นตายแล้ว: ปิดและบันทึกก่อน คำสั่งที่ตามมา (เช่น เข้าห้อง) จึงเห็นว่าจบแล้ว
    const overdue = autoEndDeadline(s, now);
    if (overdue && overdue.at <= now) {
      close(s, overdue.reason, 'system', now);
      try {
        s.increment();
        await s.save();
      } catch (err) {
        if (err.name !== 'VersionError') throw err;
      }
      continue;
    }
    const result = await fn(s, now);
    refresh(s, now);
    try {
      if (s.isModified()) {
        s.increment();
        await s.save();
      }
      return { session: s, result };
    } catch (err) {
      if (err.name !== 'VersionError') throw err;
    }
  }
  throw new CallError('BUSY', 'ระบบกำลังประมวลผล กรุณาลองใหม่');
}

export function join(appointmentId, { role, actor, socketId, deviceId, takeover, isSocketAlive }) {
  return mutate(appointmentId, (s, now) => {
    if (s.status === 'ENDED') throw new CallError('ENDED', 'การปรึกษานี้จบแล้ว');
    const p = s.presence[role];
    const other = p.state === 'IN' && p.socketId !== socketId && p.deviceId !== deviceId && isSocketAlive(p.socketId);
    if (other && !takeover) throw new CallError('IN_USE', 'มีการเปิดห้องฝั่งนี้อยู่จากแท็บหรือเครื่องอื่น');

    // เวลาหมดแล้ว: ผู้ป่วยที่ออกไป/หลุดเกิน 30 วินาที กลับเข้าได้เมื่อพยาบาลต่อเวลา
    const quickReturn = p.state === 'IN' || (p.state === 'DROPPED' && now - at(p.droppedAt) < AUTO_RECONNECT_MS);
    if (role === 'patient' && isTimeUp(s, now) && !quickReturn) {
      throw new CallError('TIME_UP', 'ครบเวลาการปรึกษาแล้ว กรุณารอพยาบาลติดต่อกลับ');
    }

    const replaced = other ? p.socketId : null;
    if (p.state !== 'IN') addEvent(s, p.joinedAt ? 'rejoinedAt' : 'joinedAt', role, now, actor);
    if (p.state !== 'IN') p.inSince = new Date(now);
    Object.assign(p, { state: 'IN', actor, socketId, deviceId, awaySince: null, droppedAt: null, graceEndsAt: null, joinedAt: p.joinedAt || new Date(now) });
    if (!s.startedAt && role === 'nurse') s.startedAt = new Date(now);
    return { replaced };
  });
}

function drop(s, role, now) {
  Object.assign(s.presence[role], { state: 'DROPPED', awaySince: new Date(now), droppedAt: new Date(now), graceEndsAt: new Date(now + GRACE_MS) });
  addEvent(s, 'droppedAt', role, now);
}

/** socket หลุดโดยไม่มี intent-leave — นับเฉพาะ socket ที่ใช้งานอยู่ (แท็บอื่นหลุดไม่กระทบ) */
export function disconnected(appointmentId, { role, socketId }) {
  return mutate(appointmentId, (s, now) => {
    const p = s.presence[role];
    if (s.status !== 'ENDED' && p.state === 'IN' && p.socketId === socketId) drop(s, role, now);
  });
}

export function intentLeave(appointmentId, { role, actor, socketId }) {
  return mutate(appointmentId, (s, now) => {
    const p = s.presence[role];
    if (s.status === 'ENDED' || p.socketId !== socketId) return;
    Object.assign(p, { state: 'LEFT', awaySince: new Date(now), droppedAt: null, graceEndsAt: null });
    addEvent(s, 'leftAt', role, now, actor);
  });
}

/** Agora แจ้ง user-left ทั้งที่อีกฝั่งไม่ได้กดออก = หลุด */
export function mediaLost(appointmentId, { role }) {
  const peer = role === 'nurse' ? 'patient' : 'nurse';
  return mutate(appointmentId, (s, now) => {
    if (s.status !== 'ENDED' && s.presence[peer].state === 'IN') drop(s, peer, now);
  });
}

/** อุปกรณ์ที่ใช้งานอยู่ยืนยันว่าสื่อ Agora ยังต่ออยู่ → ยกเลิกสถานะหลุดที่อีกฝั่งรายงานมา */
export function mediaAlive(appointmentId, { role, socketId }) {
  return mutate(appointmentId, (s, now) => {
    const p = s.presence[role];
    if (s.status !== 'ENDED' && p.state === 'DROPPED' && p.socketId === socketId) {
      Object.assign(p, { state: 'IN', inSince: new Date(now), awaySince: null, droppedAt: null, graceEndsAt: null });
      addEvent(s, 'rejoinedAt', role, now);
    }
  });
}

/** เห็นอีกฝั่งใน Agora แล้ว: เริ่มนับเวลาครั้งแรก หรือคืนสถานะอีกฝั่งที่สื่อหลุดชั่วคราว */
export function connected(appointmentId, { role, isSocketAlive }) {
  const peer = role === 'nurse' ? 'patient' : 'nurse';
  return mutate(appointmentId, (s, now) => {
    if (s.status === 'ENDED') return;
    const p = s.presence[peer];
    if (p.state === 'DROPPED' && p.socketId && isSocketAlive(p.socketId)) {
      Object.assign(p, { state: 'IN', inSince: new Date(now), awaySince: null, droppedAt: null, graceEndsAt: null });
      addEvent(s, 'rejoinedAt', peer, now);
    }
    if (!s.connectedAt && ROLES.every((r) => s.presence[r].state === 'IN')) {
      s.connectedAt = new Date(now);
      s.sessionEndsAt = new Date(now + CALL_DURATION_MINUTES * 60 * 1000);
      addEvent(s, 'connectedAt', 'system', now);
    }
  });
}

/** +5 นาที: กดได้เมื่อเหลือไม่เกิน 5 นาทีหรือเลยเวลาแล้ว; เลยเวลาแล้วนับจากปัจจุบัน */
export function extend(appointmentId) {
  return mutate(appointmentId, (s, now) => {
    if (s.status === 'ENDED' || !s.sessionEndsAt) throw new CallError('NOT_STARTED', 'การปรึกษายังไม่เริ่มหรือจบไปแล้ว');
    if (s.extensionCount >= MAX_CALL_EXTENSIONS) throw new CallError('MAX', 'ขยายเวลาครบจำนวนครั้งที่กำหนดแล้ว');
    const step = CALL_EXTENSION_MINUTES * 60 * 1000;
    if (at(s.sessionEndsAt) - now > step) throw new CallError('EARLY', 'ขยายเวลาได้เมื่อเหลือไม่เกิน 5 นาที');
    s.sessionEndsAt = new Date(Math.max(at(s.sessionEndsAt), now) + step);
    s.extensionCount += 1;
    if (s.emptyRoomEndsAt) { s.emptyRoomEndsAt = null; s.emptyRoomExpired = false; }
    addEvent(s, 'extended', 'nurse', now);
  });
}

/** พยาบาลจบการปรึกษา (ผู้เรียกต้องตรวจสิทธิ์แล้ว) — เรียกซ้ำได้ ใช้อัปเดตบันทึก */
export async function endSession(appointmentId, { consultationNote } = {}) {
  const out = await mutate(appointmentId, (s, now) => {
    // ปิดอัตโนมัติเพราะไม่มีการคุยกัน → ไม่สร้างบันทึกการปรึกษา
    if (s.status === 'ENDED' && AUTO_END_REASONS.includes(s.endReason) && !s.connectedAt) {
      return { already: true, autoClosed: true };
    }
    if (consultationNote) s.consultationNote = consultationNote;
    if (s.status === 'ENDED') return { already: true, autoClosed: AUTO_END_REASONS.includes(s.endReason) };
    const p = s.presence.patient;
    close(s, !s.connectedAt ? 'CANCELLED'
      : p.state === 'DROPPED' && at(p.graceEndsAt) <= now ? 'DROPPED_TIMEOUT' : 'NURSE_ENDED', 'nurse', now);
    return { already: false };
  });
  // ยังไม่เคยคุยกัน → ไม่ปิดนัดหมาย (เข้าห้องใหม่ได้)
  if (!out.result.already && out.session.connectedAt) {
    await Appointment.updateOne(
      { _id: appointmentId, status: { $nin: ['CANCELLED', 'RESCHEDULED', 'NO_SHOW', 'NOT_SERVED'] } },
      { $set: { status: 'COMPLETED' } }
    );
  }
  return out;
}

export function audit(user, action, session, ipAddress) {
  return logAudit({
    userId: user.userId, userName: user.role, action: `${action} (Appointment ${session.appointmentId})`,
    targetType: 'videosession', targetId: String(session._id), result: 'Success', ipAddress,
  });
}
