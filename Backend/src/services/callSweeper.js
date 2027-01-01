/**
 * callSweeper.js — เดินสถานะตามเวลา (พ้น 30 วินาที / ห้องว่างครบเวลา) แล้วแจ้งทุกฝั่ง
 * ไม่พึ่ง setTimeout รายห้อง จึงทำงานต่อได้หลังรีสตาร์ต (ออกแบบสำหรับ 1 instance ตาม ecosystem.config.cjs)
 */
import { VideoSession } from '../models/index.js';
import { mutate, disconnected, ROLES } from './callSession.service.js';
import { checkDueAppointments, finalizeAutoEnded } from './callAutoEnd.service.js';
import { AUTO_END_REASONS } from '../constants/videoCall.js';
import { broadcastState } from '../sockets/callHandlers.js';

export async function sweepCalls(io) {
  const list = await VideoSession.find({ status: { $ne: 'ENDED' } }).select('appointmentId status emptyRoomExpired');
  for (const before of list) {
    try {
      const { session } = await mutate(before.appointmentId, () => {});
      if (session.status !== before.status || session.emptyRoomExpired !== before.emptyRoomExpired) broadcastState(io, session);
    } catch (err) {
      console.warn(`sweep failed (${before.appointmentId}):`, err.message);
    }
  }
  // แจ้งทุกเครื่องก่อนเอาออกจากห้อง Socket (รวมกรณีถูกปิดตอนมีคนสั่งเข้าห้องพอดี)
  const closed = await VideoSession.find({ endReason: { $in: AUTO_END_REASONS }, finalizedAt: null });
  closed.forEach((s) => broadcastState(io, s));
  await finalizeAutoEnded(io);
}

// หลังรีสตาร์ต socket เดิมหายหมด → ถือว่าคนที่ "อยู่ในห้อง" หลุด
export async function recoverAfterRestart() {
  const list = await VideoSession.find({
    status: { $ne: 'ENDED' },
    $or: ROLES.map((r) => ({ [`presence.${r}.state`]: 'IN' })),
  }).select('appointmentId');
  for (const { appointmentId } of list) {
    for (const role of ['nurse', 'patient']) { // หลุดพร้อมกันเพราะเซิร์ฟเวอร์ → ไม่นับเป็นความผิดฝั่งผู้ป่วย
      const s = await VideoSession.findOne({ appointmentId });
      await disconnected(appointmentId, { role, socketId: s.presence[role].socketId });
    }
  }
}

export async function startCallSweeper(io) {
  await recoverAfterRestart();
  let busy = false;
  let lastDueCheck = 0;
  const tick = async () => {
    if (busy) return; // รอบก่อนยังไม่จบ
    busy = true;
    try {
      if (Date.now() - lastDueCheck >= 10000) {
        lastDueCheck = Date.now();
        await checkDueAppointments();
      }
      await sweepCalls(io);
    } catch (err) {
      console.warn('call sweeper failed:', err.message);
    } finally {
      busy = false;
    }
  };
  const timer = setInterval(tick, 2000);
  return () => clearInterval(timer);
}
