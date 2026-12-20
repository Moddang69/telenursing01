import request from 'supertest';
import app from '../../src/app.js';
import { Otp, User, Patient, Consent } from '../../src/models/index.js';
import { ensureCollections } from '../helpers/ensureCollections.js';
import mongoose from 'mongoose';

  beforeEach(async () => {
    for (const c of Object.values(mongoose.connection.collections)) {
      await c.deleteMany({});
    }
  });

describe('Auth Flow — Integration Tests (End-to-End via HTTP)', () => {
  beforeAll(async () => {
    await ensureCollections();
  });
  const testUser = {
    email: 'integration.patient@example.com',
    password: 'Passw0rd1',
    role: 'patient',
    profile: {
      firstName: 'บูรณาการ',
      lastName: 'ทดสอบ',
      hn: 'HN-INT-0001',
      dob: '1975-05-05',
      gender: 'female',
      phone: '0811111111',
    },
  };

  test('POST /api/auth/register -> 201 Created', async () => {
    const res = await request(app).post('/api/auth/register').send(testUser);
    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.role).toBe('patient');
  });

  test('POST /api/auth/register -> 409 เมื่อ email ซ้ำและบัญชีเดิมยืนยันอีเมลแล้ว', async () => {
    await request(app).post('/api/auth/register').send(testUser);
    await User.updateOne({ email: testUser.email }, { $set: { emailVerified: true } });
    const res = await request(app).post('/api/auth/register').send(testUser);
    expect(res.status).toBe(409);
  });

  test('POST /api/auth/register -> 201 สมัครทับได้เมื่อบัญชีเดิมยังไม่ยืนยันอีเมล', async () => {
    await request(app).post('/api/auth/register').send(testUser);
    const res = await request(app)
      .post('/api/auth/register')
      .send({ ...testUser, password: 'NewPassw0rd1' });
    expect(res.status).toBe(201);
    expect(await User.countDocuments({ email: testUser.email })).toBe(1);
    expect(await Patient.countDocuments({ hn: testUser.profile.hn })).toBe(1);

    const loginNew = await request(app)
      .post('/api/auth/login')
      .send({ email: testUser.email, password: 'NewPassw0rd1' });
    expect(loginNew.status).toBe(200);
  });

  describe('Caregiver/Patient: ออก session หลังยืนยัน OTP', () => {
    const caregiver = {
      email: 'integration.caregiver@example.com',
      password: 'Passw0rd1',
      role: 'caregiver',
      profile: { firstName: 'ผู้ดูแล', lastName: 'ทดสอบ', phone: '0822222222' },
    };

    test('สมัครโดยไม่ส่ง consent → 400', async () => {
      const res = await request(app).post('/api/auth/register').send(caregiver);
      expect(res.status).toBe(400);
    });

    test('Register(consent) -> OTP -> Verify คืน token ให้ใช้ต่อได้ทันที (ไม่ต้อง login ซ้ำ)', async () => {
      const reg = await request(app)
        .post('/api/auth/register')
        .send({ ...caregiver, consent: { accepted: true, version: '1.0' } });
      expect(reg.status).toBe(201);
      expect(await Consent.countDocuments({ userId: reg.body.data.userId, type: 'PATIENT_DATA_CONSENT' })).toBe(1);

      const otpRes = await request(app)
        .post('/api/auth/otp/request')
        .send({ email: caregiver.email, purpose: 'REGISTER' });
      const verifyRes = await request(app)
        .post('/api/auth/otp/verify')
        .send({ email: caregiver.email, purpose: 'REGISTER', otp: otpRes.body.data.devOnlyOtpCode });

      expect(verifyRes.status).toBe(200);
      expect(verifyRes.body.data.token).toBeDefined();
      expect(verifyRes.body.data.user.role).toBe('caregiver');

      const restore = await request(app)
        .get('/api/auth/restore-session')
        .set('Authorization', `Bearer ${verifyRes.body.data.token}`);
      expect(restore.status).toBe(200);
      expect(restore.body.data.email).toBe(caregiver.email);
    });

    test('ผู้ป่วยยืนยัน OTP แล้วได้ token ทันที (ไปเลือกพยาบาลต่อได้เลย)', async () => {
      await request(app).post('/api/auth/register').send(testUser);
      const otpRes = await request(app)
        .post('/api/auth/otp/request')
        .send({ email: testUser.email, purpose: 'REGISTER' });
      const verifyRes = await request(app)
        .post('/api/auth/otp/verify')
        .send({ email: testUser.email, purpose: 'REGISTER', otp: otpRes.body.data.devOnlyOtpCode });
      expect(verifyRes.status).toBe(200);
      expect(verifyRes.body.data.role).toBe('patient');
      expect(verifyRes.body.data.token).toBeDefined();
      expect(verifyRes.body.data.user.role).toBe('patient');
    });

    test('พยาบาลยืนยัน OTP แล้วไม่ได้ token (รอแอดมินอนุมัติ) แต่ได้ role กลับไป', async () => {
      const nurse = {
        email: 'integration.nurse@example.com',
        password: 'Passw0rd1',
        role: 'nurse',
        profile: {
          firstName: 'พยาบาล',
          lastName: 'ทดสอบ',
          phone: '0833333333',
          licenseNumber: 'LIC-INT-0001',
          hospital: 'โรงพยาบาลทดสอบ',
        },
      };
      const reg = await request(app).post('/api/auth/register').send(nurse);
      expect(reg.status).toBe(201);
      const otpRes = await request(app)
        .post('/api/auth/otp/request')
        .send({ email: nurse.email, purpose: 'REGISTER' });
      const verifyRes = await request(app)
        .post('/api/auth/otp/verify')
        .send({ email: nurse.email, purpose: 'REGISTER', otp: otpRes.body.data.devOnlyOtpCode });

      expect(verifyRes.status).toBe(200);
      expect(verifyRes.body.data.role).toBe('nurse');
      expect(verifyRes.body.data.token).toBeUndefined();
    });
  });

  test('Full Flow: Register -> Request OTP -> Verify OTP -> Login -> Restore Session', async () => {
    await request(app).post('/api/auth/register').send(testUser);

    const otpRes = await request(app)
      .post('/api/auth/otp/request')
      .send({ email: testUser.email, purpose: 'REGISTER' });
    expect(otpRes.status).toBe(200);

    const otpDoc = await Otp.findOne({ email: testUser.email, purpose: 'REGISTER' });
    // ใช้ devOnlyOtpCode ที่ Backend ส่งกลับมาตรงๆ ใน Prototype (ดู Phase 8.10)
    const otpCode = otpRes.body.data.devOnlyOtpCode;

    const verifyRes = await request(app)
      .post('/api/auth/otp/verify')
      .send({ email: testUser.email, purpose: 'REGISTER', otp: otpCode });
    expect(verifyRes.status).toBe(200);

    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: testUser.email, password: testUser.password });
    expect(loginRes.status).toBe(200);
    const token = loginRes.body.data.token;
    expect(token).toBeDefined();

    const restoreRes = await request(app)
      .get('/api/auth/restore-session')
      .set('Authorization', `Bearer ${token}`);
    expect(restoreRes.status).toBe(200);
    expect(restoreRes.body.data.email).toBe(testUser.email);
  });

  test('POST /api/auth/login -> 401 เมื่อ password ผิด', async () => {
    await request(app).post('/api/auth/register').send(testUser);
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: testUser.email, password: 'WrongPassword1' });
    expect(res.status).toBe(401);
  });

  test('GET /api/auth/restore-session -> 401 เมื่อไม่มี Token', async () => {
    const res = await request(app).get('/api/auth/restore-session');
    expect(res.status).toBe(401);
  });
});
