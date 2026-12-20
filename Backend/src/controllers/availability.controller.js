import { matchedData } from 'express-validator';
import asyncHandler from '../utils/asyncHandler.js';
import { User, Patient, Nurse } from '../models/index.js';
import { canOverwriteUnverifiedUser } from '../services/auth.service.js';

/**
 * availability.controller.js
 * GET /api/auth/check-availability?email=&hn=&licenseNumber=   (สาธารณะ + จำกัดอัตราที่ auth.routes.js)
 * ส่งได้ทีละฟิลด์หรือหลายฟิลด์ → { email?: {available, verified}, hn?: {available}, licenseNumber?: {available} }
 *  - email.verified: false = เคยลงทะเบียนไว้แต่ยังไม่ได้ยืนยัน OTP — สมัครทับได้ (ดู auth.service.js registerUser)
 *  - hn / licenseNumber: ถ้าส่ง email มาด้วย และ HN/เลขใบอนุญาตนั้นเป็นของบัญชี "อีเมลเดียวกันที่ยังไม่ยืนยัน (สมัครทับได้)"
 *    จะตอบว่า available (เพราะตอนสมัครทับ ข้อมูลเดิมจะถูกลบก่อน) — ผู้สมัครที่ค้างไว้จะได้ใช้ HN/เลขใบอนุญาตเดิมสมัครใหม่ได้
 * ตอบเฉพาะ true/false ไม่คืนข้อมูลส่วนตัวใดๆ
 */

// เจ้าของ HN/เลขใบอนุญาตที่ซ้ำ คือบัญชีอีเมลเดียวกับที่กำลังสมัคร และบัญชีนั้นสมัครทับได้หรือไม่
async function heldByOverwritableSelf(ownerUserId, email, nurse = null) {
  if (!email || !ownerUserId) return false;
  const owner = await User.findById(ownerUserId).select('email role emailVerified lastLoginAt').lean();
  return !!owner && owner.email === email && canOverwriteUnverifiedUser(owner, nurse);
}

export const checkAvailability = asyncHandler(async (req, res) => {
  const { email, hn, licenseNumber } = matchedData(req, { locations: ['query'] });
  const data = {};

  await Promise.all([
    email &&
      User.findOne({ email })
        .select('emailVerified')
        .lean()
        .then((u) => {
          data.email = { available: !u, verified: u ? !!u.emailVerified : null };
        }),
    hn &&
      Patient.findOne({ hn })
        .select('userId')
        .lean()
        .then(async (p) => {
          data.hn = { available: !p || (await heldByOverwritableSelf(p.userId, email)) };
        }),
    licenseNumber &&
      Nurse.findOne({ licenseNumber })
        .select('userId approvalStatus')
        .lean()
        .then(async (n) => {
          data.licenseNumber = { available: !n || (await heldByOverwritableSelf(n.userId, email, n)) };
        }),
  ].filter(Boolean));

  res.set('Cache-Control', 'no-store');
  res.status(200).json({ success: true, data });
});

export default { checkAvailability };
