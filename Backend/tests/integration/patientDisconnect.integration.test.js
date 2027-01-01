import request from 'supertest';
import mongoose from 'mongoose';
import app from '../../src/app.js';
import { Appointment, VideoSession, Notification, AuditLog } from '../../src/models/index.js';
import * as calls from '../../src/services/callSession.service.js';
import { sweepCalls, recoverAfterRestart } from '../../src/services/callSweeper.js';
import { createPatient, createNurseFor } from '../helpers/people.js';

const MIN = 60000;
const alive = () => true;
const ago = (m) => new Date(Date.now() - m * MIN);
beforeAll(async () => { await Promise.all(Object.values(mongoose.models).map((m) => m.init())); });

async function setup({ talk = true } = {}) {
  const patient = await createPatient();
  const nurse = await createNurseFor(patient);
  const a = await Appointment.create({ patientId: patient.patientId, nurseId: nurse.nurseId, date: new Date(), time: '10:00', dueDateTime: ago(1) });
  const id = String(a._id);
  await VideoSession.create({ appointmentId: id, patientId: patient.patientId, nurseId: nurse.nurseId });
  const join = (role) => calls.join(id, { role, actor: role, socketId: role, deviceId: role, isSocketAlive: alive });
  await join('patient'); await join('nurse');
  if (talk) await calls.connected(id, { role: 'nurse', isSocketAlive: alive });
  const drop = (role) => calls.disconnected(id, { role, socketId: role });
  const gone = (role, m) => VideoSession.updateOne({ appointmentId: id }, { [`presence.${role}.awaySince`]: ago(m) });
  const state = async () => ({ s: await VideoSession.findOne({ appointmentId: id }), a: await Appointment.findById(id) });
  const as = (who, req) => req.set('Authorization', `Bearer ${who.token}`);
  const review = (who, body) => as(who, request(app).post(`/api/video-sessions/${id}/review`).send(body));
  const rate = () => as(patient, request(app).post('/api/satisfaction-ratings').send({ appointmentId: id, rating: 5 }));
  return { patient, nurse, id, join, drop, gone, state, as, review, rate };
}
const count = (userId, type) => Notification.countDocuments({ userId, type });

test('ผู้ป่วยหลุดแล้วกลับใน 5 นาที: ยกเลิกเส้นตาย คุยต่อได้', async () => {
  const t = await setup();
  await t.drop('patient');
  expect(calls.snapshot((await t.state()).s).autoEnd.reason).toBe('PATIENT_DISCONNECTED');
  await t.gone('patient', 4.9);
  await t.join('patient');
  await sweepCalls();
  const { s } = await t.state();
  expect([s.status, calls.snapshot(s).autoEnd]).toEqual(['ACTIVE', null]);
});

test('ไม่กลับ: ปิดเป็น PATIENT_DISCONNECTED + รอยืนยัน, แจ้งพยาบาลครั้งเดียว, ไม่ COMPLETED, ยังให้คะแนนไม่ได้, กลับเข้าไม่ได้', async () => {
  const t = await setup();
  await t.drop('patient'); await t.gone('patient', 5.1);
  await sweepCalls(); await sweepCalls();
  const { s, a } = await t.state();
  expect([s.endReason, a.status]).toEqual(['PATIENT_DISCONNECTED', 'PENDING_REVIEW']);
  expect(await count(t.nurse.userId, 'CALL_AUTO_CLOSED')).toBe(1);
  expect(await AuditLog.countDocuments({ targetId: String(s._id), userName: 'SYSTEM' })).toBe(1);
  expect((await t.rate()).status).toBe(400);
  await expect(t.join('patient')).rejects.toMatchObject({ code: 'ENDED' });
  const list = await t.as(t.nurse, request(app).get('/api/video-sessions/pending-review'));
  expect(list.body.data.map((i) => String(i.appointmentId))).toEqual([t.id]);
});

