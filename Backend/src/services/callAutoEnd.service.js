/**
 * callAutoEnd.service.js — Smart Auto-End: แจ้งเตือนคนมาสาย, ปิดห้องที่ไม่มีคนดูแล และเก็บงานหลังปิด
 * ทุกอย่างอ่านจาก MongoDB จึงทำต่อได้หลังรีสตาร์ต และทำงานแม้ไม่มีใครเปิดหน้าเว็บ
 */
import { Appointment, VideoSession, Patient, Nurse, User, AuditLog } from '../models/index.js';
import { ACTIVE_APPOINTMENT_STATUSES } from '../constants/notification.js';
import {
  NURSE_REMINDER_MINUTES, NURSE_ABSENT_MINUTES, PATIENT_REMINDER_MINUTES, PATIENT_LATE_ALERT_MINUTES,
  PATIENT_ABSENT_MINUTES, AUTO_END_LOOKBACK_MS, AUTO_END_REASONS, AUTO_END_LABEL,
} from '../constants/videoCall.js';
import { env } from '../config/env.js';
import { mutate } from './callSession.service.js';
import { createNotifications, getPatientCircle, LINKS } from './notification.service.js';
import { closeAgoraChannel } from './agoraChannel.service.js';

const MIN = 60000;
const MAX_AGORA_ATTEMPTS = 5;
const fullName = (d) => (d ? `${d.firstName || ''} ${d.lastName || ''}`.trim() : '');

async function ensureSession(a) {
  await VideoSession.updateOne(
    { appointmentId: a._id },
    { $setOnInsert: { patientId: a.patientId, nurseId: a.nurseId, state: 'WAITING_FOR_NURSE', status: 'WAITING', dueDateTime: a.dueDateTime } },
    { upsert: true }
  ).catch((err) => { if (err.code !== 11000) throw err; });
}

async function remind(a, session, now) {
  const late = (now - a.dueDateTime.getTime()) / MIN;
  const nurseHere = !!session.presence.nurse.joinedAt;
  const patientHere = !!session.presence.patient.joinedAt;
  const wanted = [];
  if (!nurseHere && late < NURSE_ABSENT_MINUTES) {
    const m = [...NURSE_REMINDER_MINUTES].reverse().find((x) => late >= x);
    if (m) wanted.push({ to: 'nurse', key: `nurse-late-${m}`, title: 'ผู้ป่วยกำลังรอ กรุณาเข้าห้องวิดีโอคอล', body: `เลยเวลานัดมาแล้ว ${m} นาที ห้องจะปิดเมื่อครบ ${NURSE_ABSENT_MINUTES} นาที` });
  }
  if (!patientHere && late < PATIENT_ABSENT_MINUTES) {
    if (late >= PATIENT_REMINDER_MINUTES) wanted.push({ to: 'patient', key: 'patient-late', title: 'ถึงเวลานัดวิดีโอคอลแล้ว', body: `กรุณาเข้าห้องภายใน ${PATIENT_ABSENT_MINUTES} นาทีหลังเวลานัด` });
    if (late >= PATIENT_LATE_ALERT_MINUTES) wanted.push({ to: 'nurse', key: 'patient-late-nurse', title: 'ผู้ป่วยยังไม่เข้าห้อง', body: `เลยเวลานัดมาแล้ว ${PATIENT_LATE_ALERT_MINUTES} นาที` });
  }
  if (!wanted.length) return;

  const [nurse, circle] = await Promise.all([
    Nurse.findById(a.nurseId).select('userId'),
    getPatientCircle(a.patientId),
  ]);
  const entries = wanted.flatMap((w) => {
    const users = w.to === 'nurse'
      ? [[nurse?.userId, LINKS.nursePatient(a.patientId)]]
      : [[circle.patientUserId, LINKS.patientHome], ...circle.caregiverUserIds.map((u) => [u, LINKS.caregiverHome])];
    return users.map(([userId, link]) => ({
      userId, link, type: 'CALL_LATE', title: w.title, body: w.body,
      data: { appointmentId: String(a._id) }, dedupeKey: `call:${a._id}:${w.key}`,
    }));
  });
  await createNotifications(entries);
}

/** ตรวจนัดที่ถึงเวลาแล้ว (รวมนัดที่ไม่มีใครเปิดหน้าเว็บเลย) */
export async function checkDueAppointments(now = Date.now()) {
  const from = Math.max(now - AUTO_END_LOOKBACK_MS, env.SMART_AUTO_END_FROM || 0);
  const due = await Appointment.find({
    status: { $in: ACTIVE_APPOINTMENT_STATUSES },
    dueDateTime: { $gte: new Date(from), $lte: new Date(now - Math.min(...NURSE_REMINDER_MINUTES) * MIN) },
  }).select('patientId nurseId dueDateTime');
  for (const a of due) {
    try {
      await ensureSession(a);
      const { session } = await mutate(a._id, () => {}); // ปิดเองถ้าเลยเส้นตาย
      if (session.status !== 'ENDED') await remind(a, session, now);
    } catch (err) {
      console.warn(`auto-end check failed (${a._id}):`, err.message);
    }
  }
}

