import request from 'supertest';
import mongoose from 'mongoose';
import { jest } from '@jest/globals';
import app from '../../src/app.js';
import { env } from '../../src/config/env.js';
import { Appointment, VideoSession, Notification, AuditLog, User, SatisfactionRating } from '../../src/models/index.js';
import * as calls from '../../src/services/callSession.service.js';
import { checkDueAppointments, finalizeAutoEnded } from '../../src/services/callAutoEnd.service.js';
import { sweepCalls, recoverAfterRestart } from '../../src/services/callSweeper.js';
import { createPatient, createNurseFor, createCaregiverFor } from '../helpers/people.js';

const MIN = 60000;
const alive = () => true;
const ago = (m) => new Date(Date.now() - m * MIN);
beforeAll(async () => { await Promise.all(Object.values(mongoose.models).map((m) => m.init())); });

async function setup(lateMinutes) {
  const patient = await createPatient();
  const nurse = await createNurseFor(patient);
  const admin = await User.create({ email: `a${Date.now()}@x.com`, passwordHash: 'x', password: 'x', role: 'admin' });
  const a = await Appointment.create({ patientId: patient.patientId, nurseId: nurse.nurseId, date: new Date(), time: '10:00', dueDateTime: ago(lateMinutes) });
  const id = String(a._id);
  await VideoSession.create({ appointmentId: id, patientId: patient.patientId, nurseId: nurse.nurseId });
  const join = (role) => calls.join(id, { role, actor: role, socketId: role, deviceId: role, isSocketAlive: alive });
  const talk = async () => { await join('patient'); await join('nurse'); await calls.connected(id, { role: 'nurse', isSocketAlive: alive }); };
  const later = async (m) => { // เลื่อนเวลานัดย้อนหลังแทนการรอจริง
    await Appointment.updateOne({ _id: id }, { dueDateTime: ago(m) });
    await VideoSession.updateOne({ appointmentId: id }, { dueDateTime: ago(m) });
  };
  const run = async () => { await checkDueAppointments(); await sweepCalls(); };
  const state = async () => ({ s: await VideoSession.findOne({ appointmentId: id }), a: await Appointment.findById(id) });
  return { patient, nurse, admin, id, join, talk, later, run, state };
}
const notes = (userId, type) => Notification.countDocuments({ userId, type });

test('พยาบาลไม่เข้า: เตือนที่ 5 และ 10 นาที (ไม่ซ้ำ) แล้วปิดที่ 15 เป็น NURSE_ABSENT โดยไม่มีใครเปิดหน้าเว็บ', async () => {
  const t = await setup(6);
  await VideoSession.deleteMany({});
  await t.run(); await t.run();
  expect(await notes(t.nurse.userId, 'CALL_LATE')).toBe(1);
  await t.later(11); await t.run();
  expect(await notes(t.nurse.userId, 'CALL_LATE')).toBe(2);
  expect(await notes(t.patient.userId, 'CALL_LATE')).toBe(1);
  await t.later(15.1); await t.run(); await t.run();
  const { s, a } = await t.state();
  expect([s.status, s.endReason, a.status, a.autoClose.reason]).toEqual(['ENDED', 'NURSE_ABSENT', 'NOT_SERVED', 'NURSE_ABSENT']);
  for (const u of [t.patient.userId, t.nurse.userId, t.admin._id]) expect(await notes(u, 'CALL_AUTO_CLOSED')).toBe(1);
  expect(await AuditLog.countDocuments({ targetId: String(s._id), userName: 'SYSTEM' })).toBe(1);
});

test('ผู้ป่วยเข้าแล้วแต่พยาบาลไม่มา: ปิดที่ 15; เข้าหลังปิดไม่ได้', async () => {
  const t = await setup(14);
  await t.join('patient'); await t.run();
  expect((await t.state()).s.status).not.toBe('ENDED');
  await t.later(15.1);
  await expect(t.join('nurse')).rejects.toMatchObject({ code: 'ENDED' }); // เข้าชนกับการปิด → ปิดชนะ
  await t.run();
  expect((await t.state()).s.endReason).toBe('NURSE_ABSENT');
});

