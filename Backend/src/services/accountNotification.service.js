import { User, Caregiver } from '../models/index.js';
import { isMailConfigured, sendAccountReadyEmail } from './mail.service.js';

/**
 * accountNotification.service.js
 * ส่งอีเมลแจ้งผู้ใช้เมื่อบัญชี/การเชื่อมต่อได้รับการอนุมัติ
 *  - พยาบาล: แอดมินอนุมัติบัญชี (PATCH /api/admin/nurses/:id/approval, action = APPROVED)
 *  - ผู้ดูแล: พยาบาลอนุมัติคำขอเชื่อมต่อกับผู้ป่วย (PATCH /api/caregiver-links/:id/approve)
 *
 * หลักการ: ส่ง "แบบไม่รอ" (fire-and-forget) และกลืน error — อีเมลล้มเหลวหรือยังไม่ได้ตั้งค่าอีเมล
 * ต้องไม่ทำให้การอนุมัติล้มเหลว ผลการอนุมัติในฐานข้อมูลเป็นเรื่องหลัก อีเมลเป็นแค่การแจ้งเตือน
 */

async function sendTo(userId, recipientName, kind) {
  if (!isMailConfigured()) return; // dev/test ที่ยังไม่ตั้งค่าอีเมล — ข้ามเงียบๆ
  const user = await User.findById(userId).select('email accountStatus').lean();
  if (!user?.email || user.accountStatus === 'SUSPENDED') return;
  await sendAccountReadyEmail({ to: user.email, recipientName, kind });
}

function fireAndForget(promise, label) {
  promise.catch((err) => console.warn(`ส่งอีเมลแจ้งเตือน (${label}) ไม่สำเร็จ: - accountNotification.service.js`, err.message));
}

// nurse = เอกสาร Nurse (ต้องมี userId, firstName)
export function notifyNurseApproved(nurse) {
  if (!nurse?.userId) return;
  fireAndForget(sendTo(nurse.userId, nurse.firstName, 'NURSE_APPROVED'), 'nurse approved');
}

// link = เอกสาร CaregiverLink ที่เพิ่งอนุมัติ (ต้องมี caregiverId)
export function notifyCaregiverLinkApproved(link) {
  if (!link?.caregiverId) return;
  fireAndForget(
    Caregiver.findById(link.caregiverId)
      .select('userId firstName')
      .lean()
      .then((cg) => (cg ? sendTo(cg.userId, cg.firstName, 'CAREGIVER_LINK_APPROVED') : null)),
    'caregiver link approved'
  );
}

export default { notifyNurseApproved, notifyCaregiverLinkApproved };