async function finalize(session) {
  const { appointmentId, endReason } = session;
  // นัดถูกยกเลิก/เสร็จสิ้นไปก่อนแล้ว → ปิดแค่ห้อง ไม่แจ้งว่าไม่สำเร็จ และไม่เขียนทับสถานะ
  const current = await Appointment.findById(appointmentId).select('status autoClose');
  if (!current || (!ACTIVE_APPOINTMENT_STATUSES.includes(current.status) && !current.autoClose?.at)) {
    await VideoSession.updateOne({ _id: session._id }, { $set: { finalizedAt: new Date() } });
    return;
  }
  await Appointment.updateOne(
    { _id: appointmentId, status: { $in: ACTIVE_APPOINTMENT_STATUSES } },
    { $set: { status: { PATIENT_ABSENT: 'NO_SHOW', PATIENT_DISCONNECTED: 'PENDING_REVIEW' }[endReason] || 'NOT_SERVED', autoClose: { reason: endReason, at: session.endedAt } } }
  );
  const [patient, nurse, circle, admins] = await Promise.all([
    Patient.findById(session.patientId).select('firstName lastName'),
    Nurse.findById(session.nurseId).select('userId firstName lastName'),
    getPatientCircle(session.patientId),
    User.find({ role: 'admin' }).select('_id'),
  ]);
  const reason = AUTO_END_LABEL[endReason];
  const base = { type: 'CALL_AUTO_CLOSED', title: 'การให้คำปรึกษาไม่สำเร็จ', data: { appointmentId: String(appointmentId), reason: endReason } };
  const to = (userId, body, link) => ({ ...base, userId, body, link, dedupeKey: `call:${appointmentId}:closed` });
  // ผู้ป่วยหลุดระหว่างคุย: ยังไม่ตัดสินผล รอพยาบาลยืนยัน
  const pending = endReason === 'PATIENT_DISCONNECTED';
  if (pending) base.title = 'รอยืนยันผลการปรึกษา';
  const patientBody = pending ? 'ออกจากห้องหรือการเชื่อมต่อขาดหายเกิน 5 นาที ห้องปิดแล้ว พยาบาลจะตรวจสอบผลการปรึกษา' : `${reason} กรุณาติดต่อโรงพยาบาลเพื่อนัดหมายใหม่`;
  await createNotifications([
    to(circle.patientUserId, patientBody, LINKS.patientHome),
    ...circle.caregiverUserIds.map((u) => to(u, patientBody, LINKS.caregiverHome)),
    to(nurse?.userId, pending ? `${fullName(patient)} ออกจากการปรึกษา กรุณายืนยันผล` : `ระบบปิดห้องของ ${fullName(patient)}: ${reason}`,
      pending ? LINKS.nurseHome : LINKS.nursePatient(session.patientId)),
    ...admins.map((u) => to(u._id, `${fullName(patient)} / ${fullName(nurse)}: ${reason}`, LINKS.adminAutoClosed)),
  ]);

  const action = `Auto-ended video call ${endReason} (Appointment ${appointmentId}, Patient ${session.patientId}, Nurse ${session.nurseId})`;
  if (nurse?.userId && !(await AuditLog.exists({ targetId: String(session._id), action }))) {
    await AuditLog.create({ userId: nurse.userId, userName: 'SYSTEM', action, targetType: 'videosession', targetId: String(session._id), result: 'Success' });
  }
  await VideoSession.updateOne({ _id: session._id }, { $set: { finalizedAt: new Date() } });
}

/** เก็บงานของห้องที่ระบบปิด (เรียกซ้ำได้ ล้มกลางทางจะทำต่อในรอบถัดไป) */
export async function finalizeAutoEnded(io) {
  const list = await VideoSession.find({
    endReason: { $in: AUTO_END_REASONS },
    $or: [{ finalizedAt: null }, { agoraClosedAt: null, agoraAttempts: { $lt: MAX_AGORA_ATTEMPTS } }],
  });
  for (const session of list) {
    const room = `call-${session.appointmentId}`;
    try {
      if (!session.finalizedAt) await finalize(session);
      if (!session.agoraClosedAt && session.agoraAttempts < MAX_AGORA_ATTEMPTS) {
        const result = await closeAgoraChannel(session.appointmentId);
        await VideoSession.updateOne({ _id: session._id }, result === 'failed'
          ? { $inc: { agoraAttempts: 1 } }
          : { $set: { agoraClosedAt: result === 'closed' ? new Date() : null, agoraAttempts: MAX_AGORA_ATTEMPTS } });
      }
      io?.in(room).socketsLeave(room);
    } catch (err) {
      console.warn(`auto-end finalize failed (${session.appointmentId}):`, err.message);
    }
  }
}
