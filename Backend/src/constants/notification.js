/**
 * constants/notification.js — ค่าคงที่ของระบบแจ้งเตือน (ไม่พึ่ง Mongoose จึงใช้ร่วมกับเทสต์/ตัวตั้งเวลาได้)
 */

// การแจ้งเตือนล่วงหน้าก่อนวิดีโอคอล: ตั้งได้สูงสุด 3 ครั้ง ช่วง 0 นาที – 4 สัปดาห์
export const MAX_REMINDERS = 3;
export const MAX_OFFSET_MINUTES = 4 * 7 * 24 * 60; // 40320

// ค่าต้นแบบ: 1 วัน และ 1 ชั่วโมงก่อนวิดีโอคอล
export const DEFAULT_REMINDER_OFFSETS = [1440, 60];

export const NOTIFICATION_TYPES = [
  'APPOINTMENT_CREATED', // มีนัดหมายใหม่
  'APPOINTMENT_REMINDER', // เตือนล่วงหน้าก่อนวิดีโอคอล
  'APPOINTMENT_CANCELLED', // นัดหมายถูกยกเลิก (เพิ่มเติม)
  'CARE_PLAN_NEW', // มีแผนการดูแลใหม่
  'EDUCATION_NEW', // มีความรู้สุขภาพใหม่
  'HEALTH_ABNORMAL', // ค่าสุขภาพผิดปกติ (พยาบาล / ผู้ดูแลเมื่อระดับ HIGH, CRITICAL)
  'RECORD_REMINDER', // เตือนให้บันทึกระดับน้ำตาลวันนี้ (ผู้ป่วย — เปิดใช้เองได้)
  'MEDICATION_REMINDER', // ถึงเวลากินยา (ผู้ป่วย)
  'MEDICATION_MISSED', // ยังไม่ได้ยืนยันการกินยาเกินเวลา (ผู้ดูแล)
  'APPOINTMENT_RESCHEDULE_REQUEST', // ผู้ป่วยขอเลื่อนนัด (พยาบาล)
  'APPOINTMENT_RESCHEDULE_HANDLED', // พยาบาลรับทราบ/ดำเนินการคำขอเลื่อนนัดแล้ว (ผู้ป่วย)
  'CALL_LATE', // เตือนคนที่ยังไม่เข้าห้องวิดีโอคอล
  'CALL_REVIEWED', // พยาบาลยืนยันผลแล้ว
  'CALL_AUTO_CLOSED', // ระบบปิดห้องอัตโนมัติ
  'CALL_ATTENTION', // ผู้ป่วยหลุดจากวิดีโอคอล พยาบาลขอให้ผู้ดูแลช่วยติดต่อ
  'MEDICATION_CHANGED', // พยาบาลเพิ่ม/แก้ไข/หยุดใช้ยา (ผู้ป่วย + ผู้ดูแลที่ดูข้อมูลสุขภาพได้)
];

// ผู้ดูแลได้รับแจ้ง "ค่าผิดปกติ" เฉพาะระดับที่รุนแรง เพื่อไม่ให้แจ้งเตือนถี่จนถูกมองข้าม (WARNING ไปที่พยาบาลอย่างเดียวเหมือนเดิม)
export const CAREGIVER_ALERT_SEVERITIES = ['HIGH', 'CRITICAL'];

// เตือนให้บันทึกน้ำตาล: ค่าต้นแบบ "ปิด" (ผู้ใช้เลือกเปิดเอง) เวลา 09:00 น. (เวลาประเทศไทย)
export const DEFAULT_RECORD_REMINDER = { enabled: false, time: '09:00' };

// ยา: เตือนเมื่อถึงเวลา (ไม่เกิน 30 นาทีหลังเวลากิน), แจ้งผู้ดูแลเมื่อเลยเวลา 2–3 ชม. แล้วยังไม่ยืนยัน
export const MEDICATION_LIMITS = { maxPerPatient: 30, maxTimesPerDay: 6 };
export const MEDICATION_REMINDER_GRACE_MIN = 30;
export const MEDICATION_MISSED_AFTER_MIN = 120;
export const MEDICATION_MISSED_WINDOW_MIN = 60;

// เวลาที่ผู้ใช้แก้ไข/ลบบันทึกสุขภาพที่ตัวเองกรอกได้ (ชั่วโมงนับจากเวลาบันทึก) — ปรับด้วย env HEALTH_RECORD_EDIT_WINDOW_HOURS
export const DEFAULT_HEALTH_RECORD_EDIT_WINDOW_HOURS = 24;

// สถานะนัดหมายที่ยังไม่สิ้นสุด — ใช้เลือกนัดที่ต้องเตือน
export const ACTIVE_APPOINTMENT_STATUSES = ['SCHEDULED', 'WAITING', 'PATIENT_JOINED', 'NURSE_JOINED', 'IN_CONSULTATION'];

// ตรวจรายการ offset (นาที) — คืนข้อความ error หรือ null ถ้าถูกต้อง
export function validateReminderOffsets(reminders) {
  if (!Array.isArray(reminders)) return 'reminders ต้องเป็นอาร์เรย์';
  if (reminders.length > MAX_REMINDERS) return `ตั้งการแจ้งเตือนล่วงหน้าได้สูงสุด ${MAX_REMINDERS} ครั้ง`;
  for (const m of reminders) {
    if (!Number.isInteger(m) || m < 0 || m > MAX_OFFSET_MINUTES) {
      return 'เวลาแจ้งเตือนล่วงหน้าต้องอยู่ระหว่าง 0 นาที ถึง 4 สัปดาห์';
    }
  }
  if (new Set(reminders).size !== reminders.length) return 'มีเวลาแจ้งเตือนล่วงหน้าซ้ำกัน';
  return null;
}