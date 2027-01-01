import { uiLocale } from '../i18n/locale.js';
/**
 * displayLabels — ข้อความภาษาไทยสำหรับ "แสดงผล" เท่านั้น
 * ไม่ใช่ตรรกะทางคลินิก/ไม่แตะค่าสถานะจาก Backend (แค่แปลงรหัสสถานะเป็นข้อความที่อ่านเข้าใจ)
 */
export const APPOINTMENT_STATUS_LABEL = Object.freeze({
  SCHEDULED: 'นัดหมายแล้ว',
  WAITING: 'รอเข้าห้อง',
  PATIENT_JOINED: 'ผู้ป่วยเข้าห้องแล้ว',
  NURSE_JOINED: 'พยาบาลเข้าห้องแล้ว',
  IN_CONSULTATION: 'กำลังปรึกษา',
  COMPLETED: 'เสร็จสิ้น',
  CANCELLED: 'ยกเลิก',
  NO_SHOW: 'ไม่มาตามนัด',
  NOT_SERVED: 'ไม่ได้รับบริการ',
  PENDING_REVIEW: 'รอยืนยันผล',
  INCOMPLETE: 'ไม่สมบูรณ์ ต้องนัดใหม่',
  RESCHEDULED: 'เลื่อนนัด',
});

export const appointmentStatusLabel = (status) => APPOINTMENT_STATUS_LABEL[status] || status || '';

/** "2026-12-13" -> "13 ธ.ค. 2569" (ปี พ.ศ.) — ใช้แสดงผลเท่านั้น */
export function formatThaiDate(value, opts = { day: 'numeric', month: 'short', year: 'numeric' }) {
  if (!value) return '';
  const d = new Date(`${String(value).slice(0, 10)}T00:00:00`);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString(uiLocale(), opts);
}

/** ทักทายตามช่วงเวลา */
export function greetingForNow(date = new Date()) {
  const h = date.getHours();
  if (h < 12) return 'สวัสดีตอนเช้า';
  if (h < 17) return 'สวัสดีตอนบ่าย';
  return 'สวัสดีตอนเย็น';
}

export const CONSENT_STATUS_LABEL = Object.freeze({
  GIVEN: 'ให้ความยินยอมแล้ว',
  NOT_GIVEN: 'ยังไม่ได้ให้ความยินยอม',
  CONSENT_WITHDRAWN: 'ถอนความยินยอมแล้ว',
});
export const consentStatusLabel = (s) => CONSENT_STATUS_LABEL[s] || s || '-';
