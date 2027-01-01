import mongoose from 'mongoose';

/**
 * VideoSession.js (Phase 2 / 2.3 videosessions)
 * Referenced จาก Appointment (Phase 3.2 #8) — state เปลี่ยนบ่อยระหว่าง call
 * recordingPolicy เป็น CONFIGURABLE ตาม Master Prompt constraint (ห้ามตัดสินใจเรื่อง Legal/Recording เอง)
 */
const partySchema = new mongoose.Schema(
  {
    // NEVER = ยังไม่เคยเข้า, IN = อยู่ในห้อง, DROPPED = หลุด, LEFT = กดออกเอง
    state: { type: String, enum: ['NEVER', 'IN', 'DROPPED', 'LEFT'], default: 'NEVER' },
    actor: { type: String, default: null }, // ผู้ที่นั่งฝั่งนี้จริง: patient / caregiver / nurse
    socketId: { type: String, default: null }, // อุปกรณ์/แท็บที่ใช้งานอยู่
    deviceId: { type: String, default: null },
    joinedAt: { type: Date, default: null },
    droppedAt: { type: Date, default: null },
    inSince: { type: Date, default: null }, // อยู่ในห้องรอบปัจจุบันตั้งแต่เมื่อใด
    awaySince: { type: Date, default: null }, // หลุดหรือกดออกตั้งแต่เมื่อใด
    graceEndsAt: { type: Date, default: null },
  },
  { _id: false }
);

const videoSessionSchema = new mongoose.Schema(
  {
    appointmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Appointment',
      required: true,
      unique: true,
    },
    patientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Patient',
      required: true,
    },
    nurseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Nurse',
      required: true,
    },
    state: {
      type: String,
      enum: [
        'WAITING_FOR_NURSE',
        'NURSE_JOINED',
        'CONNECTING',
        'CONNECTED',
        'RECONNECTING',
        'DISCONNECTED',
        'CALL_ENDED',
      ],
      default: 'WAITING_FOR_NURSE',
    },
    startedAt: { type: Date, default: null },
    // เวลาที่ 2 ฝั่งเชื่อมต่อกันได้จริงครั้งแรก — ใช้แยก "คุยกันแล้ว" (จบ = COMPLETED) ออกจาก "คู่สนทนาไม่เข้า แล้วกดวาง" (ยังเข้าใหม่ได้)
    connectedAt: { type: Date, default: null },
    endedAt: { type: Date, default: null },
    extensionCount: { type: Number, default: 0 },
    // ---------- Single Source of Truth ของการปรึกษา (ดู services/callSession.service.js) ----------
    status: {
      type: String,
      enum: ['WAITING', 'ACTIVE', 'RECONNECTING_WAIT', 'PAUSED_BY_USER', 'ENDED'],
      default: 'WAITING',
    },
    sessionEndsAt: { type: Date, default: null },
    graceEndsAt: { type: Date, default: null }, // ของฝั่งที่หลุดอยู่ (หมดก่อน)
    emptyRoomEndsAt: { type: Date, default: null },
    emptyRoomExpired: { type: Boolean, default: false },
    endReason: { type: String, enum: ['NURSE_ENDED', 'COMPLETED', 'DROPPED_TIMEOUT', 'CANCELLED', 'NURSE_ABSENT', 'NURSE_DISCONNECTED', 'PATIENT_ABSENT', 'PATIENT_DISCONNECTED', 'PATIENT_LEFT_EARLY', null], default: null },
    endedBy: { type: String, default: null },
    presence: {
      patient: { type: partySchema, default: () => ({}) },
      nurse: { type: partySchema, default: () => ({}) },
    },
    // Audit Trail: joinedAt / droppedAt / rejoinedAt / left / ended
    events: [{ _id: false, type: { type: String }, role: String, actor: String, at: Date }],
    dueDateTime: { type: Date, default: null }, // สำเนาเวลานัด ใช้คำนวณเส้นตาย
    finalizedAt: { type: Date, default: null }, // อัปเดตนัด/แจ้งเตือน/Audit หลังปิดอัตโนมัติครบแล้ว
    agoraClosedAt: { type: Date, default: null },
    agoraAttempts: { type: Number, default: 0 },
    consultationNote: { type: String, default: null },
    // CONFIGURABLE — ค่า default สำหรับ Prototype เท่านั้น ต้องตรวจสอบนโยบายจริงก่อนใช้งานจริง
    recordingPolicy: {
      type: String,
      default: 'NOT_RECORDED',
    },
  },
  { timestamps: { createdAt: true, updatedAt: false }, optimisticConcurrency: true }
);

videoSessionSchema.index({ status: 1 });
videoSessionSchema.index({ nurseId: 1, startedAt: -1 });
videoSessionSchema.index({ createdAt: 1 }); // Retention purge

export default mongoose.model('VideoSession', videoSessionSchema);