test('ผู้ป่วยไม่เข้า: แจ้งพยาบาลที่ 15, ที่ 19 ยังเปิด, ที่ 20 เป็น PATIENT_ABSENT + NO_SHOW และให้คะแนนไม่ได้', async () => {
  const t = await setup(14);
  await t.join('nurse'); await t.later(16); await t.run();
  expect(await notes(t.nurse.userId, 'CALL_LATE')).toBe(1);
  await t.later(19); await t.run();
  expect((await t.state()).s.status).not.toBe('ENDED');
  await t.later(20.1); await t.run();
  const { s, a } = await t.state();
  expect([s.endReason, a.status]).toEqual(['PATIENT_ABSENT', 'NO_SHOW']);
  const res = await request(app).post('/api/satisfaction-ratings').set('Authorization', `Bearer ${t.patient.token}`).send({ appointmentId: t.id, rating: 5 });
  expect(res.status).toBe(400);
  expect(await SatisfactionRating.countDocuments({})).toBe(0);
});

test('ผู้ป่วยมาสายแต่ทัน และทั้งคู่อยู่ในห้อง: ไม่มีเส้นตาย ไม่ปิด', async () => {
  const t = await setup(14);
  await t.join('nurse');
  await t.later(19);
  await t.join('patient');
  await t.later(90); await t.run();
  const { s } = await t.state();
  expect(s.status).toBe('ACTIVE');
  expect(calls.snapshot(s).autoEnd).toBeNull();
});

test('พยาบาลหลุดระหว่างคุย: กลับใน 5 นาทีคุยต่อและยกเลิกเวลา; ไม่กลับปิดเป็น NURSE_DISCONNECTED ไม่ใช่ COMPLETED', async () => {
  const t = await setup(1);
  await t.talk();
  await calls.disconnected(t.id, { role: 'nurse', socketId: 'nurse' });
  const snap = calls.snapshot((await t.state()).s);
  expect(snap.autoEnd.reason).toBe('NURSE_DISCONNECTED');
  expect(snap.autoEnd.remainingMs).toBeGreaterThan(4.9 * MIN);
  await VideoSession.updateOne({ appointmentId: t.id }, { 'presence.nurse.awaySince': ago(4.9) });
  await t.join('nurse');
  expect(calls.snapshot((await t.state()).s).autoEnd).toBeNull();

  await calls.disconnected(t.id, { role: 'nurse', socketId: 'nurse' });
  await VideoSession.updateOne({ appointmentId: t.id }, { 'presence.nurse.awaySince': ago(5.1) });
  await t.run();
  const { s, a } = await t.state();
  expect([s.endReason, a.status]).toEqual(['NURSE_DISCONNECTED', 'NOT_SERVED']);
  await expect(t.join('nurse')).rejects.toMatchObject({ code: 'ENDED' });
  const post = await request(app).post(`/api/video-sessions/${t.id}`).set('Authorization', `Bearer ${t.patient.token}`);
  const token = await request(app).post(`/api/video-sessions/${t.id}/agora-token`).set('Authorization', `Bearer ${t.patient.token}`);
  expect([post.status, token.status]).toEqual([409, 409]);
});

test('พยาบาลกดออกเองแล้วไม่กลับ 5 นาที: ปิดเหมือนหลุด; สื่อยังต่ออยู่จะยกเลิกการรายงานหลุด', async () => {
  const t = await setup(1);
  await t.talk();
  await calls.mediaLost(t.id, { role: 'patient' });
  await calls.mediaAlive(t.id, { role: 'nurse', socketId: 'nurse' });
  expect((await t.state()).s.presence.nurse.state).toBe('IN');
  await calls.intentLeave(t.id, { role: 'nurse', socketId: 'nurse' });
  await VideoSession.updateOne({ appointmentId: t.id }, { 'presence.nurse.awaySince': ago(5.1) });
  await t.run();
  expect((await t.state()).s.endReason).toBe('NURSE_DISCONNECTED');
});

