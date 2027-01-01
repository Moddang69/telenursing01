import React, { useState } from 'react';
import { mmss } from './callCopy.js';
import './CallTimer.css';

/** CallTimer — เวลาคงเหลือ + แถบเตือน 5 นาที (ส้ม) / 1 นาที (แดง) + ปุ่ม +5 นาที (เฉพาะพยาบาล) */
export default function CallTimer({ live, role, onExtend }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (!live || live.remainingMs == null) return null;

  const { remainingMs, extensionCount, maxExtensions, extensionMinutes } = live;
  const left = maxExtensions - extensionCount;
  const soon = remainingMs <= 5 * 60000;
  const level = remainingMs === 0 ? 'expired' : remainingMs <= 60000 ? 'urgent' : soon ? 'soon' : 'normal';
  const extend = async () => {
    setBusy(true);
    const res = await onExtend();
    setError(res.ok ? '' : res.message);
    setBusy(false);
  };

  return (
    <div className="call-timer">
      <div className="call-timer-clock" role="timer"><span>เวลาคงเหลือ</span> <strong>{mmss(remainingMs)}</strong></div>
      {soon && (
        <div className={`call-timer-banner call-timer-${level}`} role="status">
          {level === 'expired' ? 'ครบเวลาการปรึกษาแล้ว' : level === 'urgent' ? 'เหลือเวลาไม่ถึง 1 นาที' : 'เหลือเวลา 5 นาทีสุดท้าย'}
        </div>
      )}
      {role === 'nurse' && soon && left > 0 && (
        <button type="button" className="call-timer-extend" onClick={extend} disabled={busy}>
          {`+${extensionMinutes} นาที (เหลือ ${left} ครั้ง)`}
        </button>
      )}
      {error && <div className="call-timer-banner" role="alert">{error}</div>}
    </div>
  );
}
