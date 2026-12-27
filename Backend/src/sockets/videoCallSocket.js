import { Appointment, VideoSession, Message } from '../models/index.js';
import { socketAuthMiddleware } from './socketAuth.js';
import { registerChatHandlers } from './chatHandlers.js';
import { logAudit } from '../middleware/auditLogger.js';
import { recordHangUp, closeByNurse, HANG_UP_FIELDS } from '../services/videoSessionEnd.service.js';
import {
  buildCallTimer,
  getCallEndsAt,
  CALL_EXTENSION_MINUTES,
  MAX_CALL_EXTENSIONS,
} from '../constants/videoCall.js';

/**
 * videoCallSocket.js (Phase 5 sockets/videoCallSocket.js)
 * จัดการ Event: join-room, offer, answer, ice-candidate, end-call, sync-call-timer, extend-call, leave-room, close-consultation (แชทอยู่ที่ chatHandlers.js)
 * Room Convention: ใช้ appointmentId เป็นชื่อ Room เสมอ (1 นัดหมาย = 1 ห้อง)
 *
 * Security: ทุก Socket ต้องผ่าน socketAuthMiddleware ก่อน (JWT) และตรวจสิทธิ์ก่อน join-room
 * เพื่อป้องกันคนแปลกหน้าเข้าฟัง/เข้าดู Video Call ของคนอื่น
 */
// ตรวจว่า socket นี้เป็นเจ้าของนัดหมาย (patient/nurse ของนัดหมายนี้หรือ admin) — คืน appointment หรือ null
// (ใช้กับ end-call: เดิมไม่ตรวจสิทธิ์ ใครที่ login ก็ส่ง end-call ด้วย appointmentId ของคนอื่นเพื่อปิดนัดหมายได้)
async function loadAuthorizedAppointment(socket, appointmentId) {
  if (!appointmentId) return null;
  const appointment = await Appointment.findById(appointmentId);
  if (!appointment) return null;
  const isOwner =
    socket.user.role === 'admin' ||
    (socket.user.role === 'patient' && socket.user.roleRefId === appointment.patientId.toString()) ||
    (socket.user.role === 'nurse' && socket.user.roleRefId === appointment.nurseId.toString());
  return isOwner ? appointment : null;
}

