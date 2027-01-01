import asyncHandler from '../utils/asyncHandler.js';
import ApiError from '../utils/ApiError.js';
import { VideoSession, Appointment, Patient } from '../models/index.js';
import { buildRtcToken } from '../services/agora.service.js';
import { logAudit } from '../middleware/auditLogger.js';
import { AUTO_END_REASONS } from '../constants/videoCall.js';
import * as reviews from '../services/consultReview.service.js';
import * as calls from '../services/callSession.service.js';
import { broadcastState } from '../sockets/callHandlers.js';

/**
 * videoSession.controller.js
 * REST ใช้จัดการ Metadata ของ Session (สร้าง/ปิด/บันทึกสรุป)
 * ส่วน Real-time Signaling (offer/answer/ice-candidate) ทำผ่าน Socket.io ทั้งหมด (videoCallSocket.js)
 */

// POST /api/video-sessions/:appointmentId  (สร้าง Session ใหม่ ถ้ายังไม่มี — เรียกตอนกด "เข้าร่วม")
export const createOrGetVideoSession = asyncHandler(async (req, res) => {
  const { appointmentId } = req.params;

  const appointment = await Appointment.findById(appointmentId);
  if (!appointment) throw new ApiError(404, 'ไม่พบข้อมูลการนัดหมาย');

  let session = await VideoSession.findOne({ appointmentId });
  if (session && AUTO_END_REASONS.includes(session.endReason)) {
    throw new ApiError(409, 'ห้องนี้ถูกปิดอัตโนมัติแล้ว กรุณาติดต่อโรงพยาบาลเพื่อนัดหมายใหม่');
  }
  if (!session) {
    session = await VideoSession.create({
      appointmentId,
      patientId: appointment.patientId,
      nurseId: appointment.nurseId,
      state: 'WAITING_FOR_NURSE',
      status: 'WAITING',
    });
  } else if (session.state === 'CALL_ENDED' && appointment.status !== 'COMPLETED') {
    // session ถูกปิดไปแต่นัดหมายยังไม่เสร็จสิ้น (เช่น วางสายก่อนคู่สนทนาเข้า) → เปิดให้เข้าห้องใหม่ได้
    session.state = 'WAITING_FOR_NURSE';
    session.endedAt = null;
    session.connectedAt = null;
    session.extensionCount = 0;
    session.sessionEndsAt = null;
    session.status = 'WAITING';
    session.endReason = null;
    session.endedBy = null;
    session.presence = { patient: {}, nurse: {} };
    await session.save();
  }

  res.status(200).json({ success: true, data: session });
});

// GET /api/video-sessions/:appointmentId
export const getVideoSession = asyncHandler(async (req, res) => {
  const session = await VideoSession.findOne({ appointmentId: req.params.appointmentId });
  if (!session) throw new ApiError(404, 'ไม่พบข้อมูล Video Session');
  res.status(200).json({ success: true, data: session });
});

// PATCH /api/video-sessions/:appointmentId/end  (Nurse จบการปรึกษา / อัปเดตบันทึก)
export const endVideoSession = asyncHandler(async (req, res) => {
  const { appointmentId } = req.params;
  if (!(await VideoSession.exists({ appointmentId }))) throw new ApiError(404, 'ไม่พบข้อมูล Video Session');

  const { session, result } = await calls.endSession(appointmentId, { consultationNote: req.body.consultationNote });
  if (result.autoClosed && !session.connectedAt) throw new ApiError(409, 'ห้องนี้ถูกปิดอัตโนมัติแล้ว จึงไม่มีการปรึกษาให้บันทึก');
  broadcastState(req.app.get('io'), session);
  await calls.audit(req.user, 'Ended video session', session, req.ip);

  res.status(200).json({ success: true, message: 'จบการปรึกษาสำเร็จ', completed: !result.autoClosed, data: session });
});

// POST /api/video-sessions/:appointmentId/agora-token  (ออก RTC Token สำหรับเข้าห้อง Agora)
// ผ่าน authenticate + verifyAppointmentOwnership มาแล้ว → เฉพาะ patient/nurse เจ้าของนัดหมายเท่านั้นที่ได้ Token
export const getAgoraToken = asyncHandler(async (req, res) => {
  const { appointmentId } = req.params;

  const appointment = await Appointment.findById(appointmentId).select('patientId nurseId status');
  if (!appointment) throw new ApiError(404, 'ไม่พบข้อมูลการนัดหมาย');

  if (['CANCELLED', 'COMPLETED', 'NO_SHOW', 'NOT_SERVED', 'PENDING_REVIEW', 'INCOMPLETE', 'RESCHEDULED'].includes(appointment.status)) {
    throw new ApiError(409, 'การนัดหมายนี้สิ้นสุดหรือถูกยกเลิกแล้ว ไม่สามารถเข้าห้องวิดีโอคอลได้');
  }

  // ผู้ป่วยที่ถอนความยินยอมแล้ว ห้ามเริ่มการปรึกษาใหม่ (ภาพ/เสียงเป็นข้อมูลสุขภาพ)
  const patient = await Patient.findById(appointment.patientId).select('consentStatus');
  if (patient?.consentStatus === 'CONSENT_WITHDRAWN') {
    throw new ApiError(403, 'ผู้ป่วยรายนี้ได้ถอนความยินยอมแล้ว ไม่สามารถเริ่มวิดีโอคอลได้');
  }

  if (await VideoSession.exists({ appointmentId, status: 'ENDED', endReason: { $in: AUTO_END_REASONS } })) {
    throw new ApiError(409, 'ห้องนี้ถูกปิดอัตโนมัติแล้ว');
  }

  const data = buildRtcToken({ channelName: appointmentId });

  await logAudit({
    userId: req.user.userId,
    userName: req.user.role,
    action: `Issued Agora RTC token for Appointment ${appointmentId}`,
    targetType: 'videosession',
    targetId: appointmentId,
    result: 'Success',
    ipAddress: req.ip,
  });

  res.status(200).json({ success: true, data });
});

export default { createOrGetVideoSession, getVideoSession, endVideoSession, getAgoraToken };
// GET /api/video-sessions/pending-review  (พยาบาล)
export const getPendingReviews = asyncHandler(async (req, res) => {
  res.status(200).json({ success: true, data: await reviews.listPendingReviews(req.user.roleRefId) });
});

// POST /api/video-sessions/:appointmentId/review  (พยาบาลเจ้าของนัด)
export const submitReviewOutcome = asyncHandler(async (req, res) => {
  const { appointmentId } = req.params;
  const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const outcome = req.body.outcome;
  if (!['COMPLETED', 'INCOMPLETE'].includes(outcome)) throw new ApiError(400, 'กรุณาเลือกผลการปรึกษา');
  const appointment = await reviews.confirmReview({
    appointmentId, outcome, nurseId: req.user.roleRefId, userId: req.user.userId,
    consultationNote: text(req.body.consultationNote, 5000), note: text(req.body.note, 1000),
    io: req.app.get('io'),
  });
  await logAudit({
    userId: req.user.userId, userName: req.user.role, action: `Reviewed disconnected consultation ${outcome} (Appointment ${appointmentId})`,
    targetType: 'appointment', targetId: appointmentId, result: 'Success', ipAddress: req.ip,
  });
  res.status(200).json({ success: true, data: appointment });
});
