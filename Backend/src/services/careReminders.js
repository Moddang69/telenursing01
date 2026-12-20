import { Medication, MedicationLog, Patient, HealthRecord, NotificationSetting } from '../models/index.js';
import { computeMedicationAlerts, bangkokParts, isRecordReminderDue } from './medicationRules.js';
import { DEFAULT_RECORD_REMINDER } from '../constants/notification.js';
import { createNotifications, getPatientCircle, LINKS } from './notification.service.js';

/**
 * careReminders.js — ตัวเตือนตามเวลา (รันทุกนาทีพร้อม reminder เดิมใน notificationScheduler)
 *  1) ถึงเวลากินยา → แจ้งผู้ป่วย (ถ้ายังไม่ยืนยัน)
 *  2) เลยเวลากินยา 2 ชม. แล้วยังไม่ยืนยัน → แจ้งผู้ดูแลที่มีสิทธิ์ดูข้อมูลสุขภาพ
 *  3) ถึงเวลาที่ผู้ป่วยตั้งไว้ และวันนี้ยังไม่มีบันทึกน้ำตาล → เตือนให้บันทึก (ผู้ใช้ต้องเปิดเองก่อน)
 * กันแจ้งซ้ำด้วย dedupeKey ต่อ (ยา+วัน+เวลา+ผู้รับ) / (ผู้ใช้+วัน) — รันซ้ำหรือรีสตาร์ทเซิร์ฟเวอร์ได้อย่างปลอดภัย
 * ผู้ใช้ปิดการเตือนยาได้ที่ NotificationSetting.medication.enabled
 */
const hhmm = (t) => `${t} น.`;

async function settingsFor(userIds) {
  const docs = await NotificationSetting.find({ userId: { $in: userIds } });
  return new Map(docs.map((d) => [String(d.userId), d]));
}

export async function runMedicationCheck(now = new Date()) {
  const today = bangkokParts(now).date;
  const medications = await Medication.find({ active: true, 'times.0': { $exists: true } });
  if (!medications.length) return 0;

  const logs = await MedicationLog.find({ medicationId: { $in: medications.map((m) => m._id) }, date: today });
  const { reminders, missed } = computeMedicationAlerts({ medications, logs, now });
  if (!reminders.length && !missed.length) return 0;

  const patientIds = [...new Set([...reminders, ...missed].map((a) => a.patientId))];
  const circles = new Map();
  for (const pid of patientIds) circles.set(pid, await getPatientCircle(pid, { caregiverPermission: 'viewHealthData' }));

  const allUserIds = [...circles.values()].flatMap((c) => [c.patientUserId, ...c.caregiverUserIds]).filter(Boolean);
  const settings = await settingsFor(allUserIds);
  const medOn = (uid) => settings.get(String(uid))?.medication?.enabled !== false;

  const entries = [];
  for (const a of reminders) {
    const c = circles.get(a.patientId);
    if (!c?.patientUserId || !medOn(c.patientUserId)) continue;
    entries.push({
      userId: c.patientUserId,
      type: 'MEDICATION_REMINDER',
      title: 'ถึงเวลากินยา',
      body: `${a.name}${a.dosage ? ` ${a.dosage}` : ''} เวลา ${hhmm(a.time)}`,
      link: LINKS.patientMedications,
      data: { patientId: a.patientId, medicationId: a.medicationId, date: a.date, time: a.time },
      dedupeKey: `med:${a.medicationId}:${a.date}:${a.time}:${c.patientUserId}`,
    });
  }
  for (const a of missed) {
    const c = circles.get(a.patientId);
    if (!c) continue;
    for (const uid of c.caregiverUserIds.filter(medOn)) {
      entries.push({
        userId: uid,
        type: 'MEDICATION_MISSED',
        title: `ยังไม่ได้ยืนยันการกินยา — ${c.patientName}`,
        body: `${a.name} เวลา ${hhmm(a.time)}`,
        link: LINKS.caregiverMedications,
        data: { patientId: a.patientId, medicationId: a.medicationId, date: a.date, time: a.time },
        dedupeKey: `med-missed:${a.medicationId}:${a.date}:${a.time}:${uid}`,
      });
    }
  }
  return (await createNotifications(entries)).length;
}

export async function runRecordReminderCheck(now = new Date()) {
  const { date } = bangkokParts(now);
  const docs = await NotificationSetting.find({ 'recordReminder.enabled': true });
  const due = docs.filter((d) => isRecordReminderDue({ time: d.recordReminder?.time || DEFAULT_RECORD_REMINDER.time, now }));
  if (!due.length) return 0;

  const patients = await Patient.find({ userId: { $in: due.map((d) => d.userId) } }).select('userId');
  // บันทึกสุขภาพเก็บ date เป็นเที่ยงคืน UTC ของวันที่ที่ผู้ใช้เลือก (ส่ง 'YYYY-MM-DD' มา)
  const dayStart = new Date(`${date}T00:00:00.000Z`);
  const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);
  const entries = [];
  for (const p of patients) {
    const done = await HealthRecord.exists({ patientId: p._id, type: 'SMBG', date: { $gte: dayStart, $lt: dayEnd } });
    if (done) continue;
    entries.push({
      userId: p.userId,
      type: 'RECORD_REMINDER',
      title: 'อย่าลืมบันทึกระดับน้ำตาลวันนี้',
      body: 'วันนี้ยังไม่ได้บันทึกระดับน้ำตาลในเลือด',
      link: `${LINKS.patientHealthLog}?tab=smbg`,
      data: { date },
      dedupeKey: `record:${p.userId}:${date}`,
    });
  }
  return (await createNotifications(entries)).length;
}

export async function runCareReminderChecks(now = new Date()) {
  const a = await runMedicationCheck(now);
  const b = await runRecordReminderCheck(now);
  return a + b;
}

export default { runMedicationCheck, runRecordReminderCheck, runCareReminderChecks };
