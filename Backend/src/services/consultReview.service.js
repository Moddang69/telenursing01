/**
 * consultReview.service.js — พยาบาลยืนยันผลการปรึกษาหลังผู้ป่วยหลุด (PENDING_REVIEW)
 * ระบบไม่ตัดสินผลเอง และแบบประเมินส่งได้เมื่อยืนยันว่าเสร็จสมบูรณ์เท่านั้น
 */
import { Appointment, VideoSession } from '../models/index.js';
import ApiError from '../utils/ApiError.js';
import { finalizeAutoEnded } from './callAutoEnd.service.js';
import { createNotifications, getPatientCircle } from './notification.service.js';

export async function listPendingReviews(nurseId) {
  const list = await Appointment.find({ nurseId, status: 'PENDING_REVIEW' })
    .sort({ dueDateTime: 1 })
    .populate('patientId', 'firstName lastName hn')
    .lean();
  const sessions = await VideoSession.find({ appointmentId: { $in: list.map((a) => a._id) } }).lean();
  const byId = new Map(sessions.map((s) => [String(s.appointmentId), s]));
  return list.map((a) => {
    const s = byId.get(String(a._id));
    const lost = s?.presence?.patient?.awaySince;
    return {
      appointmentId: a._id,
      patient: a.patientId,
      dueDateTime: a.dueDateTime,
      talkedMs: s?.connectedAt && lost ? Math.max(0, lost - s.connectedAt) : null,
      consultationNote: s?.consultationNote || '',
    };
  });
}

export async function confirmReview({ appointmentId, nurseId, userId, outcome, consultationNote, note, io }) {
  await finalizeAutoEnded(io); // กันกรณียืนยันก่อนรอบเก็บงาน
  if (outcome === 'COMPLETED' && !consultationNote) {
    throw new ApiError(400, 'กรุณาบันทึกผลการปรึกษาก่อนยืนยัน');
  }
  // เงื่อนไข status ในคำสั่งเดียว → ยืนยันได้ครั้งเดียว แม้กดพร้อมกัน
  const appointment = await Appointment.findOneAndUpdate(
    { _id: appointmentId, nurseId, status: 'PENDING_REVIEW' },
    { $set: { status: outcome, review: { outcome, note, at: new Date(), byUserId: userId } } },
    { new: true }
  );
  if (!appointment) throw new ApiError(409, 'นัดหมายนี้ไม่ได้รอยืนยันผล หรือยืนยันไปแล้ว');
  if (consultationNote) await VideoSession.updateOne({ appointmentId }, { $set: { consultationNote } });

  const circle = await getPatientCircle(appointment.patientId);
  const done = outcome === 'COMPLETED';
  await createNotifications([circle.patientUserId, ...circle.caregiverUserIds].map((uid) => ({
    userId: uid,
    type: 'CALL_REVIEWED',
    title: done ? 'กรุณาให้คะแนนการปรึกษา' : 'กรุณานัดหมายใหม่',
    body: done ? 'พยาบาลยืนยันว่าได้ให้คำปรึกษาแล้ว' : 'การปรึกษาครั้งก่อนไม่สมบูรณ์ กรุณาติดต่อโรงพยาบาลเพื่อนัดหมายใหม่',
    link: done ? `/patient/satisfaction-rating?appointmentId=${appointmentId}` : '/patient/waiting-room',
    data: { appointmentId: String(appointmentId) },
    dedupeKey: `call:${appointmentId}:reviewed`,
  })));
  return appointment;
}
