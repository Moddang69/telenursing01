import mongoose from 'mongoose';

/**
 * MedicationLog.js — การยืนยันกินยา/ข้ามยา ต่อ 1 มื้อ (ยา + วัน + เวลา)
 * date = 'YYYY-MM-DD' ตามวันของประเทศไทย, time = 'HH:mm' ตรงกับ Medication.times
 * ไม่มีเอกสาร = ยังไม่ยืนยัน (pending) — "พลาดยา" คำนวณจากเวลา ไม่ได้เก็บเป็นสถานะ
 * เก็บ 31 วันตามนโยบายเดียวกับบันทึกอาหาร/ออกกำลังกาย (constants/retention.js)
 */
const medicationLogSchema = new mongoose.Schema(
  {
    patientId: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true },
    medicationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Medication', required: true },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    time: { type: String, required: true, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
    status: { type: String, enum: ['taken', 'skipped'], required: true },
    loggedAt: { type: Date, default: Date.now },
    recordedByRole: { type: String, enum: ['patient', 'caregiver'], required: true },
    recordedByUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

medicationLogSchema.index({ medicationId: 1, date: 1, time: 1 }, { unique: true });
medicationLogSchema.index({ patientId: 1, date: -1 });
medicationLogSchema.index({ createdAt: 1 }); // Retention purge

export default mongoose.model('MedicationLog', medicationLogSchema);
