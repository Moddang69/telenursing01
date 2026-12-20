import request from 'supertest';
import app from '../../src/app.js';
import { Medication, MedicationLog } from '../../src/models/index.js';
import { ensureCollections } from '../helpers/ensureCollections.js';
import { createPatient, createNurseFor, createCaregiverFor } from '../helpers/people.js';
import { bangkokParts, shiftDate } from '../../src/services/medicationRules.js';

const api = (who) => ({
  get: (url) => request(app).get(`/api/medications${url}`).set('Authorization', `Bearer ${who.token}`),
  post: (url, body) => request(app).post(`/api/medications${url}`).set('Authorization', `Bearer ${who.token}`).send(body),
  patch: (url, body) => request(app).patch(`/api/medications${url}`).set('Authorization', `Bearer ${who.token}`).send(body),
  del: (url) => request(app).delete(`/api/medications${url}`).set('Authorization', `Bearer ${who.token}`),
});
const today = () => bangkokParts().date;
const metformin = { name: 'Metformin', dosage: '500 mg', instructions: 'หลังอาหาร', times: ['20:00', '08:00'] };

describe('รายการยา + ยืนยันกินยา', () => {
  beforeAll(async () => { await ensureCollections(); });

  test('เพิ่มยา: เวลาถูกเรียง/ตัดซ้ำ, ตรวจรูปแบบเวลา, จำกัดจำนวน', async () => {
    const p = await createPatient();
    const res = await api(p).post(`/${p.patientId}`, metformin);
    expect(res.status).toBe(201);
    expect(res.body.data.times).toEqual(['08:00', '20:00']);
    expect(res.body.data.createdByRole).toBe('patient');

    expect((await api(p).post(`/${p.patientId}`, { ...metformin, times: ['25:00'] })).status).toBe(422);
    expect((await api(p).post(`/${p.patientId}`, { ...metformin, times: ['08:00', '08:00'] })).status).toBe(422);
    expect((await api(p).post(`/${p.patientId}`, { ...metformin, times: [] })).status).toBe(422);
    expect((await api(p).post(`/${p.patientId}`, { ...metformin, name: '' })).status).toBe(422);

    for (let i = 0; i < 29; i += 1) await Medication.create({ patientId: p.patientId, name: `m${i}`, times: ['08:00'], createdByRole: 'patient', createdByUserId: p.userId });
    expect((await api(p).post(`/${p.patientId}`, metformin)).status).toBe(400); // เกิน 30 รายการที่ใช้อยู่
  });

  test('ผู้ป่วยคนอื่นเห็น/เพิ่ม/แก้/ลบยาของผู้ป่วยนี้ไม่ได้ และไม่แก้ผ่าน patientId ตัวเอง + medicationId คนอื่น', async () => {
    const a = await createPatient(); const b = await createPatient();
    const med = (await api(a).post(`/${a.patientId}`, metformin)).body.data;

    expect((await api(b).get(`/${a.patientId}`)).status).toBe(403);
    expect((await api(b).post(`/${a.patientId}`, metformin)).status).toBe(403);
    expect((await api(b).patch(`/${a.patientId}/${med._id}`, { active: false })).status).toBe(403);
    // ใช้ patientId ของตัวเองแต่เดา medicationId ของ a
    expect((await api(b).patch(`/${b.patientId}/${med._id}`, { name: 'hacked' })).status).toBe(404);
    expect((await api(b).del(`/${b.patientId}/${med._id}`)).status).toBe(404);
    expect((await Medication.findById(med._id)).name).toBe('Metformin');
  });

  test('พยาบาลใน Care Team: ดู/เพิ่มยาได้ แต่ยืนยันกินยาแทนผู้ป่วยไม่ได้; พยาบาลนอกทีมเข้าไม่ได้', async () => {
    const p = await createPatient();
    const nurse = await createNurseFor(p); const outsider = await createNurseFor(null);
    const med = (await api(nurse).post(`/${p.patientId}`, metformin)).body.data;
    expect(med.createdByRole).toBe('nurse');
    expect((await api(nurse).get(`/${p.patientId}`)).body.data).toHaveLength(1);
    expect((await api(nurse).post('/logs'.replace('/logs', `/${p.patientId}/logs`), { medicationId: med._id, date: today(), time: '08:00', status: 'taken' })).status).toBe(403);
    expect((await api(outsider).get(`/${p.patientId}`)).status).toBe(403);
  });

  test('ผู้ดูแล: ดูได้เมื่อมี viewHealthData; ยืนยันกินยาได้เมื่อมี assistHealthLog เท่านั้น', async () => {
    const p = await createPatient();
    const med = (await api(p).post(`/${p.patientId}`, metformin)).body.data;
    const viewer = await createCaregiverFor(p, { assistHealthLog: false });
    const helper = await createCaregiverFor(p, { assistHealthLog: true });
    const noView = await createCaregiverFor(p, { viewHealthData: false, assistHealthLog: false });
    const log = { medicationId: med._id, date: today(), time: '08:00', status: 'taken' };

    expect((await api(viewer).get(`/${p.patientId}`)).status).toBe(200);
    expect((await api(viewer).post(`/${p.patientId}/logs`, log)).status).toBe(403);
    const ok = await api(helper).post(`/${p.patientId}/logs`, log);
    expect(ok.status).toBe(200);
    expect(ok.body.data.recordedByRole).toBe('caregiver');
    expect((await api(noView).get(`/${p.patientId}`)).status).toBe(403);
  });

  test('ยืนยันกินยา: เขียนทับได้, ตรวจเวลา/วัน, ตารางวัน + สรุป adherence, ยกเลิกการยืนยัน', async () => {
    const p = await createPatient();
    const med = (await api(p).post(`/${p.patientId}`, { ...metformin, times: ['00:00', '23:59'] })).body.data;
    const log = (time, status = 'taken', date = today()) => api(p).post(`/${p.patientId}/logs`, { medicationId: med._id, date, time, status });

    expect((await log('12:00')).status).toBe(400); // ไม่ตรงเวลาที่ตั้งไว้
    expect((await log('00:00', 'taken', shiftDate(today(), 1))).status).toBe(400); // ล่วงหน้า
    expect((await log('00:00', 'taken', shiftDate(today(), -3))).status).toBe(400); // ย้อนหลังเกิน 2 วัน
    expect((await log('00:00', 'maybe')).status).toBe(422);

    const first = await log('00:00', 'skipped');
    expect(first.body.data.status).toBe('skipped');
    const again = await log('00:00', 'taken'); // กดผิด แก้เป็นกินแล้ว
    expect(again.body.data.status).toBe('taken');
    expect(await MedicationLog.countDocuments({ medicationId: med._id })).toBe(1); // ไม่เกิดแถวซ้ำ

    const sched = (await api(p).get(`/${p.patientId}/schedule`)).body.data;
    expect(sched.date).toBe(today());
    expect(sched.doses.find((d) => d.time === '00:00').status).toBe('taken');
    expect(sched.doses.find((d) => d.time === '23:59').status).toBe('pending');
    expect((await api(p).get(`/${p.patientId}/schedule?date=${shiftDate(today(), 1)}`)).status).toBe(400);

    const adh = (await api(p).get(`/${p.patientId}/adherence?days=1`)).body.data;
    expect(adh.taken).toBe(1);
    expect(adh.expected).toBeGreaterThanOrEqual(1);

    const logId = again.body.data._id;
    expect((await api(p).del(`/${p.patientId}/logs/${logId}`)).status).toBe(200);
    expect(await MedicationLog.countDocuments({ medicationId: med._id })).toBe(0);
  });

  test('หยุดใช้ยา (active=false) ไม่ขึ้นตาราง; ลบยาแล้วประวัติการกินของยานั้นหายด้วย', async () => {
    const p = await createPatient();
    const med = (await api(p).post(`/${p.patientId}`, metformin)).body.data;
    await api(p).post(`/${p.patientId}/logs`, { medicationId: med._id, date: today(), time: '08:00', status: 'taken' });

    await api(p).patch(`/${p.patientId}/${med._id}`, { active: false });
    expect((await api(p).get(`/${p.patientId}/schedule`)).body.data.doses).toHaveLength(0);
    expect((await api(p).get(`/${p.patientId}?active=false`)).body.data).toHaveLength(1);

    expect((await api(p).del(`/${p.patientId}/${med._id}`)).status).toBe(200);
    expect(await MedicationLog.countDocuments({ patientId: p.patientId })).toBe(0);
  });

  test('ผู้ป่วยที่ถอนความยินยอมแล้วเพิ่มยา/ยืนยันกินยาไม่ได้ (403)', async () => {
    const p = await createPatient({ consent: 'CONSENT_WITHDRAWN' });
    expect((await api(p).post(`/${p.patientId}`, metformin)).status).toBe(403);
  });
});
