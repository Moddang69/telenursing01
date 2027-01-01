/**
 * callHandlers.js — Socket events ของห้องปรึกษา (ตรวจสิทธิ์ทุกคำสั่ง)
 * Client → call:peek, call:join, call:sync, call:connected, call:media-lost, call:intent-leave,
 *          call:extend, call:notify-caregiver, call:end-session
 * Server → call:state, call:taken-over
 */
import { Appointment, VideoSession } from '../models/index.js';
import * as calls from '../services/callSession.service.js';
import { callSide } from '../services/callAccess.service.js';
import { notifyCallAttention } from '../services/notification.service.js';

const room = (id) => `call-${id}`;

export function broadcastState(io, session) {
  io?.to(room(session.appointmentId)).emit('call:state', calls.snapshot(session));
}

async function assertMember(socket, appointmentId) {
  const a = appointmentId && (await Appointment.findById(appointmentId).select('patientId nurseId'));
  const side = a && (await callSide(socket.user, a));
  if (!side) throw new calls.CallError('FORBIDDEN', 'คุณไม่มีสิทธิ์เข้าร่วมการปรึกษานี้');
  socket.callSide = side;
}

export function registerCallHandlers(io, socket) {
  const isSocketAlive = (id) => io.sockets.sockets.has(id);
  let queue = Promise.resolve(); // ทำคำสั่งของ socket เดียวกันตามลำดับ (leave ต้องไม่แซง join)

  const on = (event, { nurseOnly = false } = {}, handler) => {
    socket.on(event, (payload = {}, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      queue = queue.then(async () => {
        try {
          const appointmentId = String(payload?.appointmentId || '');
          try {
            await assertMember(socket, appointmentId);
          } catch (err) {
            // สิทธิ์ถูกถอนระหว่างอยู่ในห้อง → นำออกจากห้อง
            if (err.code === 'FORBIDDEN' && socket.calls.has(appointmentId)) {
              const out = await calls.intentLeave(appointmentId, me());
              socket.calls.delete(appointmentId);
              socket.leave(room(appointmentId));
              broadcastState(io, out.session);
            }
            throw err;
          }
          if (nurseOnly && socket.user.role !== 'nurse') {
            throw new calls.CallError('FORBIDDEN', 'เฉพาะพยาบาลเจ้าของนัดเท่านั้น');
          }
          reply({ ok: true, ...(await handler(appointmentId, payload)) });
        } catch (err) {
          if (!err.code) console.warn(`${event} failed:`, err.message);
          reply({ ok: false, code: err.code || 'ERROR', message: err.code ? err.message : 'ทำรายการไม่สำเร็จ กรุณาลองใหม่' });
        }
      });
    });
  };

  const publish = ({ session }) => {
    broadcastState(io, session);
    return { snapshot: calls.snapshot(session) };
  };
  const record = async (action, out) => {
    await calls.audit(socket.user, action, out.session, socket.handshake.address);
    return publish(out);
  };
  const me = () => ({ role: socket.callSide, actor: socket.user.role, socketId: socket.id, isSocketAlive });

  on('call:peek', {}, async (id) => {
    const s = await VideoSession.findOne({ appointmentId: id });
    const p = s?.presence[socket.callSide];
    return {
      inUseElsewhere: !!p && p.state === 'IN' && p.socketId !== socket.id && isSocketAlive(p.socketId),
      snapshot: s ? calls.snapshot(calls.refresh(s)) : null,
    };
  });

  on('call:join', {}, async (id, { deviceId, takeover }) => {
    const out = await calls.join(id, { ...me(), deviceId: String(deviceId || socket.id), takeover: !!takeover });
    if (out.result.replaced) {
      const old = io.sockets.sockets.get(out.result.replaced);
      old?.leave(room(id));
      old?.calls?.delete(id);
      old?.emit('call:taken-over', { appointmentId: id });
    }
    socket.join(room(id));
    socket.calls.add(id);
    return record(`Joined video call as ${socket.user.role}`, out);
  });

  const member = (id) => {
    if (!socket.calls.has(id)) throw new calls.CallError('NOT_JOINED', 'ยังไม่ได้อยู่ในห้อง');
  };

  on('call:sync', {}, async (id, payload) => {
    member(id);
    const out = payload.rtcConnected ? await calls.mediaAlive(id, me()) : await calls.mutate(id, () => {});
    return { snapshot: calls.snapshot(out.session) };
  });
  on('call:connected', {}, async (id) => { member(id); return publish(await calls.connected(id, me())); });
  on('call:media-lost', {}, async (id) => { member(id); return publish(await calls.mediaLost(id, me())); });
  on('call:intent-leave', {}, async (id) => {
    member(id);
    const out = await calls.intentLeave(id, me());
    socket.calls.delete(id);
    const res = await record(`Left video call as ${socket.user.role}`, out);
    socket.leave(room(id));
    return res;
  });

  on('call:extend', { nurseOnly: true }, async (id) => record('Extended video session', await calls.extend(id)));
  on('call:notify-caregiver', { nurseOnly: true }, async (id) => {
    const s = await VideoSession.findOne({ appointmentId: id });
    const p = s?.presence.patient;
    if (!s || s.status === 'ENDED' || !['DROPPED', 'LEFT'].includes(p.state)) {
      throw new calls.CallError('NOT_NEEDED', 'ผู้ป่วยอยู่ในห้องหรือการปรึกษาจบแล้ว');
    }
    const since = p.droppedAt?.getTime() || 'left';
    return { notified: await notifyCallAttention({ patientId: s.patientId, appointmentId: id, since }) };
  });
  on('call:end-session', { nurseOnly: true }, async (id, { consultationNote }) => {
    const note = typeof consultationNote === 'string' ? consultationNote.slice(0, 5000) : undefined;
    return record('Ended video session', await calls.endSession(id, { consultationNote: note }));
  });

  socket.calls = new Set();
  socket.on('disconnect', () => {
    queue = queue.then(async () => {
      for (const id of socket.calls) {
        try {
          broadcastState(io, (await calls.disconnected(id, me())).session);
        } catch (err) {
          console.warn('call disconnect failed:', err.message);
        }
      }
    });
  });
}