test('พยาบาลจบเอง: NURSE_ENDED + COMPLETED; ตัวปิดอัตโนมัติไม่แตะ แม้สั่งพร้อมกัน', async () => {
  const t = await setup(1);
  await t.talk();
  await Promise.all([calls.endSession(t.id), calls.endSession(t.id), t.run()]);
  await t.later(60); await t.run();
  const { s, a } = await t.state();
  expect([s.endReason, a.status, a.autoClose?.reason]).toEqual(['NURSE_ENDED', 'COMPLETED', undefined]);
  expect(await notes(t.patient.userId, 'CALL_AUTO_CLOSED')).toBe(0);
});

test('จบเองชนเส้นตาย: ได้ผลเดียว และไม่กลายเป็น COMPLETED เมื่อเลยเส้นตายแล้ว', async () => {
  const t = await setup(1);
  await t.talk();
  await calls.disconnected(t.id, { role: 'nurse', socketId: 'nurse' });
  await VideoSession.updateOne({ appointmentId: t.id }, { 'presence.nurse.awaySince': ago(5.1) });
  await Promise.all([calls.endSession(t.id), t.run()]);
  await t.run();
  const { s, a } = await t.state();
  expect([s.endReason, a.status]).toEqual(['NURSE_DISCONNECTED', 'NOT_SERVED']);
});

test('Backend restart: เวลาที่นับไว้ไม่รีเซ็ต และปิดต่อได้', async () => {
  const t = await setup(1);
  await t.talk();
  await calls.disconnected(t.id, { role: 'nurse', socketId: 'nurse' });
  await VideoSession.updateOne({ appointmentId: t.id }, { 'presence.nurse.awaySince': ago(4) });
  await recoverAfterRestart();
  expect(calls.snapshot((await t.state()).s).autoEnd.remainingMs).toBeLessThanOrEqual(MIN);
  await VideoSession.updateOne({ appointmentId: t.id }, { 'presence.nurse.awaySince': ago(5.1) });
  await t.run();
  expect((await t.state()).s.status).toBe('ENDED');
});

test('ปิดแชนแนล Agora ด้วย kicking-rule ครั้งเดียว และลองใหม่เมื่อล้มเหลว', async () => {
  const t = await setup(15.1);
  Object.assign(env, { AGORA_APP_ID: 'app', AGORA_CUSTOMER_ID: 'id', AGORA_CUSTOMER_SECRET: 'secret' });
  const spy = jest.spyOn(global, 'fetch').mockResolvedValueOnce({ ok: false, status: 500 }).mockResolvedValue({ ok: true });
  await t.run(); await finalizeAutoEnded(); await finalizeAutoEnded();
  expect(spy).toHaveBeenCalledTimes(2);
  expect(JSON.parse(spy.mock.calls[1][1].body)).toMatchObject({ cname: t.id, privileges: ['join_channel'] });
  expect((await t.state()).s.agoraClosedAt).not.toBeNull();
  spy.mockRestore();
  Object.assign(env, { AGORA_CUSTOMER_ID: '', AGORA_CUSTOMER_SECRET: '' });
});

test('ผู้ดูแลเข้าแทนนับเป็นฝั่งผู้ป่วย; Admin ดูรายการที่ปิดได้ คนอื่นดูไม่ได้', async () => {
  const t = await setup(14);
  await createCaregiverFor(t.patient, { joinVideoCall: true });
  await t.join('nurse');
  await t.later(19);
  await calls.join(t.id, { role: 'patient', actor: 'caregiver', socketId: 'c', deviceId: 'c', isSocketAlive: alive });
  await t.later(30); await t.run();
  expect((await t.state()).s.status).not.toBe('ENDED');
  const denied = await request(app).get('/api/admin/auto-closed-calls').set('Authorization', `Bearer ${t.nurse.token}`);
  expect(denied.status).toBe(403);
});
