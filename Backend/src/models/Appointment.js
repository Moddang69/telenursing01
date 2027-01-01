import mongoose from 'mongoose';

/**
 * Appointment.js (Phase 2 / 2.3 appointments)
 * preConsult เป็น Embedded Document (Phase 3.2 #7 — 1:1 lifecycle เดียวกัน, อ่านพร้อมกันเสมอ)
 */
const preConsultSchema = new mongoose.Schema(
  {
    location: { type: String, default: null }, // reverse-geocoded address string
    gpsCoordinates: {
      lat: { type: Number, default: null },
      lng: { type: Number, default: null },
    },
    emergencyContact: { type: String, default: null },
    latestGlucose: { type: String, default: null },
    latestBP: { type: String, default: null },
    painLevel: { type: Number, min: 0, max: 10, default: null },
    symptoms: { type: [String], default: [] },
    otherSymptom: { type: String, default: null },
    hospitalizedLastMonth: { type: Boolean, default: null },
    submittedAt: { type: Date, default: null },
  },
  { _id: false }
);

// ผู้ป่วยขอเลื่อนนัด — พยาบาลเป็นผู้เลื่อน/ยกเลิก-สร้างใหม่เอง แล้วกด "รับทราบ" เพื่อปิดคำขอ
const rescheduleRequestSchema = new mongoose.Schema(
  {
    status: { type: String, enum: ['PENDING', 'HANDLED'], default: 'PENDING' },
    reason: { type: String, required: true, trim: true, maxlength: 300 },
    preferredNote: { type: String, default: '', trim: true, maxlength: 200 }, // วัน/เวลาที่สะดวก (ข้อความอิสระ)
    requestedAt: { type: Date, default: Date.now },
    requestedByUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    handledAt: { type: Date, default: null },
    handledByUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    handledNote: { type: String, default: '', trim: true, maxlength: 300 },
  },
  { _id: false }
);

const appointmentSchema = new mongoose.Schema(
  {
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
    date: { type: Date, required: true },
    time: { type: String, required: true }, // "HH:mm"
    dueDateTime: { type: Date, required: true },
    reason: { type: String, default: null },
    note: { type: String, default: null },
    status: {
      type: String,
      enum: [
        'SCHEDULED',
        'WAITING',
        'PATIENT_JOINED',
        'NURSE_JOINED',
        'IN_CONSULTATION',
        'COMPLETED',
        'CANCELLED',
        'NO_SHOW',
        'PENDING_REVIEW', // ผู้ป่วยหลุด รอพยาบาลยืนยันผล
        'INCOMPLETE', // พยาบาลยืนยันว่าไม่สมบูรณ์ ต้องนัดใหม่
        'NOT_SERVED', // ระบบปิดห้องเพราะฝั่งพยาบาลไม่อยู่ (ตั้งโดยระบบเท่านั้น)
        'RESCHEDULED',
      ],
      default: 'SCHEDULED',
    },
    // ตั้งเมื่อระบบปิดห้องอัตโนมัติ (ใช้แสดงผลและรายงานของ Admin)
    autoClose: { reason: { type: String }, at: { type: Date } },
    // ผลที่พยาบาลยืนยันหลังผู้ป่วยหลุด
    review: {
      outcome: { type: String, enum: ['COMPLETED', 'INCOMPLETE'] },
      note: { type: String, maxlength: 1000 },
      at: { type: Date },
      byUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    },
    preConsult: { type: preConsultSchema, default: null },
    rescheduleRequest: { type: rescheduleRequestSchema, default: null },
  },
  { timestamps: true }
);

appointmentSchema.index({ nurseId: 1, dueDateTime: 1 });
appointmentSchema.index({ patientId: 1, dueDateTime: -1 });
appointmentSchema.index({ status: 1 });
appointmentSchema.index({ 'autoClose.at': -1 });
appointmentSchema.index({ dueDateTime: 1 }); // Retention purge

export default mongoose.model('Appointment', appointmentSchema);
