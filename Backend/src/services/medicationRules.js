/**
 * medicationRules.js — กฎคำนวณตารางยา/การกินยา (ฟังก์ชันล้วน ไม่แตะฐานข้อมูล ทดสอบง่าย)
 * วัน/เวลาทั้งหมดใช้เวลาประเทศไทย (UTC+7 ไม่มี DST)
 */
import {
  MEDICATION_REMINDER_GRACE_MIN,
  MEDICATION_MISSED_AFTER_MIN,
  MEDICATION_MISSED_WINDOW_MIN,
} from '../constants/notification.js';

const BKK_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const pad = (n) => String(n).padStart(2, '0');

/** { date: 'YYYY-MM-DD', minutes: นาทีนับจาก 00:00 } ของเวลาประเทศไทย */
export function bangkokParts(now = new Date()) {
  const d = new Date(new Date(now).getTime() + BKK_OFFSET_MS);
  return {
    date: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`,
    minutes: d.getUTCHours() * 60 + d.getUTCMinutes(),
  };
}

export const toMinutes = (hhmm) => {
  const [h, m] = String(hhmm).split(':').map(Number);
  return h * 60 + m;
};

/** 'YYYY-MM-DD' ย้อนหลัง n วัน (n=0 คือวันนั้น) */
export function shiftDate(dateStr, deltaDays) {
  const t = new Date(`${dateStr}T00:00:00.000Z`).getTime() + deltaDays * DAY_MS;
  const d = new Date(t);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

const dayOf = (value) => (value ? bangkokParts(value).date : null);

/** ยานี้ต้องกินในวัน date ไหม (ยัง active, อยู่ในช่วงเริ่ม–สิ้นสุด; ไม่มี startDate = นับจากวันที่เพิ่มยา) */
export function isDueOn(med, date) {
  if (!med.active) return false;
  const start = dayOf(med.startDate) || dayOf(med.createdAt);
  if (start && date < start) return false;
  const end = dayOf(med.endDate);
  if (end && date > end) return false;
  return true;
}

export const slotKey = (medicationId, time) => `${medicationId}|${time}`;

/**
 * ตารางยาของวัน date — 1 แถวต่อ (ยา × เวลา)
 * status: 'taken' | 'skipped' | 'pending'; overdue = ยัง pending และเลยเวลาไปแล้ว graceMinutes (หรือเป็นวันที่ผ่านมาแล้ว)
 */
export function buildDaySchedule({ medications, logs, date, now = new Date(), graceMinutes = 60 }) {
  const today = bangkokParts(now);
  const byKey = new Map(logs.filter((l) => l.date === date).map((l) => [slotKey(l.medicationId, l.time), l]));
  const rows = [];
  for (const med of medications) {
    if (!isDueOn(med, date)) continue;
    for (const time of [...new Set(med.times || [])]) {
      const log = byKey.get(slotKey(med._id, time));
      const status = log ? log.status : 'pending';
      const overdue = status === 'pending' && (date < today.date || (date === today.date && today.minutes >= toMinutes(time) + graceMinutes));
      rows.push({
        medicationId: String(med._id), name: med.name, dosage: med.dosage || '', instructions: med.instructions || '',
        time, status, overdue, logId: log ? String(log._id) : null,
      });
    }
  }
  return rows.sort((a, b) => (a.time === b.time ? a.name.localeCompare(b.name, 'th') : a.time < b.time ? -1 : 1));
}

/**
 * สรุปการกินยา N วันล่าสุด (รวมวันนี้) — นับเฉพาะมื้อที่ \"ถึงเวลาแล้ว\"
 * missed = ถึงเวลาแล้วแต่ไม่มีการยืนยัน; percent = taken / expected
 */
export function computeAdherence({ medications, logs, days = 7, now = new Date() }) {
  const today = bangkokParts(now);
  const byKey = new Map(logs.map((l) => [`${l.date}|${slotKey(l.medicationId, l.time)}`, l]));
  let expected = 0; let taken = 0; let skipped = 0; let missed = 0;
  for (let i = 0; i < days; i += 1) {
    const date = shiftDate(today.date, -i);
    for (const med of medications) {
      if (!isDueOn(med, date)) continue;
      for (const time of [...new Set(med.times || [])]) {
        if (date === today.date && today.minutes < toMinutes(time)) continue; // ยังไม่ถึงเวลา
        expected += 1;
        const log = byKey.get(`${date}|${slotKey(med._id, time)}`);
        if (log?.status === 'taken') taken += 1;
        else if (log?.status === 'skipped') skipped += 1;
        else missed += 1;
      }
    }
  }
  return { days, expected, taken, skipped, missed, percent: expected ? Math.round((taken / expected) * 100) : null };
}

/**
 * มื้อที่ \"ถึงเวลาต้องแจ้ง\" ณ ตอนนี้ (เฉพาะวันนี้) และยังไม่มีการยืนยัน
 *  reminders = ถึงเวลากิน และไม่เลยเวลามาเกิน MEDICATION_REMINDER_GRACE_MIN
 *  missed    = เลยเวลามาระหว่าง MISSED_AFTER ถึง MISSED_AFTER + WINDOW นาที (แจ้งผู้ดูแลครั้งเดียวตาม dedupeKey)
 */
export function computeMedicationAlerts({ medications, logs, now = new Date() }) {
  const today = bangkokParts(now);
  const done = new Set(logs.filter((l) => l.date === today.date).map((l) => slotKey(l.medicationId, l.time)));
  const reminders = []; const missed = [];
  for (const med of medications) {
    if (!isDueOn(med, today.date)) continue;
    for (const time of [...new Set(med.times || [])]) {
      if (done.has(slotKey(med._id, time))) continue;
      const late = today.minutes - toMinutes(time);
      const item = { medicationId: String(med._id), patientId: String(med.patientId), name: med.name, dosage: med.dosage || '', date: today.date, time };
      if (late >= 0 && late <= MEDICATION_REMINDER_GRACE_MIN) reminders.push(item);
      if (late >= MEDICATION_MISSED_AFTER_MIN && late < MEDICATION_MISSED_AFTER_MIN + MEDICATION_MISSED_WINDOW_MIN) missed.push(item);
    }
  }
  return { reminders, missed };
}

/** ถึงเวลาเตือนให้บันทึกน้ำตาลหรือยัง: เวลาตั้งไว้ผ่านมาแล้วไม่เกิน graceMinutes */
export function isRecordReminderDue({ time, now = new Date(), graceMinutes = 60 }) {
  const { minutes } = bangkokParts(now);
  const late = minutes - toMinutes(time);
  return late >= 0 && late <= graceMinutes;
}
