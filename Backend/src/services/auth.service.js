import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { User, Patient, Nurse, Caregiver, Consent } from '../models/index.js';
import ApiError from '../utils/ApiError.js';
import { generateToken } from '../utils/generateToken.js';
import { env } from '../config/env.js';
import { purgeUserAccount } from './accountPurge.service.js';

/**
 * auth.service.js (Phase 5 services/auth.service.js)
 * Business Logic ของ Authentication — แยกจาก Controller เพื่อ Unit Test ได้ง่าย (Phase 5.2)
 */

const DUPLICATE_EMAIL_MESSAGE = 'อีเมลนี้ถูกใช้งานแล้ว';

/**
 * บัญชีเดิมที่อีเมลซ้ำ "สมัครทับได้" หรือไม่ (ฟังก์ชันล้วน ไม่แตะฐานข้อมูล — ใช้ร่วมกับ availability.controller.js)
 * สมัครทับได้เฉพาะบัญชีที่ยังไม่ยืนยันอีเมล (emailVerified: false) เช่น สมัครค้างไว้ไม่ได้กรอก OTP
 * เพื่อไม่ให้คนอื่นใช้อีเมลของผู้ใช้จริงมาสมัครทับบัญชีที่ใช้งานอยู่แล้วได้ จึงกันเพิ่ม 3 กรณี:
 *  - admin (ไม่เคยสมัครทับได้ ไม่ว่าสถานะใด)
 *  - บัญชีที่เคยเข้าสู่ระบบแล้ว (lastLoginAt) — มีข้อมูลการใช้งานจริงแล้ว
 *  - พยาบาลที่แอดมินดำเนินการอนุมัติ/ปฏิเสธ/ระงับไปแล้ว (approvalStatus ไม่ใช่ PENDING_APPROVAL)
 * @param {object} user  เอกสาร User
 * @param {object|null} nurse  เอกสาร Nurse ของ user นี้ (ส่งมาเมื่อ role = nurse)
 */
export function canOverwriteUnverifiedUser(user, nurse = null) {
  if (!user) return false;
  if (user.emailVerified) return false;
  if (user.role === 'admin') return false;
  if (user.lastLoginAt) return false;
  if (user.role === 'nurse' && nurse && nurse.approvalStatus !== 'PENDING_APPROVAL') return false;
  return true;
}

async function assertOverwritableUnverified(existingUser, session) {
  const nurse =
    existingUser.role === 'nurse'
      ? await Nurse.findOne({ userId: existingUser._id }, 'approvalStatus', { session })
      : null;
  if (!canOverwriteUnverifiedUser(existingUser, nurse)) {
    throw new ApiError(409, DUPLICATE_EMAIL_MESSAGE);
  }
}

/**
 * Register: สร้าง User + Role-specific Profile ใน Transaction เดียว
 * รองรับ role: patient, caregiver, nurse (admin สร้างผ่านระบบภายในเท่านั้น ตาม Assumption)
 *
 * อีเมลซ้ำ:
 *  - บัญชีเดิม emailVerified: true  → 409
 *  - บัญชีเดิม emailVerified: false → ลบบัญชีเดิม (+โปรไฟล์/Consent/OTP) แล้วสร้างใหม่ทับใน Transaction เดียวกัน
 *    (ถ้าสร้างใหม่ไม่สำเร็จ Transaction ย้อนกลับ บัญชีเดิมไม่หาย)
 *
 * Consent: ผู้ป่วยและผู้ดูแลใช้ Consent ฉบับเดียวกัน (PATIENT_DATA_CONSENT) — ผู้ดูแลต้องส่ง consent มาด้วยเสมอ
 */
