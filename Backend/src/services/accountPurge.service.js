import {
  User,
  Patient,
  Nurse,
  Caregiver,
  CaregiverLink,
  Consent,
  Otp,
  Notification,
  NotificationSetting,
  PushSubscription,
} from '../models/index.js';

/**
 * accountPurge.service.js
 * ลบบัญชีผู้ใช้ 1 คน พร้อมข้อมูลที่ผูกกับบัญชีนั้นโดยตรง (ใช้ได้ทั้งใน Transaction และนอก Transaction)
 *
 * ใช้ที่:
 *  - auth.service.js  → สมัครทับบัญชีเดิมที่ยังไม่ยืนยันอีเมล (emailVerified: false)
 *  - admin.controller.js → แอดมินกดลบผู้ดูแล
 *
 * สิ่งที่ลบ: User, โปรไฟล์ตาม role, CaregiverLink (กรณีผู้ดูแล), Consent, Otp ของอีเมลนี้,
 *           Notification / NotificationSetting / PushSubscription ของ userId นี้
 * สิ่งที่ "ไม่ลบ" โดยตั้งใจ: AuditLog (ต้องเก็บไว้เป็นหลักฐาน) และ Message แชท
 *   (ประวัติแชทเป็นของ thread ผู้ป่วย — ชื่อผู้ส่งที่ถูกลบจะแสดงเป็นค่าว่างโดย chatIdentity.js)
 *
 * หมายเหตุ: ทำทีละคำสั่งตามลำดับ (ไม่ใช้ Promise.all) เพราะคำสั่งใน Transaction เดียวกันห้ามรันขนานกัน
 */
const PROFILE_MODEL_BY_ROLE = { patient: Patient, nurse: Nurse, caregiver: Caregiver };

export async function purgeUserAccount(user, { session = null } = {}) {
  const opts = session ? { session } : {};
  const userId = user._id;

  if (user.role === 'caregiver') {
    const caregiver = user.roleRefId ? { _id: user.roleRefId } : await Caregiver.findOne({ userId }, '_id', opts);
    if (caregiver) await CaregiverLink.deleteMany({ caregiverId: caregiver._id }, opts);
  }

  const ProfileModel = PROFILE_MODEL_BY_ROLE[user.role];
  if (ProfileModel) await ProfileModel.deleteMany({ userId }, opts);

  await Consent.deleteMany({ userId }, opts);
  await Otp.deleteMany({ email: user.email }, opts);
  await Notification.deleteMany({ userId }, opts);
  await NotificationSetting.deleteMany({ userId }, opts);
  await PushSubscription.deleteMany({ userId }, opts);
  await User.deleteOne({ _id: userId }, opts);
}

export default { purgeUserAccount };
