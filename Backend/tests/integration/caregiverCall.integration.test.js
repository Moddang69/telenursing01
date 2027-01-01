import request from 'supertest';
import http from 'http';
import mongoose from 'mongoose';
import { Server } from 'socket.io';
import { io as connect } from 'socket.io-client';
import app from '../../src/app.js';
import { Appointment, VideoSession, CaregiverLink } from '../../src/models/index.js';
import { initVideoCallSocket } from '../../src/sockets/videoCallSocket.js';
import { createPatient, createNurseFor, createCaregiverFor } from '../helpers/people.js';

let server; let io; let url; let sockets = [];
beforeAll(async () => { await Promise.all(Object.values(mongoose.models).map((m) => m.init())); });
beforeAll((done) => {
  server = http.createServer();
  io = new Server(server);
  initVideoCallSocket(io);
  server.listen(0, () => { url = `http://localhost:${server.address().port}`; done(); });
});
afterAll((done) => { io.close(() => done()); });
afterEach(async () => { sockets.forEach((s) => s.disconnect()); sockets = []; await new Promise((r) => setTimeout(r, 150)); });

const open = (who) => new Promise((resolve) => {
  const s = connect(url, { auth: { token: who.token }, transports: ['websocket'] });
  sockets.push(s);
  s.on('connect', () => resolve(s));
});

async function setup(permissions) {
  const patient = await createPatient();
  const nurse = await createNurseFor(patient);
  const caregiver = await createCaregiverFor(patient, permissions);
  const a = await Appointment.create({ patientId: patient.patientId, nurseId: nurse.nurseId, date: new Date(), time: '10:00', dueDateTime: new Date() });
  const id = String(a._id);
  const as = (who, req) => req.set('Authorization', `Bearer ${who.token}`);
  const send = (s, event) => new Promise((r) => s.emit(event, { appointmentId: id, deviceId: s.id }, r));
  return { patient, nurse, caregiver, id, as, send };
}

test('ไม่มีสิทธิ์ joinVideoCall: เข้าห้อง ขอ token และส่งแบบสอบถามไม่ได้', async () => {
  const { patient, caregiver, id, as, send } = await setup({});
  expect((await as(caregiver, request(app).post(`/api/video-sessions/${id}`))).status).toBe(403);
  expect((await as(caregiver, request(app).post(`/api/appointments/${patient.patientId}/${id}/pre-consult`).send({}))).status).toBe(403);
  expect((await send(await open(caregiver), 'call:join')).code).toBe('FORBIDDEN');
});

test('มีสิทธิ์: ใช้ที่นั่งผู้ป่วย บันทึกว่าเป็นผู้ดูแล ต่อเวลา/จบเองไม่ได้ ให้คะแนนแทนได้ และถอนสิทธิ์มีผลทันที', async () => {
  const { patient, nurse, caregiver, id, as, send } = await setup({ joinVideoCall: true });
  expect((await as(caregiver, request(app).post(`/api/video-sessions/${id}`))).status).toBeLessThan(300);
  expect((await as(caregiver, request(app).post(`/api/appointments/${patient.patientId}/${id}/pre-consult`).send({}))).status).toBe(200);
  const c = await open(caregiver);
  const n = await open(nurse);
  const joined = await send(c, 'call:join');
  expect(joined.snapshot.patient).toMatchObject({ state: 'IN', actor: 'caregiver' });
  await send(n, 'call:join');
  expect((await send(c, 'call:extend')).code).toBe('FORBIDDEN');
  expect((await send(c, 'call:end-session')).code).toBe('FORBIDDEN');
  expect((await send(await open(patient), 'call:join')).code).toBe('IN_USE');

  await CaregiverLink.updateMany({ patientId: patient.patientId }, { 'permissions.joinVideoCall': false });
  expect((await send(c, 'call:sync')).code).toBe('FORBIDDEN');
  expect((await VideoSession.findOne({ appointmentId: id })).presence.patient.state).toBe('LEFT');

  await CaregiverLink.updateMany({ patientId: patient.patientId }, { 'permissions.joinVideoCall': true });
  await Appointment.findByIdAndUpdate(id, { status: 'COMPLETED' });
  const rating = await as(caregiver, request(app).post('/api/satisfaction-ratings').send({ appointmentId: id, rating: 5 }));
  expect(rating.status).toBe(201);
});
