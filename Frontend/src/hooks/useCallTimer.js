import { useState, useEffect } from 'react';

/** useCallTimer — เดินนาฬิกาจาก snapshot ของ Backend (ไม่รีเซ็ตเมื่อ Refresh) */
export function useCallTimer(snapshot) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);

  if (!snapshot) return null;
  const passed = Math.max(0, now - snapshot.receivedAt);
  const down = (ms) => (ms == null ? null : Math.max(0, ms - passed));
  const party = (p) => ({
    ...p,
    droppedForMs: p.droppedForMs == null ? null : p.droppedForMs + passed,
    graceRemainingMs: down(p.graceRemainingMs),
  });
  const autoEnd = snapshot.autoEnd && { ...snapshot.autoEnd, remainingMs: down(snapshot.autoEnd.remainingMs) };
  return { ...snapshot, autoEnd, remainingMs: down(snapshot.remainingMs), patient: party(snapshot.patient), nurse: party(snapshot.nurse) };
}

export default useCallTimer;