export function initVideoCallSocket(io) {
  io.use(socketAuthMiddleware);

  io.on('connection', (socket) => {
    console.log(`🔌 Socket connected: ${socket.id} (user: ${socket.user.userId}, role: ${socket.user.role}) - videoCallSocket.js:17`);

    // ห้องส่วนตัวของผู้ใช้ — ใช้ส่งการแจ้งเตือน Realtime (event 'notification') ไปทุกแท็บ/อุปกรณ์ที่ล็อกอินบัญชีนี้
    socket.join(`user-${socket.user.userId}`);

    // ---------- JOIN ROOM ----------
    socket.on('join-room', async ({ appointmentId }) => {
      try {
        const appointment = await Appointment.findById(appointmentId);
        if (!appointment) {
          return socket.emit('error', { message: 'ไม่พบข้อมูลการนัดหมาย' });
        }

        // 🔒 ตรวจสิทธิ์เจ้าของนัดหมายก่อน join (เทียบเท่า verifyAppointmentOwnership แต่ทำใน Socket Layer)
        const isOwner =
          socket.user.role === 'admin' ||
          (socket.user.role === 'patient' && socket.user.roleRefId === appointment.patientId.toString()) ||
          (socket.user.role === 'nurse' && socket.user.roleRefId === appointment.nurseId.toString());

        if (!isOwner) {
          return socket.emit('error', { message: 'คุณไม่มีสิทธิ์เข้าร่วมการปรึกษานี้' });
        }

        socket.join(appointmentId);
        socket.currentAppointmentId = appointmentId;

        const newState = socket.user.role === 'nurse' ? 'NURSE_JOINED' : 'CONNECTING';
        // กลับเข้าห้อง = ล้างการวางสายเดิมของฝั่งตัวเอง
        const myField = HANG_UP_FIELDS[socket.user.role];
        const session = await VideoSession.findOneAndUpdate(
          { appointmentId, state: { $ne: 'CALL_ENDED' } },
          {
            $set: {
              state: newState,
              ...(newState === 'NURSE_JOINED' ? { startedAt: new Date() } : {}),
              ...(myField ? { [myField]: null } : {}),
            },
          },
          { new: true, upsert: false }
        );

        // อีกฝั่งกดวางสายไปแล้ว → แจ้งคนที่เพิ่งเข้าห้อง
        const peerRole = socket.user.role === 'nurse' ? 'patient' : 'nurse';
        if (session?.[HANG_UP_FIELDS[peerRole]]) {
          socket.emit('peer-hung-up', { appointmentId: String(appointmentId), role: peerRole });
        }

        // แจ้งคนอื่นใน Room ว่ามีคนเข้าร่วมใหม่
        socket.to(appointmentId).emit('peer-joined', { role: socket.user.role, socketId: socket.id });
        socket.emit('joined-room', { appointmentId, session });
      } catch (err) {
        socket.emit('error', { message: 'เกิดข้อผิดพลาดในการเข้าร่วมห้อง' });
      }
    });



    // ---------- CONNECTION STATE UPDATE ----------
    socket.on('connection-state-change', async ({ appointmentId, state } = {}) => {
      const validStates = ['CONNECTING', 'CONNECTED', 'RECONNECTING', 'DISCONNECTED'];
      if (!validStates.includes(state)) return;

      try {
        // ต้องเป็นสมาชิกห้องของนัดหมายนี้ (join-room ผ่านการตรวจสิทธิ์แล้ว) — กันคนอื่นแก้ state ของ session ที่ไม่ใช่ของตน
        if (String(socket.currentAppointmentId) !== String(appointmentId)) return;

        // ไม่เขียนทับ session ที่จบไปแล้ว
        await VideoSession.findOneAndUpdate({ appointmentId, state: { $ne: 'CALL_ENDED' } }, { $set: { state } });
        // เชื่อมต่อกันได้จริงครั้งแรก → บันทึกไว้ (ตัวชี้ว่าการปรึกษาเกิดขึ้นแล้ว)
        if (state === 'CONNECTED') {
          await VideoSession.updateOne({ appointmentId, connectedAt: null }, { $set: { connectedAt: new Date() } });
          // เริ่มนับเวลาคอล → ส่งเวลาที่เหลือให้ทั้ง 2 ฝั่ง
          const session = await VideoSession.findOne({ appointmentId });
          io.to(String(appointmentId)).emit('call-timer', buildCallTimer(appointmentId, session));
        }
        socket.to(appointmentId).emit('peer-state-change', { state });
      } catch (err) {
        console.warn('connection-state-change failed: - videoCallSocket.js', err.message);
      }
    });

    // ---------- CALL TIMER ----------
    // อ่านเวลาที่เหลือ (ใช้ซิงก์ตอนเข้าห้อง/เน็ตหลุดแล้วกลับมา)
    socket.on('sync-call-timer', async ({ appointmentId } = {}, ack) => {
      if (typeof ack !== 'function') return;
      try {
        const appointment = await loadAuthorizedAppointment(socket, appointmentId);
        if (!appointment) return ack({ ok: false });
        const session = await VideoSession.findOne({ appointmentId });
        ack({ ok: true, timer: buildCallTimer(appointmentId, session) });
      } catch (err) {
        console.warn('sync-call-timer failed: - videoCallSocket.js', err.message);
        ack({ ok: false });
      }
    });

    // ขยายเวลา — เฉพาะพยาบาลเจ้าของนัด, เมื่อเวลาครบ 00:00 แล้ว, ไม่เกิน MAX_CALL_EXTENSIONS ครั้ง
    socket.on('extend-call', async ({ appointmentId } = {}, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      try {
        const appointment = await loadAuthorizedAppointment(socket, appointmentId);
        if (!appointment || socket.user.role !== 'nurse') {
          return reply({ ok: false, message: 'คุณไม่มีสิทธิ์ขยายเวลาการปรึกษานี้' });
        }

        const session = await VideoSession.findOne({ appointmentId });
        const endsAt = getCallEndsAt(session);
        if (!endsAt || session.state === 'CALL_ENDED') {
          return reply({ ok: false, message: 'การปรึกษายังไม่เริ่มหรือจบไปแล้ว' });
        }
        const count = session.extensionCount || 0;
        const fail = (message) => reply({ ok: false, message, timer: buildCallTimer(appointmentId, session) });
        if (count >= MAX_CALL_EXTENSIONS) return fail('ขยายเวลาครบจำนวนครั้งที่กำหนดแล้ว');
        if (endsAt.getTime() > Date.now()) return fail('ขยายเวลาได้เมื่อครบเวลาแล้วเท่านั้น');

        // ได้เวลาเต็ม 5 นาทีนับจากตอนกด; เงื่อนไข extensionCount กันกดซ้ำพร้อมกันแล้วเสียสิทธิ์ 2 ครั้ง
        const updated = await VideoSession.findOneAndUpdate(
          {
            appointmentId,
            state: { $ne: 'CALL_ENDED' },
            extensionCount: count === 0 ? { $in: [0, null] } : count,
          },
          {
            $set: {
              extendedEndsAt: new Date(Date.now() + CALL_EXTENSION_MINUTES * 60 * 1000),
              extensionCount: count + 1,
            },
          },
          { new: true }
        );
        if (!updated) return fail('ไม่สามารถขยายเวลาได้ กรุณาลองใหม่');

        const timer = buildCallTimer(appointmentId, updated);
        socket.to(String(appointmentId)).emit('call-timer', timer);
        reply({ ok: true, timer });

        await logAudit({
          userId: socket.user.userId,
          userName: socket.user.role,
          action: `Extended Video Session for Appointment ${appointmentId} (${timer.extensionCount}/${MAX_CALL_EXTENSIONS})`,
          targetType: 'videosession',
          targetId: updated._id.toString(),
          result: 'Success',
          ipAddress: socket.handshake.address,
        });
      } catch (err) {
        console.warn('extend-call failed: - videoCallSocket.js', err.message);
        reply({ ok: false, message: 'ไม่สามารถขยายเวลาได้ กรุณาลองใหม่' });
      }
    });

    // ---------- END CALL ----------
    // ack: { ok, completed, waitingForPeer }
    //  - completed: ทั้งสองฝั่งวางสายแล้ว การปรึกษาสิ้นสุด
    //  - waitingForPeer: เคยคุยกันแล้วแต่วางสายฝั่งเดียว ยังกลับเข้าห้องได้
    socket.on('end-call', async ({ appointmentId, consultationNote, wasConnected } = {}, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      try {
        const appointment = await loadAuthorizedAppointment(socket, appointmentId);
        if (!appointment) {
          socket.emit('error', { message: 'คุณไม่มีสิทธิ์จบการปรึกษานี้' });
          return reply({ ok: false, completed: false });
        }

        const { happened, completed } = await recordHangUp({
          appointmentId,
          role: socket.user.role,
          consultationNote,
          wasConnected,
        });
        const room = String(appointmentId);
        socket.currentAppointmentId = null;

        if (completed) {
          io.to(room).emit('call-ended', { appointmentId: room, by: socket.user.role });
          io.socketsLeave(room);
        } else if (happened) {
          // ยังอยู่ใน room เพื่อรับ call-ended เมื่ออีกฝั่งวางสายตาม
          socket.to(room).emit('peer-hung-up', { appointmentId: room, role: socket.user.role });
        } else {
          socket.leave(room);
        }
        reply({ ok: true, completed, waitingForPeer: happened && !completed });
      } catch (err) {
        socket.emit('error', { message: 'เกิดข้อผิดพลาดในการจบการปรึกษา' });
        reply({ ok: false, completed: false });
      }
    });

    // ออกจากหน้าวิดีโอคอลโดยไม่ได้กดวางสาย (เปลี่ยนหน้า) — ไม่นับเป็นการวางสาย แค่ไม่อยู่ในห้องแล้ว
    socket.on('leave-room', ({ appointmentId } = {}) => {
      if (!appointmentId) return;
      const room = String(appointmentId);
      socket.leave(room);
      if (String(socket.currentAppointmentId) === room) {
        socket.currentAppointmentId = null;
        socket.to(room).emit('peer-disconnected', { role: socket.user.role });
      }
    });

    // ---------- CLOSE CONSULTATION (พยาบาล: ผู้ป่วยไม่กลับมา) ----------
    socket.on('close-consultation', async ({ appointmentId, consultationNote } = {}, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      try {
        const appointment = await loadAuthorizedAppointment(socket, appointmentId);
        if (!appointment || socket.user.role !== 'nurse') {
          return reply({ ok: false, message: 'คุณไม่มีสิทธิ์จบการปรึกษานี้' });
        }

        const room = String(appointmentId);
        const patientInRoom = [...io.sockets.sockets.values()].some(
          (s) => s.user?.role === 'patient' && String(s.currentAppointmentId) === room
        );
        if (patientInRoom) {
          return reply({ ok: false, message: 'ผู้ป่วยยังอยู่ในห้อง จึงยังปิดการปรึกษาไม่ได้' });
        }

        const { session, error } = await closeByNurse({ appointmentId, consultationNote });
        if (error) return reply({ ok: false, message: error });

        io.to(room).emit('call-ended', { appointmentId: room, by: 'nurse' });
        io.socketsLeave(room);
        socket.currentAppointmentId = null;
        reply({ ok: true });

        await logAudit({
          userId: socket.user.userId,
          userName: socket.user.role,
          action: `Closed consultation without patient for Appointment ${room}`,
          targetType: 'videosession',
          targetId: session._id.toString(),
          result: 'Success',
          ipAddress: socket.handshake.address,
        });
      } catch (err) {
        console.warn('close-consultation failed: - videoCallSocket.js', err.message);
        reply({ ok: false, message: 'ปิดการปรึกษาไม่สำเร็จ กรุณาลองใหม่' });
      }
    });

    // ---------- REAL-TIME CHAT ----------
    // แยกไปอยู่ chatHandlers.js (ตรวจสิทธิ์ก่อน join/ส่ง, Consent, rate limit, typing, read receipt)
    registerChatHandlers(io, socket);

    // ---------- DISCONNECT ----------
    socket.on('disconnect', async () => {
      console.log(`🔌 Socket disconnected: ${socket.id} - videoCallSocket.js:93`);

      if (socket.currentAppointmentId) {
        // แจ้ง Peer อีกฝั่งว่าหลุดการเชื่อมต่อ (ไม่ปิด Session ทันที — รอ Reconnect ตาม state RECONNECTING)
        // ไม่เขียนทับ session ที่จบไปแล้ว (เดิมตอน socket หลุดหลังจบสาย state จะถูกเปลี่ยนจาก CALL_ENDED เป็น DISCONNECTED)
        await VideoSession.findOneAndUpdate(
          { appointmentId: socket.currentAppointmentId, state: { $ne: 'CALL_ENDED' } },
          { $set: { state: 'DISCONNECTED' } }
        );
        socket.to(socket.currentAppointmentId).emit('peer-disconnected', { role: socket.user.role });
      }
    });
  });
}

export default initVideoCallSocket;