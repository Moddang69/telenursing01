import http from 'http';
import mongoose from 'mongoose';
import { Server } from 'socket.io';
import { io as connect } from 'socket.io-client';
import { Appointment, VideoSession, AuditLog } from '../../src/models/index.js';
import { initVideoCallSocket } from '../../src/sockets/videoCallSocket.js';
import * as calls from '../../src/services/callSession.service.js';
import { sweepCalls, recoverAfterRestart } from '../../src/services/callSweeper.js';
import { createPatient, createNurseFor } from '../helpers/people.js';

let server; let io; let url; let patient; let nurse; let id; let sockets;
const MIN = 60 * 1000;

beforeAll(async () => { await Promise.all(Object.values(mongoose.models).map((m) => m.init())); });
beforeAll((done) => {
  server = http.createServer();
  io = new Server(server);
  initVideoCallSocket(io);
  server.listen(0, () => { url = `http://localhost:${server.address().port}`; done(); });
});
afterAll((done) => { io.close(() => done()); });

beforeEach(async () => {
  sockets = [];
  patient = await createPatient();
  nurse = await createNurseFor(patient);
  const a = await Appointment.create({ patientId: patient.patientId, nurseId: nurse.nurseId, date: new Date(), time: '10:00', dueDateTime: new Date() });
  id = String(a._id);
  await VideoSession.create({ appointmentId: id, patientId: patient.patientId, nurseId: nurse.nurseId });
});
afterEach(async () => {
  sockets.forEach((s) => s.disconnect());
  await wait(150);
});

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const open = (who) => new Promise((resolve) => {
  const s = connect(url, { auth: { token: who.token }, transports: ['websocket'] });
  sockets.push(s);
  s.on('connect', () => resolve(s));
});
const send = (s, event, extra = {}) => new Promise((resolve) => s.emit(event, { appointmentId: id, ...extra }, resolve));
const get = () => VideoSession.findOne({ appointmentId: id });
// เลื่อนเวลาในฐานข้อมูลย้อนหลัง แทนการรอจริง
const patch = (set) => VideoSession.updateOne({ appointmentId: id }, { $set: set });
const ago = (ms) => new Date(Date.now() - ms);
const start = async () => {
  const p = await open(patient);
  const n = await open(nurse);
  await send(p, 'call:join', { deviceId: 'p1' });
  await send(n, 'call:join', { deviceId: 'n1' });
  await send(n, 'call:connected');
  return { p, n };
};

test('เชื่อมต่อครบสองฝั่ง → ACTIVE และตั้งเวลา 20 นาที', async () => {
  await start();
  const s = await get();
  expect(s.status).toBe('ACTIVE');
  expect(s.sessionEndsAt - s.connectedAt).toBe(20 * MIN);
});

test('กดออกเอง → PAUSED_BY_USER ไม่นับเป็นหลุด แล้วกลับเข้าได้ โดยเวลาไม่รีเซ็ต', async () => {
  const { p } = await start();
  const before = (await get()).sessionEndsAt;
  const left = await send(p, 'call:intent-leave');
  expect(left.snapshot.status).toBe('PAUSED_BY_USER');
  p.disconnect();
  await wait(100);
  expect((await get()).presence.patient.state).toBe('LEFT');
  const again = await send(await open(patient), 'call:join', { deviceId: 'p1' });
  expect(again.snapshot.status).toBe('ACTIVE');
  expect((await get()).sessionEndsAt).toEqual(before);
});

test('หลุด: 30 วินาทีแรกยัง ACTIVE, Grace 5 นาทีนับจากตอนหลุด, จากนั้น RECONNECTING_WAIT', async () => {
  const { p } = await start();
  p.disconnect();
  await wait(150);
  const s = await get();
  expect(s.status).toBe('ACTIVE');
  expect(s.graceEndsAt - s.presence.patient.droppedAt).toBe(5 * MIN);
  await patch({ 'presence.patient.droppedAt': ago(31000) });
  await sweepCalls(io);
  expect((await get()).status).toBe('RECONNECTING_WAIT');
});

