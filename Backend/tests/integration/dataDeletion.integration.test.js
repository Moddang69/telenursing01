import request from 'supertest';
import app from '../../src/app.js';
import { User, HealthRecord, MealLog, ExerciseLog, Medication, MedicationLog, AuditLog } from '../../src/models/index.js';
import { generateToken } from '../../src/utils/generateToken.js';
import { ensureCollections } from '../helpers/ensureCollections.js';
import { createPatient, smbgBody } from '../helpers/people.js';

let seq = 0;
async function createAdmin() {
  seq += 1;
  const u = await User.create({ email: `admin-${Date.now()}-${seq}@example.com`, passwordHash: 'x', role: 'admin', emailVerified: true });
  return { token: generateToken({ userId: u._id.toString(), role: 'admin', roleRefId: null }) };
}

/** สร้างข้อมูลครบทุกหมวดให้ผู้ป่วย 1 คน */
async function seed(p) {
  const rec = (body) => request(app).post(`/api/health/${p.patientId}/records`).set('Authorization', `Bearer ${p.token}`).send(body).expect(201);
  await rec(smbgBody('glu_70_99'));
  await rec({ type: 'BLOOD_PRESSURE', date: '2026-12-01', time: '08:00', unit: 'mmHg', bloodPressure: { systolicRangeKey: 'sys_90_120', diastolicRangeKey: 'dia_60_80' } });
  await rec({ type: 'HBA1C', date: '2026-12-01', unit: '%', hba1c: { rangeKey: 'a1c_65_69' } });
  await rec({ type: 'LDL', date: '2026-12-01', unit: 'mg/dL', ldl: { rangeKey: 'ldl_130_159' } });
  await MealLog.create({ patientId: p.patientId, meal: 'เช้า', description: 'ข้าวต้ม', date: new Date(), recordedBy: 'patient', recordedByUserId: p.userId });
  await ExerciseLog.create({ patientId: p.patientId, activity: 'เดิน', duration: 30, date: new Date(), recordedBy: 'patient', recordedByUserId: p.userId });
  const med = await Medication.create({ patientId: p.patientId, name: 'Metformin', times: ['08:00'], createdByRole: 'patient', createdByUserId: p.userId });
  await MedicationLog.create({ patientId: p.patientId, medicationId: med._id, date: '2026-12-14', time: '08:00', status: 'taken', recordedByRole: 'patient', recordedByUserId: p.userId });
}
const counts = (p) => Promise.all([
  HealthRecord.countDocuments({ patientId: p.patientId }, { includeDeleted: true }), MealLog.countDocuments({ patientId: p.patientId }),
  ExerciseLog.countDocuments({ patientId: p.patientId }), Medication.countDocuments({ patientId: p.patientId }), MedicationLog.countDocuments({ patientId: p.patientId }),
]).then(([health, meals, exercises, meds, medLogs]) => ({ health, meals, exercises, meds, medLogs }));

const askDeletion = (p, requestedFields) => request(app).post('/api/data-requests').set('Authorization', `Bearer ${p.token}`).send({ type: 'DATA_DELETION', requestedFields, reason: 'ทดสอบ' }).expect(201).then((r) => r.body.data._id);
const process = (admin, id, decision) => request(app).patch(`/api/data-requests/${id}/process`).set('Authorization', `Bearer ${admin.token}`).send({ decision });