export async function registerUser({ email, password, role, profile = {}, consent = null }) {
  if (!['patient', 'nurse', 'caregiver'].includes(role)) {
    throw new ApiError(400, 'Role ไม่ถูกต้องสำหรับการลงทะเบียนสาธารณะ');
  }

  // ไม่เชื่อค่า consent ที่ client ยัดมาใน profile — สถานะ consent ต้องมาจาก server เท่านั้น
  const {
    consentStatus: _ignoredConsentStatus,
    confidentialityAccepted: _ignoredConfAccepted,
    confidentialityVersion: _ignoredConfVersion,
    confidentialityAcceptedAt: _ignoredConfAt,
    ...safeProfile
  } = profile || {};
  const consentVersion = consent && consent.accepted === true && consent.version ? String(consent.version) : null;
  const now = new Date();

  if (role === 'caregiver' && !consentVersion) {
    throw new ApiError(400, 'ผู้ดูแลต้องยินยอมตามนโยบายความเป็นส่วนตัวและหนังสือแสดงความยินยอมก่อนลงทะเบียน');
  }

  const passwordHash = await bcrypt.hash(password, env.BCRYPT_SALT_ROUNDS);

  const session = await mongoose.startSession();
  try {
    session.startTransaction();

    // ตรวจอีเมลซ้ำ "ใน Transaction" เพื่อลดโอกาสชนกันเมื่อมีคำขอสมัครซ้อนกัน
    const existingUser = await User.findOne({ email }).session(session);
    let replacedUnverified = false;
    if (existingUser) {
      await assertOverwritableUnverified(existingUser, session);
      await purgeUserAccount(existingUser, { session });
      replacedUnverified = true;
    }

    const user = await User.create(
      [{ email, passwordHash, role, emailVerified: false }],
      { session }
    );
    const createdUser = user[0];

    let roleDoc;
    if (role === 'patient') {
      roleDoc = await Patient.create(
        [{ userId: createdUser._id, ...safeProfile, hasProfile: true, consentStatus: consentVersion ? 'GIVEN' : 'NOT_GIVEN' }],
        { session }
      );
      if (consentVersion) {
        await Consent.create(
          [{ userId: createdUser._id, role: 'patient', type: 'PATIENT_DATA_CONSENT', version: consentVersion, status: 'GIVEN', givenAt: now }],
          { session }
        );
      }
    } else if (role === 'nurse') {
      roleDoc = await Nurse.create(
        [{
          userId: createdUser._id,
          ...safeProfile,
          ...(consentVersion
            ? { confidentialityAccepted: true, confidentialityVersion: consentVersion, confidentialityAcceptedAt: now }
            : {}),
        }],
        { session }
      );
      if (consentVersion) {
        await Consent.create(
          [{ userId: createdUser._id, role: 'nurse', type: 'NURSE_CONFIDENTIALITY', version: consentVersion, status: 'GIVEN', givenAt: now }],
          { session }
        );
      }
    } else {
      // caregiver — ใช้ Consent ตัวเดียวกับผู้ป่วย (PATIENT_DATA_CONSENT / เวอร์ชันเดียวกัน)
      roleDoc = await Caregiver.create(
        [{ userId: createdUser._id, ...safeProfile }],
        { session }
      );
      await Consent.create(
        [{ userId: createdUser._id, role: 'caregiver', type: 'PATIENT_DATA_CONSENT', version: consentVersion, status: 'GIVEN', givenAt: now }],
        { session }
      );
    }

    createdUser.roleRefId = roleDoc[0]._id;
    await createdUser.save({ session });

    await session.commitTransaction();
    session.endSession();

    return { userId: createdUser._id, role, roleRefId: roleDoc[0]._id, replacedUnverified };
  } catch (err) {
    await session.abortTransaction();
    session.endSession();
    throw err;
  }
}

/**
 * Login: ตรวจ email/password -> คืน JWT + ข้อมูล user พื้นฐาน
 */
