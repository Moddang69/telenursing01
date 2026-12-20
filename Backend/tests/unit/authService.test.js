import authService from '../../src/services/auth.service.js';
import { User, Patient, Nurse, Caregiver, Consent, Otp } from '../../src/models/index.js';

describe('auth.service.js — Unit Tests', () => {
  const validProfile = {
    firstName: 'ทดสอบ',
    lastName: 'ระบบ',
    hn: 'HN-TEST-0001',
    dob: '1980-01-01',
    gender: 'male',
    phone: '0800000000',
  };

 beforeEach(async () => {
    await User.createCollection();
    await Patient.createCollection();
    await User.init();
    await Patient.init();
  }); 

  test('registerUser: ควรสร้าง User + Patient Profile พร้อมกัน (Transaction)', async () => {
    const result = await authService.registerUser({
      email: 'unit.test1@example.com',
      password: 'Passw0rd1',
      role: 'patient',
      profile: validProfile,
    });

    expect(result.userId).toBeDefined();
    expect(result.role).toBe('patient');

    const user = await User.findById(result.userId);
    expect(user.roleRefId.toString()).toBe(result.roleRefId.toString());

    const patient = await Patient.findById(result.roleRefId);
    expect(patient.hn).toBe('HN-TEST-0001');
  });

  test('registerUser: ควร throw error ถ้า email ซ้ำและบัญชีเดิมยืนยันอีเมลแล้ว', async () => {
    await authService.registerUser({
      email: 'dup@example.com',
      password: 'Passw0rd1',
      role: 'patient',
      profile: validProfile,
    });
    // บัญชีเดิมยืนยันอีเมลแล้ว → สมัครทับไม่ได้
    await User.updateOne({ email: 'dup@example.com' }, { $set: { emailVerified: true } });

    await expect(
      authService.registerUser({
        email: 'dup@example.com',
        password: 'Passw0rd2',
        role: 'patient',
        profile: { ...validProfile, hn: 'HN-TEST-0002' },
      })
    ).rejects.toThrow('อีเมลนี้ถูกใช้งานแล้ว');
  });

  test('loginUser: ควรคืน token เมื่อ email/password ถูกต้อง', async () => {
    await authService.registerUser({
      email: 'login.test@example.com',
      password: 'Passw0rd1',
      role: 'patient',
      profile: { ...validProfile, hn: 'HN-TEST-0003' },
    });

    const result = await authService.loginUser({ email: 'login.test@example.com', password: 'Passw0rd1' });
    expect(result.token).toBeDefined();
    expect(result.user.email).toBe('login.test@example.com');
  });

  test('loginUser: ควร throw error เมื่อ password ผิด', async () => {
    await authService.registerUser({
      email: 'wrongpass@example.com',
      password: 'Passw0rd1',
      role: 'patient',
      profile: { ...validProfile, hn: 'HN-TEST-0004' },
    });

    await expect(
      authService.loginUser({ email: 'wrongpass@example.com', password: 'WrongPass1' })
    ).rejects.toThrow('อีเมลหรือรหัสผ่านไม่ถูกต้อง');
  });

  describe('registerUser: สมัครทับบัญชีเดิมที่ยังไม่ยืนยันอีเมล (emailVerified: false)', () => {
    const caregiverProfile = { firstName: 'ผู้ดูแล', lastName: 'ทดสอบ', phone: '0899999999' };
    const caregiverConsent = { accepted: true, version: '1.0' };

    beforeEach(async () => {
      await Nurse.createCollection();
      await Caregiver.createCollection();
      await Consent.createCollection();
      await Otp.createCollection();
      await Nurse.init();
      await Caregiver.init();
    });

    test('สมัครทับได้: ลบบัญชี+โปรไฟล์เดิม แล้วสร้างใหม่ (รหัสผ่านใหม่ใช้ได้ รหัสเดิมใช้ไม่ได้)', async () => {
      const first = await authService.registerUser({
        email: 'overwrite@example.com',
        password: 'OldPassw0rd1',
        role: 'patient',
        profile: { ...validProfile, hn: 'HN-OVR-0001' },
      });

      // HN เดิมต้องกลับมาใช้ซ้ำได้ด้วย (ไม่ชน unique) เพราะโปรไฟล์เดิมถูกลบ
      const second = await authService.registerUser({
        email: 'overwrite@example.com',
        password: 'NewPassw0rd1',
        role: 'patient',
        profile: { ...validProfile, hn: 'HN-OVR-0001', firstName: 'ใหม่' },
      });

      expect(String(second.userId)).not.toBe(String(first.userId));
      expect(await User.countDocuments({ email: 'overwrite@example.com' })).toBe(1);
      expect(await Patient.countDocuments({ hn: 'HN-OVR-0001' })).toBe(1);
      expect(await Patient.findById(first.roleRefId)).toBeNull();
      expect((await Patient.findById(second.roleRefId)).firstName).toBe('ใหม่');

      await expect(
        authService.loginUser({ email: 'overwrite@example.com', password: 'OldPassw0rd1' })
      ).rejects.toThrow('อีเมลหรือรหัสผ่านไม่ถูกต้อง');
      const login = await authService.loginUser({ email: 'overwrite@example.com', password: 'NewPassw0rd1' });
      expect(login.token).toBeDefined();
    });

    test('สมัครทับข้าม role ได้ (patient → caregiver) และไม่ทิ้งโปรไฟล์ของ role เดิม', async () => {
      const first = await authService.registerUser({
        email: 'switch@example.com',
        password: 'Passw0rd1',
        role: 'patient',
        profile: { ...validProfile, hn: 'HN-OVR-0002' },
        consent: caregiverConsent,
      });
      const second = await authService.registerUser({
        email: 'switch@example.com',
        password: 'Passw0rd1',
        role: 'caregiver',
        profile: caregiverProfile,
        consent: caregiverConsent,
      });

      expect(second.role).toBe('caregiver');
      expect(await Patient.findById(first.roleRefId)).toBeNull();
      // Consent ของบัญชีเดิมต้องถูกลบ เหลือเฉพาะของบัญชีใหม่
      expect(await Consent.countDocuments({ userId: first.userId })).toBe(0);
      expect(await Consent.countDocuments({ userId: second.userId })).toBe(1);
    });

    test('สมัครทับไม่ได้ถ้าบัญชีเดิมเคยเข้าสู่ระบบแล้ว (lastLoginAt) → 409', async () => {
      await authService.registerUser({
        email: 'used@example.com',
        password: 'Passw0rd1',
        role: 'patient',
        profile: { ...validProfile, hn: 'HN-OVR-0003' },
      });
      await authService.loginUser({ email: 'used@example.com', password: 'Passw0rd1' });

      await expect(
        authService.registerUser({
          email: 'used@example.com',
          password: 'Other1234',
          role: 'patient',
          profile: { ...validProfile, hn: 'HN-OVR-0004' },
        })
      ).rejects.toThrow('อีเมลนี้ถูกใช้งานแล้ว');
    });

    test('สมัครทับ admin ไม่ได้เด็ดขาด แม้ emailVerified: false', async () => {
      await User.create({ email: 'admin@example.com', passwordHash: 'x', role: 'admin', emailVerified: false });

      await expect(
        authService.registerUser({
          email: 'admin@example.com',
          password: 'Passw0rd1',
          role: 'patient',
          profile: { ...validProfile, hn: 'HN-OVR-0005' },
        })
      ).rejects.toThrow('อีเมลนี้ถูกใช้งานแล้ว');
      expect((await User.findOne({ email: 'admin@example.com' })).role).toBe('admin');
    });

    test('ถ้าสร้างบัญชีใหม่ไม่สำเร็จ ต้องย้อนกลับ — บัญชีเดิมไม่หาย', async () => {
      const first = await authService.registerUser({
        email: 'rollback@example.com',
        password: 'Passw0rd1',
        role: 'patient',
        profile: { ...validProfile, hn: 'HN-OVR-0006' },
      });

      // โปรไฟล์ไม่ครบ (ขาด hn) → Patient.create ล้มเหลวหลังลบบัญชีเดิมไปแล้วใน Transaction
      const { hn: _omit, ...profileWithoutHn } = validProfile;
      await expect(
        authService.registerUser({
          email: 'rollback@example.com',
          password: 'Passw0rd2',
          role: 'patient',
          profile: profileWithoutHn,
        })
      ).rejects.toThrow();

      expect(await User.findById(first.userId)).not.toBeNull();
      expect(await Patient.findById(first.roleRefId)).not.toBeNull();
    });
  });

  describe('registerUser: ผู้ดูแลต้องยินยอม (Consent เดียวกับผู้ป่วย)', () => {
    beforeEach(async () => {
      await Caregiver.createCollection();
      await Consent.createCollection();
      await Caregiver.init();
    });

    test('ไม่ส่ง consent → 400 และไม่สร้างบัญชี', async () => {
      await expect(
        authService.registerUser({
          email: 'cg.noconsent@example.com',
          password: 'Passw0rd1',
          role: 'caregiver',
          profile: { firstName: 'ก', lastName: 'ข', phone: '0811111111' },
        })
      ).rejects.toThrow('ผู้ดูแลต้องยินยอม');
      expect(await User.countDocuments({ email: 'cg.noconsent@example.com' })).toBe(0);
    });

    test('ส่ง consent → บันทึก Consent type PATIENT_DATA_CONSENT ของ role caregiver', async () => {
      const result = await authService.registerUser({
        email: 'cg.consent@example.com',
        password: 'Passw0rd1',
        role: 'caregiver',
        profile: { firstName: 'ก', lastName: 'ข', phone: '0811111112' },
        consent: { accepted: true, version: '2.1' },
      });

      const consent = await Consent.findOne({ userId: result.userId });
      expect(consent).not.toBeNull();
      expect(consent.role).toBe('caregiver');
      expect(consent.type).toBe('PATIENT_DATA_CONSENT');
      expect(consent.version).toBe('2.1');
      expect(consent.status).toBe('GIVEN');
    });
  });
});
