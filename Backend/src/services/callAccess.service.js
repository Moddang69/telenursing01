import { CaregiverLink, Patient } from '../models/index.js';

/**
 * ฝั่งของผู้ใช้ในห้องปรึกษา: 'patient' | 'nurse' | null (ไม่มีสิทธิ์)
 * ผู้ดูแลใช้ที่นั่งฝั่งผู้ป่วย เมื่อลิงก์ ACTIVE + ผู้ป่วยไม่ได้ถอนความยินยอม (ไม่ต้องเปิดสิทธิ์รายคน)
 * ตรวจใหม่ทุกคำสั่ง การถอนสิทธิ์จึงมีผลทันที
 */
export async function callSide(user, appointment) {
  const { role, roleRefId } = user;
  if (role === 'patient') return roleRefId === String(appointment.patientId) ? 'patient' : null;
  if (role === 'nurse') return roleRefId === String(appointment.nurseId) ? 'nurse' : null;
  if (role !== 'caregiver') return null;
  const link = await CaregiverLink.exists({
    caregiverId: roleRefId, patientId: appointment.patientId, status: 'ACTIVE',
  });
  if (!link) return null;
  const patient = await Patient.findById(appointment.patientId).select('consentStatus');
  return patient && patient.consentStatus !== 'CONSENT_WITHDRAWN' ? 'patient' : null;
}