test('+5 นาที: เฉพาะพยาบาล, กดได้ใน 5 นาทีสุดท้าย, เลยเวลานับจากปัจจุบัน, ไม่เกิน 2 ครั้ง', async () => {
  const { p, n } = await start();
  expect((await send(n, 'call:extend')).code).toBe('EARLY');
  expect((await send(p, 'call:extend')).code).toBe('FORBIDDEN');
  await patch({ sessionEndsAt: new Date(Date.now() + 2 * MIN) });
  const first = await send(n, 'call:extend');
  expect(first.snapshot.remainingMs).toBeGreaterThan(6.9 * MIN);
  await patch({ sessionEndsAt: ago(7 * MIN) });
  const second = await send(n, 'call:extend');
  expect(second.snapshot.remainingMs).toBeGreaterThan(4.9 * MIN);
  expect(second.snapshot.remainingMs).toBeLessThanOrEqual(5 * MIN);
  expect((await send(n, 'call:extend')).code).toBe('MAX');
});

test('ครบเวลา: รีเฟรชทันทียังกลับได้ แต่กดออกไปแล้วกลับไม่ได้ ส่วนพยาบาลกลับได้', async () => {
  const { p, n } = await start();
  await patch({ sessionEndsAt: ago(MIN) });
  p.disconnect();
  await wait(100);
  const p2 = await open(patient);
  expect((await send(p2, 'call:join', { deviceId: 'p2' })).ok).toBe(true);
  await send(p2, 'call:intent-leave');
  expect((await send(p2, 'call:join', { deviceId: 'p2' })).code).toBe('TIME_UP');
  await send(n, 'call:intent-leave');
  expect((await send(n, 'call:join', { deviceId: 'n1' })).ok).toBe(true);
});

test('เปิดซ้อน 2 แท็บ: ต้องยืนยันสลับเครื่อง และแท็บเก่าหลุดไม่ทำให้สถานะเพี้ยน', async () => {
  const { p } = await start();
  const tab2 = await open(patient);
  expect((await send(tab2, 'call:peek')).inUseElsewhere).toBe(true);
  expect((await send(tab2, 'call:join', { deviceId: 'p2' })).code).toBe('IN_USE');
  const taken = new Promise((r) => p.once('call:taken-over', r));
  expect((await send(tab2, 'call:join', { deviceId: 'p2', takeover: true })).ok).toBe(true);
  await taken;
  p.disconnect();
  await wait(100);
  expect((await get()).presence.patient.state).toBe('IN');
});

test('หลุดทั้งคู่: ตั้ง Empty Room ไม่เกินเวลาที่เหลือ, ยกเลิกเมื่อมีคนกลับ, หมดแล้วไม่จบเคส', async () => {
  const { p, n } = await start();
  await patch({ sessionEndsAt: new Date(Date.now() + 2 * MIN) });
  p.disconnect();
  n.disconnect();
  await wait(200);
  let s = await get();
  expect(s.emptyRoomEndsAt - Date.now()).toBeLessThanOrEqual(2 * MIN);
  await patch({ emptyRoomEndsAt: ago(1000) });
  await sweepCalls(io);
  s = await get();
  expect(s.emptyRoomExpired).toBe(true);
  expect(s.status).not.toBe('ENDED');
  await send(await open(nurse), 'call:join', { deviceId: 'n2' });
  expect((await get()).emptyRoomEndsAt).toBeNull();
});

test('รีสตาร์ตเซิร์ฟเวอร์: คนที่อยู่ในห้องถูกนับว่าหลุด (เข้าสู่ Grace)', async () => {
  await start();
  await recoverAfterRestart();
  const s = await get();
  expect([s.presence.patient.state, s.presence.nurse.state]).toEqual(['DROPPED', 'DROPPED']);
});

test('คนนอกนัดสั่งอะไรไม่ได้ และคำสั่งพร้อมกันไม่เกินโควตาต่อเวลา', async () => {
  const stranger = await createNurseFor();
  expect((await send(await open(stranger), 'call:join', { deviceId: 'x' })).code).toBe('FORBIDDEN');
  await start();
  await patch({ sessionEndsAt: ago(MIN), extensionCount: 1 });
  const results = await Promise.allSettled([calls.extend(id), calls.extend(id)]);
  expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
});
