import request from 'supertest';
import app from '../../src/app.js';
import { Appointment, Notification } from '../../src/models/index.js';
import { ensureCollections } from '../helpers/ensureCollections.js';
import { createPatient, createNurseFor, createCaregiverFor } from '../helpers/people.js';

const futureApt = async (patient, nurse, over = {}) => {
  const when = new Date(Date.now() + 3 * 24 * 3600 * 1000);
  return Appointment.create({ patientId: patient.patientId, nurseId: nurse.nurseId, date: when, time: '10:30', dueDateTime: when, reason: 'ติดตามน้ำตาล', status: 'SCHEDULED', ...over });
};
const url = (p, apt) => `/api/appointments/${p.patientId}/${apt._id}/reschedule-request`;
const as = (who) => ({
  post: (u, b) => request(app).post(u).set('Authorization', `Bearer ${who.token}`).send(b),
  del: (u) => request(app).delete(u).set('Authorization', `Bearer ${who.token}`),
});
const settle = () => new Promise((r) => setTimeout(r, 300));

describe('ผู้ป่วยขอเลื่อนนัด', () => {
  beforeAll(async () => { await ensureCollections(); });

  test('ผู้ป่วยขอเลื่อน → บันทึกคำขอ PENDING และแจ้งพยาบาลเจ้าของนัด', async () => {
    const p = await createPatient(); const nurse = await createNurseFor(p); const apt = await futureApt(p, nurse);
    const res = await as(p).post(url(p, apt), { reason: 'ติดธุระ', preferredNote: 'วันศุกร์บ่าย' });
    expect(res.status).toBe(201);
    expect(res.body.data.rescheduleRequest).toMatchObject({ status: 'PENDING', reason: 'ติดธุระ', preferredNote: 'วันศุกร์บ่าย' });
    await settle();
    const n = await Notification.find({ userId: nurse.userId, type: 'APPOINTMENT_RESCHEDULE_REQUEST' });
    expect(n).toHaveLength(1);
    expect(n[0].link).toBe('/nurse/appointments');
    expect(n[0].body).toContain('ติดธุระ');
    // นัดยังเป็นเวลาเดิม — ระบบไม่เลื่อนให้เอง
    expect(String((await Appointment.findById(apt._id)).dueDateTime)).toBe(String(apt.dueDateTime));
  });

  test('ตรวจข้อมูล/สถานะ: ต้องมีเหตุผล, ขอซ้ำไม่ได้, นัดที่เริ่มแล้ว/ผ่านเวลาแล้วขอไม่ได้', async () => {
    const p = await createPatient(); const nurse = await createNurseFor(p);
    const apt = await futureApt(p, nurse);
    expect((await as(p).post(url(p, apt), { reason: '' })).status).toBe(422);
    expect((await as(p).post(url(p, apt), { reason: 'x'.repeat(301) })).status).toBe(422);
    expect((await as(p).post(url(p, apt), { reason: 'ติดธุระ' })).status).toBe(201);
    expect((await as(p).post(url(p, apt), { reason: 'อีกครั้ง' })).status).toBe(409);

    const waiting = await futureApt(p, nurse, { status: 'WAITING' });
    expect((await as(p).post(url(p, waiting), { reason: 'ติดธุระ' })).status).toBe(409);
    const past = await futureApt(p, nurse, { dueDateTime: new Date(Date.now() - 60000) });
    expect((await as(p).post(url(p, past), { reason: 'ติดธุระ' })).status).toBe(409);
  });

  test('ผู้ป่วยคนอื่น/พยาบาล/ผู้ดูแลขอเลื่อนแทนไม่ได้ และเดา appointmentId ของคนอื่นไม่ได้', async () => {
    const a = await createPatient(); const b = await createPatient(); const nurse = await createNurseFor(a);
    const apt = await futureApt(a, nurse);
    expect((await as(b).post(`/api/appointments/${a.patientId}/${apt._id}/reschedule-request`, { reason: 'x' })).status).toBe(403);
    expect((await as(b).post(`/api/appointments/${b.patientId}/${apt._id}/reschedule-request`, { reason: 'x' })).status).toBe(404);
    expect((await as(nurse).post(url(a, apt), { reason: 'x' })).status).toBe(403);
    const cg = await createCaregiverFor(a); expect((await as(cg).post(url(a, apt), { reason: 'x' })).status).toBe(403);
    expect((await Appointment.findById(apt._id)).rescheduleRequest).toBeNull();
  });

  test('ผู้ป่วยถอนคำขอที่รออยู่ได้ และขอใหม่ได้อีกครั้ง', async () => {
    const p = await createPatient(); const nurse = await createNurseFor(p); const apt = await futureApt(p, nurse);
    expect((await as(p).del(url(p, apt))).status).toBe(404); // ยังไม่มีคำขอ
    await as(p).post(url(p, apt), { reason: 'ติดธุระ' });
    expect((await as(p).del(url(p, apt))).status).toBe(200);
    expect((await Appointment.findById(apt._id)).rescheduleRequest).toBeNull();
    expect((await as(p).post(url(p, apt), { reason: 'ขอใหม่' })).status).toBe(201);
  });

  test('พยาบาลในทีมรับทราบได้ → HANDLED และแจ้งผู้ป่วย; พยาบาลนอกทีม/ผู้ป่วยทำไม่ได้; รับทราบซ้ำไม่ได้', async () => {
    const p = await createPatient(); const nurse = await createNurseFor(p); const outsider = await createNurseFor(null); const apt = await futureApt(p, nurse);
    await as(p).post(url(p, apt), { reason: 'ติดธุระ' });
    const handle = (who, body = {}) => as(who).post(`${url(p, apt)}/handle`, body);

    expect((await handle(outsider)).status).toBe(403);
    expect((await handle(p)).status).toBe(403);
    const ok = await handle(nurse, { note: 'ย้ายเป็นวันศุกร์ 14:00' });
    expect(ok.status).toBe(200);
    expect(ok.body.data.rescheduleRequest).toMatchObject({ status: 'HANDLED', handledNote: 'ย้ายเป็นวันศุกร์ 14:00' });
    await settle();
    const n = await Notification.find({ userId: p.userId, type: 'APPOINTMENT_RESCHEDULE_HANDLED' });
    expect(n).toHaveLength(1);
    expect(n[0].body).toContain('ย้ายเป็นวันศุกร์ 14:00');
    expect((await handle(nurse)).status).toBe(404);
    // หลังปิดคำขอแล้ว ผู้ป่วยขอใหม่ได้
    expect((await as(p).post(url(p, apt), { reason: 'ขอใหม่อีกที' })).status).toBe(201);
  });

  test('ผู้ป่วยที่ถอนความยินยอมแล้วขอเลื่อนไม่ได้ (403)', async () => {
    const p = await createPatient({ consent: 'CONSENT_WITHDRAWN' }); const nurse = await createNurseFor(p); const apt = await futureApt(p, nurse);
    expect((await as(p).post(url(p, apt), { reason: 'x' })).status).toBe(403);
  });
});
