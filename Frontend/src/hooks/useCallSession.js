import { useState, useEffect, useRef, useCallback } from 'react';
import { connectSocket, getSocket } from '../config/socketClient.js';
import videoCallService from '../services/videoCallService.js';

const SYNC_MS = 5000;

/**
 * useCallSession — สถานะห้องปรึกษาจาก Backend (Single Source of Truth)
 * phase: joining | joined | inUse | takenOver | left | refused
 */
export function useCallSession(appointmentId) {
  const [snapshot, setSnapshot] = useState(null); // มี receivedAt ใช้เดินนาฬิกาในเครื่อง
  const [phase, setPhase] = useState('joining');
  const [error, setError] = useState('');
  const [offlineSince, setOfflineSince] = useState(null);
  const deviceId = useRef(`${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`).current;
  const wantRef = useRef(false); // ต้องการอยู่ในห้อง (ใช้ตอน socket ต่อใหม่)
  const revRef = useRef(-1);
  const rtcRef = useRef(false); // สื่อ Agora ต่ออยู่ (ส่งให้ Backend ตรวจให้ตรงกัน)

  const apply = useCallback((snap) => {
    if (!snap || snap.appointmentId !== String(appointmentId) || snap.rev < revRef.current) return;
    revRef.current = snap.rev;
    setSnapshot({ ...snap, receivedAt: Date.now() });
  }, [appointmentId]);

  const send = useCallback(async (event, extra) => {
    const res = await videoCallService.callEmit(event, { appointmentId, ...extra });
    apply(res.snapshot);
    return res;
  }, [appointmentId, apply]);

  const join = useCallback(async (takeover = false) => {
    if (!appointmentId) return;
    wantRef.current = true;
    setError('');
    try {
      await videoCallService.createOrGetSession(appointmentId);
    } catch (e) {
      setError(e?.message || 'ไม่สามารถเข้าห้องได้ กรุณาลองใหม่');
    }
    if (!wantRef.current) return;
    const res = await send('call:join', { deviceId, takeover });
    if (!wantRef.current || ['OFFLINE', 'TIMEOUT', 'NO_SESSION', 'BUSY'].includes(res.code)) return; // รอรอบ sync/socket ต่อแล้วลองใหม่
    if (res.ok) { setPhase('joined'); return; }
    wantRef.current = false;
    if (res.code === 'IN_USE') { setPhase('inUse'); return; }
    if (res.code === 'ENDED') await send('call:peek');
    setError(res.message);
    setPhase('refused');
  }, [appointmentId, deviceId, send]);

  useEffect(() => {
    if (!appointmentId) return undefined;
    const socket = getSocket() || connectSocket();
    if (!socket) return undefined;
    revRef.current = -1;
    setSnapshot(null);
    setPhase('joining');

    const onConnect = () => { setOfflineSince(null); if (wantRef.current) join(); };
    const onDisconnect = () => setOfflineSince(Date.now());
    const onTaken = (e) => {
      if (e.appointmentId !== String(appointmentId)) return;
      wantRef.current = false;
      setPhase('takenOver');
    };
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('call:state', apply);
    socket.on('call:taken-over', onTaken);
    wantRef.current = true;
    if (socket.connected) join();

    // เผื่อพลาด event และใช้ลองเข้าห้องใหม่เมื่อคำสั่งแรกไม่ได้คำตอบ
    const sync = setInterval(async () => {
      if (!wantRef.current || !socket.connected) return;
      const res = await send('call:sync', { rtcConnected: rtcRef.current });
      if (res.code === 'NOT_JOINED' && wantRef.current) join();
      if (res.code === 'FORBIDDEN') { // สิทธิ์ถูกถอนระหว่างอยู่ในห้อง
        wantRef.current = false;
        setError(res.message);
        setPhase('refused');
      }
    }, SYNC_MS);

    return () => {
      clearInterval(sync);
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('call:state', apply);
      socket.off('call:taken-over', onTaken);
      // ออกจากหน้าโดยตั้งใจ (เปลี่ยนหน้าในแอป) = กดออกชั่วคราว; ปิดแท็บ/Refresh จะไม่ผ่านตรงนี้
      if (wantRef.current && socket.connected) socket.emit('call:intent-leave', { appointmentId });
      wantRef.current = false;
    };
  }, [appointmentId, apply, join, send]);

  // แจ้ง Backend ก่อน แล้วค่อยให้ Agora ออกจากห้อง (เมื่อ phase เปลี่ยนเป็น left)
  const leave = useCallback(async () => {
    wantRef.current = false;
    await send('call:intent-leave');
    setPhase('left');
  }, [send]);

  const rejoin = useCallback((takeover) => {
    setPhase('joining');
    join(takeover === true);
  }, [join]);

  return {
    snapshot, phase, error, offlineSince, join: rejoin, leave, rtcRef,
    reportConnected: useCallback(() => send('call:connected'), [send]),
    reportLost: useCallback(() => send('call:media-lost'), [send]),
    extend: useCallback(() => send('call:extend'), [send]),
    notifyCaregiver: useCallback(() => send('call:notify-caregiver'), [send]),
    end: useCallback(async (consultationNote) => {
      const res = await send('call:end-session', { consultationNote });
      if (res.ok) wantRef.current = false;
      return res;
    }, [send]),
  };
}

export default useCallSession;
