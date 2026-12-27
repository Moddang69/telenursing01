import { VideoSession, Appointment } from '../models/index.js';

/**
 * videoSessionEnd.service.js — กติกาการวางสาย (ใช้ร่วมกันทั้ง Socket และ REST)
 * การปรึกษาสิ้นสุด (นัดหมาย = COMPLETED) เมื่อเคยเชื่อมต่อกันแล้ว และ "ทั้งผู้ป่วยและพยาบาลกดวางสาย" เท่านั้น
 * วางสายฝั่งเดียว หรือหลุดการเชื่อมต่อ → ยังกลับเข้าห้องได้ (กลับเข้ามาแล้วการวางสายเดิมของฝั่งนั้นถูกล้าง)
 * ข้อยกเว้น: ผู้ป่วยไม่กลับมา → พยาบาลกด "ปิดการปรึกษา" เองได้ (closeByNurse)
 */
export const HANG_UP_FIELDS = { patient: 'patientHungUpAt', nurse: 'nurseHungUpAt' };

export async function recordHangUp({ appointmentId, role, consultationNote, wasConnected }) {
  const session = await VideoSession.findOne({ appointmentId });
  if (!session) return { happened: false, completed: false, session: null };

  const note = role === 'nurse' && consultationNote ? { consultationNote } : {};

  if (session.state === 'CALL_ENDED') {
    if (note.consultationNote) await VideoSession.updateOne({ appointmentId }, { $set: note });
    return { happened: true, completed: true, session: await VideoSession.findOne({ appointmentId }) };
  }

  // ยังไม่เคยเชื่อมต่อกัน → เป็นแค่การออกจากห้อง
  const happened = !!session.connectedAt || wasConnected === true || wasConnected === 'true';
  const field = HANG_UP_FIELDS[role];
  if (!happened || !field) {
    if (!happened) {
      session.state = 'WAITING_FOR_NURSE';
      session.endedAt = null;
      await session.save();
    }
    return { happened, completed: false, session };
  }

  // atomic: ถ้าสองฝั่งกดพร้อมกัน คำขอที่มาทีหลังจะเห็นเวลาวางสายครบทั้งคู่
  let updated = await VideoSession.findOneAndUpdate(
    { appointmentId },
    {
      $set: {
        [field]: new Date(),
        state: 'DISCONNECTED',
        ...note,
        ...(session.connectedAt ? {} : { connectedAt: new Date() }),
      },
    },
    { new: true }
  );

  const completed = !!(updated.patientHungUpAt && updated.nurseHungUpAt);
  if (completed) {
    updated = await VideoSession.findOneAndUpdate(
      { appointmentId },
      { $set: { state: 'CALL_ENDED', endedAt: new Date() } },
      { new: true }
    );
    // ไม่ทับสถานะที่ถูกยกเลิก/เลื่อน/ไม่มาตามนัดไปแล้ว
    await Appointment.updateOne(
      { _id: appointmentId, status: { $nin: ['CANCELLED', 'RESCHEDULED', 'NO_SHOW'] } },
      { $set: { status: 'COMPLETED' } }
    );
  }

  return { happened: true, completed, session: updated };
}

// คืน { error } ถ้าปิดไม่ได้ — ผู้เรียกต้องตรวจสิทธิ์พยาบาลและตรวจว่าผู้ป่วยไม่อยู่ในห้องก่อน
export async function closeByNurse({ appointmentId, consultationNote }) {
  const appointment = await Appointment.findById(appointmentId).select('status');
  if (!appointment || ['CANCELLED', 'RESCHEDULED', 'NO_SHOW'].includes(appointment.status)) {
    return { error: 'นัดหมายนี้ถูกยกเลิกหรือเปลี่ยนแปลงแล้ว' };
  }

  const session = await VideoSession.findOne({ appointmentId });
  if (!session?.connectedAt) return { error: 'ยังไม่เคยเริ่มการปรึกษา จึงปิดการปรึกษาไม่ได้' };

  const now = new Date();
  const updated = await VideoSession.findOneAndUpdate(
    { appointmentId },
    {
      $set: {
        state: 'CALL_ENDED',
        endedAt: session.endedAt || now,
        nurseHungUpAt: now,
        closedByNurseAt: now,
        ...(consultationNote ? { consultationNote } : {}),
      },
    },
    { new: true }
  );
  await Appointment.updateOne({ _id: appointmentId }, { $set: { status: 'COMPLETED' } });

  return { session: updated };
}
