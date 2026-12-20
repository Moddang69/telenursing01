import request from 'supertest';
import mongoose from 'mongoose';
import app from '../../src/app.js';
import { HealthRecord, AuditLog, Patient } from '../../src/models/index.js';
import { ensureCollections } from '../helpers/ensureCollections.js';
import { createPatient, createNurseFor, createCaregiverFor, smbgBody } from '../helpers/people.js';

const post = (p, body) => request(app).post(`/api/health/${p.patientId}/records`).set('Authorization', `Bearer ${p.token}`).send(body);
const patch = (p, id, body, who = p) => request(app).patch(`/api/health/${p.patientId}/records/${id}`).set('Authorization', `Bearer ${who.token}`).send(body);
const del = (p, id, who = p) => request(app).delete(`/api/health/${p.patientId}/records/${id}`).set('Authorization', `Bearer ${who.token}`);
const list = (p, who = p) => request(app).get(`/api/health/${p.patientId}/records?type=SMBG`).set('Authorization', `Bearer ${who.token}`);

describe('บันทึกสุขภาพ — แก้ไข/ลบ และการผูก record กับ patient', () => {
  beforeAll(async () => { await ensureCollections(); });

  test('แก้ไขได้ภายในเวลา: ประเมิน severity ใหม่ที่ Backend และบันทึกผู้แก้ไข', async () => {
    const p = await createPatient();
    const created = (await post(p, smbgBody('glu_70_99'))).body.data;
    expect(created.evaluatedSeverity).toBe('NORMAL');

    const res = await patch(p, created._id, { ...smbgBody('glu_gte250'), smbg: { rangeKey: 'glu_gte250', measurementType: 'fasting', value: 1 } });
    expect(res.status).toBe(200);
    expect(res.body.data.evaluatedSeverity).toBe('CRITICAL');
    expect(res.body.data.smbg.value).toBe(325); // ค่ากลางช่วง ไม่ใช่ value ที่ client ส่ง
    expect(res.body.data.editedAt).toBeTruthy();
    expect(await AuditLog.countDocuments({ action: /Edited SMBG record/ })).toBe(1);
  });

  test('เปลี่ยนประเภทบันทึกไม่ได้ (400)', async () => {
    const p = await createPatient();
    const created = (await post(p, smbgBody())).body.data;
    const res = await patch(p, created._id, { type: 'LDL', date: '2026-12-01', unit: 'mg/dL', ldl: { rangeKey: 'ldl_130_159' } });
    expect(res.status).toBe(400);
  });

  test('ลบแบบ soft: หายจากรายการ/การดึงรายตัว แต่ยังอยู่ในฐานข้อมูล และมี audit', async () => {
    const p = await createPatient();
    const a = (await post(p, smbgBody('glu_70_99'))).body.data;
    const b = (await post(p, smbgBody('glu_100_125'))).body.data;
    expect((await del(p, a._id)).status).toBe(200);

    const ids = (await list(p)).body.data.map((r) => r._id);
    expect(ids).toEqual([b._id]);
    const one = await request(app).get(`/api/health/${p.patientId}/records/${a._id}`).set('Authorization', `Bearer ${p.token}`);
    expect(one.status).toBe(404);
    const raw = await HealthRecord.findOne({ _id: a._id }, null, { includeDeleted: true });
    expect(raw.deletedAt).toBeTruthy();
    expect(await AuditLog.countDocuments({ action: /Deleted SMBG record/ })).toBe(1);
  });

  test('record ที่ถูกลบต้องถูกกรองออกจากทุกทาง รวม aggregate (ที่แดชบอร์ดพยาบาลใช้หา "ค่าล่าสุด")', async () => {
    const p = await createPatient();
    const keep = (await post(p, smbgBody('glu_70_99'))).body.data;
    const bad = (await post(p, smbgBody('glu_gte250'))).body.data; // CRITICAL กรอกผิด
    await del(p, bad._id);

    const viaAggregate = await HealthRecord.aggregate([{ $match: { patientId: new mongoose.Types.ObjectId(p.patientId) } }, { $sort: { createdAt: -1 } }]);
    expect(viaAggregate.map((r) => String(r._id))).toEqual([String(keep._id)]);
    expect(await HealthRecord.countDocuments({ patientId: p.patientId })).toBe(1);
    expect(await HealthRecord.countDocuments({ patientId: p.patientId }, { includeDeleted: true })).toBe(2);
    // หมายเหตุ: เส้นทาง /api/nurses/:id/patients ใช้ $group+$first ซึ่ง FerretDB (ตัวทดสอบใน sandbox) ยังไม่รองรับ — ต้องรันบน MongoDB จริง
  });

  test('เกินเวลาที่กำหนดแล้วแก้ไข/ลบไม่ได้ (403) — ต้องแจ้งพยาบาล', async () => {
    const p = await createPatient();
    const rec = (await post(p, smbgBody())).body.data;
    await HealthRecord.collection.updateOne({ _id: new mongoose.Types.ObjectId(rec._id) }, { $set: { createdAt: new Date(Date.now() - 25 * 3600 * 1000) } });
    const e = await patch(p, rec._id, smbgBody('glu_100_125'));
    expect(e.status).toBe(403);
    expect(e.body.message).toContain('ชั่วโมง');
    expect((await del(p, rec._id)).status).toBe(403);
  });

  test('ผู้ป่วย A แก้ไข/ลบ/อ่านบันทึกของผู้ป่วย B ไม่ได้ แม้รู้ recordId (กัน IDOR)', async () => {
    const a = await createPatient();
    const b = await createPatient();
    const bRec = (await post(b, smbgBody('glu_100_125'))).body.data;

    // A ใช้ patientId ของตัวเอง + recordId ของ B
    const read = await request(app).get(`/api/health/${a.patientId}/records/${bRec._id}`).set('Authorization', `Bearer ${a.token}`);
    expect(read.status).toBe(404);
    expect((await patch(a, bRec._id, smbgBody('glu_gte250'))).status).toBe(404);
    expect((await del(a, bRec._id)).status).toBe(404);

    // A ใช้ patientId ของ B ตรง ๆ
    expect((await request(app).patch(`/api/health/${b.patientId}/records/${bRec._id}`).set('Authorization', `Bearer ${a.token}`).send(smbgBody())).status).toBe(403);
    expect((await HealthRecord.findById(bRec._id)).smbg.rangeKey).toBe('glu_100_125'); // ไม่ถูกแก้
  });

  test('พยาบาลแก้ไข/ลบไม่ได้ (403) ผู้ดูแลต้องมีสิทธิ์ assistHealthLog', async () => {
    const p = await createPatient();
    const nurse = await createNurseFor(p);
    const rec = (await post(p, smbgBody())).body.data;
    expect((await patch(p, rec._id, smbgBody('glu_100_125'), nurse)).status).toBe(403);
    expect((await del(p, rec._id, nurse)).status).toBe(403);

    const viewOnly = await createCaregiverFor(p, { assistHealthLog: false });
    expect((await del(p, rec._id, viewOnly)).status).toBe(403);
    const helper = await createCaregiverFor(p, { assistHealthLog: true });
    expect((await del(p, rec._id, helper)).status).toBe(200);
  });

  test('ผู้ป่วยที่ถอนความยินยอมแล้วแก้ไข/ลบไม่ได้ (403)', async () => {
    const p = await createPatient();
    const rec = (await post(p, smbgBody())).body.data;
    await Patient.findByIdAndUpdate(p.patientId, { $set: { consentStatus: 'CONSENT_WITHDRAWN' } });
    expect((await del(p, rec._id)).status).toBe(403);
  });
});
