import { useState, useEffect, useCallback } from 'react';
import videoCallService from '../services/videoCallService.js';

const SYNC_INTERVAL_MS = 10000;

/**
 * useCallTimer — เวลาคงเหลือของวิดีโอคอล (Backend เป็นผู้กำหนดเวลา ทั้ง 2 ฝั่งจึงเห็นตรงกัน)
 * remainingSeconds = null หมายถึงยังไม่เริ่มนับ (2 ฝั่งยังไม่เคยเชื่อมต่อกัน)
 */
export function useCallTimer({ appointmentId, active, connected }) {
  const [snapshot, setSnapshot] = useState(null); // { deadline, extensionCount, maxExtensions, ... }
  const [now, setNow] = useState(Date.now());
  const [extending, setExtending] = useState(false);
  const [extendError, setExtendError] = useState('');

  const apply = useCallback((timer) => {
    if (!timer || String(timer.appointmentId) !== String(appointmentId)) return;
    const current = Date.now();
    setNow(current);
    setSnapshot({ ...timer, deadline: timer.remainingMs == null ? null : current + timer.remainingMs });
  }, [appointmentId]);

  useEffect(() => {
    setSnapshot(null);
    setExtendError('');
  }, [appointmentId]);

  useEffect(() => {
    if (!appointmentId || !active) return undefined;
    const unsubscribe = videoCallService.subscribeCallTimer(apply);
    const sync = () => videoCallService.syncCallTimer(appointmentId).then((res) => apply(res?.timer));
    sync();
    const syncId = setInterval(sync, SYNC_INTERVAL_MS);
    const tickId = setInterval(() => setNow(Date.now()), 500);
    return () => {
      unsubscribe();
      clearInterval(syncId);
      clearInterval(tickId);
    };
  }, [appointmentId, active, connected, apply]);

  const extend = useCallback(async () => {
    setExtending(true);
    setExtendError('');
    const res = await videoCallService.extendCall(appointmentId);
    apply(res?.timer);
    if (!res?.ok) setExtendError(res?.message || 'ไม่สามารถขยายเวลาได้ กรุณาลองใหม่');
    setExtending(false);
  }, [appointmentId, apply]);

  const remainingSeconds =
    active && snapshot?.deadline != null ? Math.max(0, Math.ceil((snapshot.deadline - now) / 1000)) : null;

  return {
    remainingSeconds,
    extensionCount: snapshot?.extensionCount || 0,
    maxExtensions: snapshot?.maxExtensions || 0,
    extensionMinutes: snapshot?.extensionMinutes || 5,
    extend,
    extending,
    extendError,
  };
}

export default useCallTimer;