test('พยาบาลยืนยันว่าให้คำปรึกษาแล้ว: COMPLETED ได้ครั้งเดียว แล้วผู้ป่วยจึงให้คะแนนได้', async () => {
  const t = await setup();
  await t.drop('patient'); await t.gone('patient', 5.1); await sweepCalls();
  expect((await t.review(t.patient, { outcome: 'COMPLETED', consultationNote: 'x' })).status).toBe(403);
  expect((await t.review(t.nurse, { outcome: 'COMPLETED' })).status).toBe(400);
  const both = await Promise.all([1, 2].map(() => t.review(t.nurse, { outcome: 'COMPLETED', consultationNote: 'ให้คำแนะนำเรื่องยาแล้ว', note: 'แบตหมด' })));
  expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
  const { s, a } = await t.state();
  expect([a.status, a.review.note, s.consultationNote]).toEqual(['COMPLETED', 'แบตหมด', 'ให้คำแนะนำเรื่องยาแล้ว']);
  expect(await count(t.patient.userId, 'CALL_REVIEWED')).toBe(1);
  expect((await t.rate()).status).toBe(201);
});

test('พยาบาลระบุว่าไม่สมบูรณ์: INCOMPLETE และให้คะแนนไม่ได้', async () => {
  const t = await setup();
  await t.drop('patient'); await t.gone('patient', 5.1); await sweepCalls();
  expect((await t.review(t.nurse, { outcome: 'INCOMPLETE' })).status).toBe(200);
  expect((await t.state()).a.status).toBe('INCOMPLETE');
  expect((await t.rate()).status).toBe(400);
});

test('หลุดทั้งคู่: ใครครบก่อนใช้เหตุผลนั้น', async () => {
  for (const [first, reason] of [['patient', 'PATIENT_DISCONNECTED'], ['nurse', 'NURSE_DISCONNECTED']]) {
    const t = await setup();
    await t.drop('patient'); await t.drop('nurse');
    await t.gone('patient', 5.1); await t.gone('nurse', 5.1);
    await t.gone(first, 6);
    await sweepCalls();
    expect((await t.state()).s.endReason).toBe(reason);
  }
});

test('รีสตาร์ตเซิร์ฟเวอร์ (หลุดพร้อมกันทั้งคู่): ไม่โทษฝั่งผู้ป่วย', async () => {
  const t = await setup();
  await recoverAfterRestart();
  expect(calls.snapshot((await t.state()).s).autoEnd.reason).toBe('NURSE_DISCONNECTED');
});

test('กลับเข้าชนกับการปิด: เลยเวลาแล้วปิดชนะ, ก่อนเวลาเข้าได้ และสถานะไม่ขัดกัน', async () => {
  const late = await setup();
  await late.drop('patient'); await late.gone('patient', 5.001);
  const [joined] = await Promise.allSettled([late.join('patient'), sweepCalls()]);
  await sweepCalls();
  expect(joined.status).toBe('rejected');
  expect((await late.state()).a.status).toBe('PENDING_REVIEW');

  const early = await setup();
  await early.drop('patient'); await early.gone('patient', 4.99);
  const [ok] = await Promise.allSettled([early.join('patient'), sweepCalls()]);
  const { s, a } = await early.state();
  expect([ok.status, s.status, a.status]).toEqual(['fulfilled', 'ACTIVE', 'SCHEDULED']);
});

test('กดออกเอง หรือหลุดก่อนเริ่มคุย: ไม่เข้ากฎนี้', async () => {
  const left = await setup();
  await calls.intentLeave(left.id, { role: 'patient', socketId: 'patient' });
  await left.gone('patient', 30);
  const before = await setup({ talk: false });
  await before.drop('patient'); await before.gone('patient', 30);
  await sweepCalls();
  expect((await left.state()).s.status).not.toBe('ENDED');
  expect((await before.state()).s.status).not.toBe('ENDED');
});