describe('คำขอลบข้อมูลผู้ป่วย — ลบจริงตามหมวดที่ขอ (รวมข้อมูลยา)', () => {
  beforeAll(async () => { await ensureCollections(); });

  test('ขอลบเฉพาะ "ข้อมูลยา": ลบยาและประวัติกินยา ส่วนข้อมูลสุขภาพอื่นยังอยู่ และคำขอเสร็จสิ้น', async () => {
    const p = await createPatient(); const admin = await createAdmin(); await seed(p);
    const id = await askDeletion(p, ['medication']);
    const res = await process(admin, id, 'CONFIRMED');
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('COMPLETED');
    expect(res.body.deletion.executed.medication).toEqual({ medications: 1, medicationLogs: 1 });
    expect(await counts(p)).toEqual({ health: 4, meals: 1, exercises: 1, meds: 0, medLogs: 0 });
    expect(await AuditLog.countDocuments({ action: /deleted:.*medication/ })).toBe(1);
  });

  test('ไม่ลบอะไรถ้า Admin ปฏิเสธ หรือยังไม่อนุมัติ', async () => {
    const p = await createPatient(); const admin = await createAdmin(); await seed(p);
    const id = await askDeletion(p, ['medication', 'smbg_bp']);
    expect(await counts(p)).toEqual({ health: 4, meals: 1, exercises: 1, meds: 1, medLogs: 1 }); // ยื่นคำขอแล้วยังไม่ลบ
    expect((await process(admin, id, 'REJECTED')).body.data.status).toBe('REJECTED');
    expect(await counts(p)).toEqual({ health: 4, meals: 1, exercises: 1, meds: 1, medLogs: 1 });
  });

  test('แต่ละหมวดลบเฉพาะของตัวเอง และไม่แตะข้อมูลของผู้ป่วยคนอื่น', async () => {
    const p = await createPatient(); const other = await createPatient(); const admin = await createAdmin();
    await seed(p); await seed(other);
    await process(admin, await askDeletion(p, ['smbg_bp', 'meal_exercise']), 'CONFIRMED');
    expect(await counts(p)).toEqual({ health: 2, meals: 0, exercises: 0, meds: 1, medLogs: 1 }); // เหลือ HbA1c + LDL
    expect(await counts(other)).toEqual({ health: 4, meals: 1, exercises: 1, meds: 1, medLogs: 1 });
    await process(admin, await askDeletion(p, ['lab_results']), 'CONFIRMED');
    expect((await counts(p)).health).toBe(0);
  });

  test('รวมรายการที่ถูก soft-delete ไว้ด้วย (ไม่หลงเหลือค่าสุขภาพในฐานข้อมูล)', async () => {
    const p = await createPatient(); const admin = await createAdmin();
    const rec = (await request(app).post(`/api/health/${p.patientId}/records`).set('Authorization', `Bearer ${p.token}`).send(smbgBody('glu_100_125'))).body.data;
    await request(app).delete(`/api/health/${p.patientId}/records/${rec._id}`).set('Authorization', `Bearer ${p.token}`).expect(200);
    expect(await HealthRecord.countDocuments({ patientId: p.patientId }, { includeDeleted: true })).toBe(1);
    await process(admin, await askDeletion(p, ['smbg_bp']), 'CONFIRMED');
    expect(await HealthRecord.countDocuments({ patientId: p.patientId }, { includeDeleted: true })).toBe(0);
  });

  test('"ลบทั้งหมด": ลบทุกหมวดที่ทำอัตโนมัติได้ แต่คงสถานะ CONFIRMED และแจ้งหมวดที่ต้องดำเนินการเอง (ไม่แกล้งทำว่าเสร็จ)', async () => {
    const p = await createPatient(); const admin = await createAdmin(); await seed(p);
    const res = await process(admin, await askDeletion(p, ['all']), 'CONFIRMED');
    expect(res.body.data.status).toBe('CONFIRMED');
    expect(res.body.deletion.manual).toEqual(expect.arrayContaining(['personal_info', 'chat_history', 'appointment_history', 'account_closure']));
    expect(Object.keys(res.body.deletion.executed).sort()).toEqual(['lab_results', 'meal_exercise', 'medication', 'smbg_bp']);
    expect(await counts(p)).toEqual({ health: 0, meals: 0, exercises: 0, meds: 0, medLogs: 0 });
  });

  test('หมวดที่ยังไม่ลบอัตโนมัติ (เช่น ข้อมูลส่วนตัว) ไม่ถูกทำเครื่องหมายว่าเสร็จสิ้น', async () => {
    const p = await createPatient(); const admin = await createAdmin(); await seed(p);
    const res = await process(admin, await askDeletion(p, ['personal_info', 'medication']), 'CONFIRMED');
    expect(res.body.data.status).toBe('CONFIRMED');
    expect(res.body.deletion.manual).toEqual(['personal_info']);
    expect((await counts(p)).meds).toBe(0);
  });

  test('ผู้ป่วยและพยาบาลสั่งประมวลผลคำขอเองไม่ได้ (403)', async () => {
    const p = await createPatient(); const id = await askDeletion(p, ['medication']);
    expect((await request(app).patch(`/api/data-requests/${id}/process`).set('Authorization', `Bearer ${p.token}`).send({ decision: 'CONFIRMED' })).status).toBe(403);
  });
});
