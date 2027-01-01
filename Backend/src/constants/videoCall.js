/**
 * videoCall.js — นโยบายเวลาวิดีโอคอล
 * - สูงสุด 20 นาที นับจากเวลาที่ 2 ฝั่งเชื่อมต่อกันได้จริงครั้งแรก (VideoSession.connectedAt)
 * - พยาบาลขยายได้ครั้งละ 5 นาที ไม่เกิน 2 ครั้ง (กดได้ตั้งแต่ 5 นาทีสุดท้าย)
 * - ระบบไม่ตัดสายอัตโนมัติ (พยาบาลเป็นผู้จบการปรึกษา)
 */
export const CALL_DURATION_MINUTES = 20;
export const CALL_EXTENSION_MINUTES = 5;
export const MAX_CALL_EXTENSIONS = 2;

// ---------- สายหลุด / Grace Period ----------
export const AUTO_RECONNECT_MS = 30 * 1000; // ช่วงนี้ยังไม่ถือว่าหลุด (สลับเครือข่าย/รีเฟรช)
export const GRACE_MS = 5 * 60 * 1000; // นับจากวินาทีที่หลุด (รวม 30 วินาทีแรก)
export const EMPTY_ROOM_MS = 5 * 60 * 1000;

// ---------- Smart Auto-End (นับจากเวลานัด dueDateTime โดยใช้เวลาของ Server) ----------
export const NURSE_REMINDER_MINUTES = [5, 10]; // เตือนพยาบาลที่ยังไม่เข้าห้อง
export const NURSE_ABSENT_MINUTES = 15;
export const PATIENT_REMINDER_MINUTES = 10; // เตือนผู้ป่วยที่ยังไม่เข้าห้อง
export const PATIENT_LATE_ALERT_MINUTES = 15; // แจ้งพยาบาลว่าผู้ป่วยยังไม่เข้า
export const PATIENT_ABSENT_MINUTES = 20;
export const NURSE_AWAY_MS = GRACE_MS; // พยาบาลหลุด/ออก แล้วไม่กลับใน 5 นาที (เท่าช่วง Rejoin เดิม)
export const AUTO_END_LOOKBACK_MS = 24 * 60 * 60 * 1000; // ไม่ย้อนปิดนัดที่เก่ากว่านี้

export const AUTO_END_REASONS = ['NURSE_ABSENT', 'NURSE_DISCONNECTED', 'PATIENT_ABSENT', 'PATIENT_DISCONNECTED', 'PATIENT_LEFT_EARLY'];
export const AUTO_END_LABEL = {
  NURSE_ABSENT: 'พยาบาลไม่เข้าห้องตามเวลา',
  NURSE_DISCONNECTED: 'พยาบาลออกจากห้องและไม่กลับภายใน 5 นาที',
  PATIENT_ABSENT: 'ผู้ป่วยไม่เข้าห้องภายในเวลาที่กำหนด',
  PATIENT_DISCONNECTED: 'ผู้ป่วยออกจากห้องหรือหลุด และไม่กลับภายใน 5 นาที',
  PATIENT_LEFT_EARLY: 'ผู้ป่วยออกจากห้องก่อนเริ่มปรึกษา และไม่กลับภายใน 5 นาที',
};
