import request from 'supertest';
import app from '../../src/app.js';
import { Medication, MedicationLog, Notification, NotificationSetting, HealthRecord } from '../../src/models/index.js';
import { runMedicationCheck, runRecordReminderCheck } from '../../src/services/careReminders.js';
import { ensureCollections } from '../helpers/ensureCollections.js';
import { createPatient, createNurseFor, createCaregiverFor, smbgBody } from '../helpers/people.js';
import { bangkokParts } from '../../src/services/medicationRules.js';

// เวลาไทย HH:mm ของวันนี้ -> Date (UTC)
const bkk = (hhmm, date = bangkokParts().date) => { const [h, m] = hhmm.split(':').map(Number); const d = new Date(`${date}T00:00:00.000Z`); d.setUTCHours(h - 7, m); return d; };
const addMed = (p, over = {}) => Medication.create({ patientId: p.patientId, name: 'Metformin', dosage: '500 mg', times: ['08:00'], createdByRole: 'patient', createdByUserId: p.userId, startDate: new Date('2020-01-01'), ...over });
const notifs = (userId, type) => Notification.find({ userId, ...(type ? { type } : {}) });

describe('ตัวเตือนตามเวลา (ยา / บันทึกน้ำตาล) และแจ้งผู้ดูแล', () => {
  beforeAll(async () => { await ensureCollections(); });

  test('ถึงเวลากินยา → แจ้งผู้ป่วย 1 ครั้ง; รันซ้ำไม่แจ้งซ้ำ; ยืนยันแล้วไม่แจ้ง', async () => {
    const p = await createPatient();
    await addMed(p);
    expect(await runMedicationCheck(bkk('07:50'))).toBe(0); // ยังไม่ถึงเวลา
    expect(await runMedicationCheck(bkk('08:05'))).toBe(1);
    expect(await runMedicationCheck(bkk('08:06'))).toBe(0); // dedupe
    const n = await notifs(p.userId, 'MEDICATION_REMINDER');
    expect(n).toHaveLength(1);
    expect(n[0].body).toContain('Metformin');
    expect(n[0].link).toBe('/patient/medications');

    const p2 = await createPatient();
    const med = await addMed(p2);
    await MedicationLog.create({ patientId: p2.patientId, medicationId: med._id, date: bangkokParts().date, time: '08:00', status: 'taken', recordedByRole: 'patient', recordedByUserId: p2.userId });
    expect(await runMedicationCheck(bkk('08:05'))).toBe(0);
    expect(await notifs(p2.userId)).toHaveLength(0);
  });

  test('เลยเวลา 2 ชม. ยังไม่ยืนยัน → แจ้งผู้ดูแลที่มีสิทธิ์ดูข้อมูลสุขภาพเท่านั้น (ไม่แจ้งผู้ป่วยซ้ำ)', async () => {
    const p = await createPatient();
    await addMed(p);
    const cg = await createCaregiverFor(p, { viewHealthData: true });
    const blocked = await createCaregiverFor(p, { viewHealthData: false });

    expect(await runMedicationCheck(bkk('10:10'))).toBe(1);
    expect(await notifs(cg.userId, 'MEDICATION_MISSED')).toHaveLength(1);
    expect(await notifs(blocked.userId)).toHaveLength(0);
    expect(await notifs(p.userId)).toHaveLength(0); // เลยช่วงเตือนผู้ป่วยแล้ว
    expect(await runMedicationCheck(bkk('10:20'))).toBe(0); // ไม่แจ้งซ้ำ
  });

  test('ผู้ใช้ปิดการเตือนยาได้ (medication.enabled=false) — ผ่าน API ตั้งค่า', async () => {
    const p = await createPatient();
    await addMed(p);
    const res = await request(app).put('/api/notifications/settings').set('Authorization', `Bearer ${p.token}`).send({ medication: { enabled: false } });
    expect(res.status).toBe(200);
    expect(res.body.data.medication.enabled).toBe(false);
    expect(res.body.data.videoCall.enabled).toBe(true); // ส่วนที่ไม่ได้ส่งไม่ถูกแตะ
    expect(await runMedicationCheck(bkk('08:05'))).toBe(0);
  });

  test('ตั้งค่าเตือนบันทึกน้ำตาล: ตรวจรูปแบบ, ค่าต้นแบบปิด, อ่านกลับได้', async () => {
    const p = await createPatient();
    const get = () => request(app).get('/api/notifications/settings').set('Authorization', `Bearer ${p.token}`);
    expect((await get()).body.data.recordReminder).toEqual({ enabled: false, time: '09:00' });
    const put = (body) => request(app).put('/api/notifications/settings').set('Authorization', `Bearer ${p.token}`).send(body);
    expect((await put({ recordReminder: { enabled: true, time: '9am' } })).status).toBe(422);
    expect((await put({})).status).toBe(422);
    expect((await put({ recordReminder: { enabled: true, time: '07:30' } })).status).toBe(200);
    expect((await get()).body.data.recordReminder).toEqual({ enabled: true, time: '07:30' });
    // เรียกแบบเดิม (เฉพาะ videoCall) ต้องยังใช้ได้ และไม่ล้างค่าเตือนบันทึกน้ำตาล
    expect((await put({ videoCall: { enabled: true, reminders: [60] } })).status).toBe(200);
    expect((await get()).body.data.recordReminder.enabled).toBe(true);
  });

  test('เตือนให้บันทึกน้ำตาล: เฉพาะผู้ที่เปิดไว้, ถึงเวลาแล้ว, วันนี้ยังไม่มีบันทึก; ไม่แจ้งซ้ำในวันเดียวกัน', async () => {
    const on = await createPatient(); const off = await createPatient(); const done = await createPatient();
    await NotificationSetting.create({ userId: on.userId, recordReminder: { enabled: true, time: '09:00' } });
    await NotificationSetting.create({ userId: done.userId, recordReminder: { enabled: true, time: '09:00' } });
    await request(app).post(`/api/health/${done.patientId}/records`).set('Authorization', `Bearer ${done.token}`).send(smbgBody('glu_70_99', bangkokParts().date)).expect(201);

    expect(await runRecordReminderCheck(bkk('08:59'))).toBe(0); // ยังไม่ถึงเวลา
    expect(await runRecordReminderCheck(bkk('09:05'))).toBe(1); // เฉพาะ "on"
    expect(await runRecordReminderCheck(bkk('09:30'))).toBe(0); // dedupe ต่อวัน
    expect(await notifs(on.userId, 'RECORD_REMINDER')).toHaveLength(1);
    expect(await notifs(off.userId)).toHaveLength(0);
    expect(await notifs(done.userId)).toHaveLength(0);
    expect(await runRecordReminderCheck(bkk('10:30'))).toBe(0); // พ้นช่วง 60 นาที
  });

  test('ค่าผิดปกติ: ผู้ดูแลได้รับแจ้งเฉพาะ HIGH/CRITICAL, เฉพาะผู้มีสิทธิ์ดู, และไม่แจ้งคนที่กรอกเอง; พยาบาลยังได้รับตามเดิม', async () => {
    const p = await createPatient();
    const nurse = await createNurseFor(p);
    const viewer = await createCaregiverFor(p, { viewHealthData: true, assistHealthLog: false });
    const helper = await createCaregiverFor(p, { viewHealthData: true, assistHealthLog: true });
    const noView = await createCaregiverFor(p, { viewHealthData: false, assistHealthLog: false });
    const post = (who, key) => request(app).post(`/api/health/${p.patientId}/records`).set('Authorization', `Bearer ${who.token}`).send(smbgBody(key));
    const settle = () => new Promise((r) => setTimeout(r, 400)); // การแจ้งเตือนส่งแบบ fire-and-forget

    await post(p, 'glu_126_249'); await settle(); // WARNING
    expect(await notifs(viewer.userId)).toHaveLength(0);
    expect(await notifs(nurse.userId, 'HEALTH_ABNORMAL')).toHaveLength(1);

    await post(helper, 'glu_gte250'); await settle(); // CRITICAL กรอกโดยผู้ดูแล helper
    expect(await notifs(viewer.userId, 'HEALTH_ABNORMAL')).toHaveLength(1);
    expect((await notifs(viewer.userId))[0].link).toBe('/caregiver/home');
    expect(await notifs(helper.userId)).toHaveLength(0); // คนกรอกเอง
    expect(await notifs(noView.userId)).toHaveLength(0);
    expect(await notifs(nurse.userId, 'HEALTH_ABNORMAL')).toHaveLength(2);
    expect(await HealthRecord.countDocuments({ patientId: p.patientId })).toBe(2);
  });
});