export async function loginUser({ email, password }) {
  const user = await User.findOne({ email }).select('+passwordHash');
  if (!user) {
    throw new ApiError(401, 'อีเมลหรือรหัสผ่านไม่ถูกต้อง');
  }

  if (user.accountStatus === 'SUSPENDED') {
    throw new ApiError(403, 'บัญชีนี้ถูกระงับการใช้งาน กรุณาติดต่อผู้ดูแลระบบ');
  }

  const isMatch = await bcrypt.compare(password, user.passwordHash);
  if (!isMatch) {
    throw new ApiError(401, 'อีเมลหรือรหัสผ่านไม่ถูกต้อง');
  }

  user.lastLoginAt = new Date();
  await user.save();

  const token = generateToken({
    userId: user._id.toString(),
    role: user.role,
    roleRefId: user.roleRefId ? user.roleRefId.toString() : null,
  });

  return {
    token,
    user: {
      userId: user._id,
      email: user.email,
      role: user.role,
      roleRefId: user.roleRefId,
      accountStatus: user.accountStatus,
    },
  };
}

/**
 * RestoreSession: ใช้ userId จาก Token (ผ่าน authenticate middleware แล้ว) เพื่อคืนข้อมูล user ปัจจุบัน
 */
export async function restoreSession(userId) {
  const user = await User.findById(userId);
  if (!user) {
    throw new ApiError(401, 'ไม่พบผู้ใช้งาน กรุณาเข้าสู่ระบบใหม่');
  }
  return {
    userId: user._id,
    email: user.email,
    role: user.role,
    roleRefId: user.roleRefId,
    accountStatus: user.accountStatus,
  };
}

/**
 * ResetPassword: ใช้หลังยืนยัน OTP สำเร็จแล้วเท่านั้น (Controller ต้องเรียก verifyOtpCode ก่อน)
 */
export async function resetPassword({ email, newPassword }) {
  const user = await User.findOne({ email });
  if (!user) {
    throw new ApiError(404, 'ไม่พบผู้ใช้งานนี้ในระบบ');
  }

  user.passwordHash = await bcrypt.hash(newPassword, env.BCRYPT_SALT_ROUNDS);
  await user.save();

  return true;
}

/**
 * MarkEmailVerified: ใช้หลังยืนยัน OTP สำหรับ purpose=REGISTER สำเร็จ
 * คืน user (เอกสารที่เพิ่งเปลี่ยนจาก emailVerified:false → true) หรือ null ถ้าไม่มีบัญชี/เคยยืนยันไปแล้ว
 */
export async function markEmailVerified(email) {
  return User.findOneAndUpdate(
    { email, emailVerified: false },
    { $set: { emailVerified: true } },
    { new: true }
  );
}

/**
 * ออก Token ให้ผู้ใช้ที่เพิ่งยืนยันอีเมลสำเร็จ (ใช้กับผู้ดูแล: ยืนยัน OTP เสร็จแล้วไปหน้าเชื่อมต่อผู้ป่วยต่อได้เลยโดยไม่ต้องกรอกรหัสผ่านซ้ำ)
 * ผู้ที่ผ่าน OTP ได้ = เป็นเจ้าของอีเมลจริง จึงปลอดภัยพอที่จะออก session ให้ — รูปแบบผลลัพธ์เหมือน loginUser
 * ห้ามเรียกถ้าไม่ได้เพิ่งผ่านการยืนยัน OTP (ดู auth.controller.js)
 */
export async function createSessionForUser(user) {
  if (user.accountStatus === 'SUSPENDED') {
    throw new ApiError(403, 'บัญชีนี้ถูกระงับการใช้งาน กรุณาติดต่อผู้ดูแลระบบ');
  }

  user.lastLoginAt = new Date();
  await user.save();

  const token = generateToken({
    userId: user._id.toString(),
    role: user.role,
    roleRefId: user.roleRefId ? user.roleRefId.toString() : null,
  });

  return {
    token,
    user: {
      userId: user._id,
      email: user.email,
      role: user.role,
      roleRefId: user.roleRefId,
      accountStatus: user.accountStatus,
    },
  };
}

export default {
  canOverwriteUnverifiedUser,
  registerUser,
  loginUser,
  restoreSession,
  resetPassword,
  markEmailVerified,
  createSessionForUser,
};