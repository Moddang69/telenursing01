/**
 * videoCall.js — นโยบายเวลาวิดีโอคอล
 * - สูงสุด 20 นาที นับจากเวลาที่ 2 ฝั่งเชื่อมต่อกันได้จริงครั้งแรก (VideoSession.connectedAt)
 * - ครบเวลาแล้ว พยาบาลขยายได้ครั้งละ 5 นาที ไม่เกิน 2 ครั้ง
 * - ระบบไม่ตัดสายอัตโนมัติ (พยาบาลเป็นผู้จบการปรึกษา)
 */
export const CALL_DURATION_MINUTES = 20;
export const CALL_EXTENSION_MINUTES = 5;
export const MAX_CALL_EXTENSIONS = 2;

export function getCallEndsAt(session) {
  if (!session?.connectedAt) return null;
  if (session.extendedEndsAt) return new Date(session.extendedEndsAt);
  return new Date(new Date(session.connectedAt).getTime() + CALL_DURATION_MINUTES * 60 * 1000);
}

// ส่งเป็น "เวลาที่เหลือ" ไม่ใช่เวลาสิ้นสุด — กันนาฬิกาเครื่องผู้ใช้คลาดเคลื่อน
export function buildCallTimer(appointmentId, session) {
  const endsAt = session?.state === 'CALL_ENDED' ? null : getCallEndsAt(session);
  return {
    appointmentId: String(appointmentId),
    remainingMs: endsAt ? Math.max(0, endsAt.getTime() - Date.now()) : null,
    extensionCount: session?.extensionCount || 0,
    maxExtensions: MAX_CALL_EXTENSIONS,
    extensionMinutes: CALL_EXTENSION_MINUTES,
  };
}
