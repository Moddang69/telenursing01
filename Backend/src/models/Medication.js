import mongoose from 'mongoose';

/**
 * Medication.js — รายการยาของผู้ป่วย (ผู้ป่วย/ผู้ดูแล/พยาบาลเพิ่มได้)
 * ระบบเก็บ "ชื่อยา ขนาด เวลากิน" เพื่อเตือน/ติดตามการกินยาเท่านั้น — ไม่ตรวจขนาดยา ไม่เตือนยาตีกัน และไม่ใช่ใบสั่งยา
 * times = เวลากินต่อวัน (HH:mm เวลาประเทศไทย) ไม่ซ้ำกัน
 */
const medicationSchema = new mongoose.Schema(
  {
    patientId: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    dosage: { type: String, default: '', trim: true, maxlength: 100 },
    instructions: { type: String, default: '', trim: true, maxlength: 300 },
    times: { type: [String], default: [] },
    active: { type: Boolean, default: true },
    startDate: { type: Date, default: null },
    endDate: { type: Date, default: null },
    createdByRole: { type: String, enum: ['patient', 'caregiver', 'nurse'], required: true },
    createdByUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

medicationSchema.index({ patientId: 1, active: 1 });

export default mongoose.model('Medication', medicationSchema);
