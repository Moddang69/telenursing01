import React from 'react';
import { useCallTimer } from '../../hooks/useCallTimer.js';
import './CallTimer.css';

const WARNING_SECONDS = 5 * 60; // แถบแจ้งเตือน
const URGENT_SECONDS = 60; // ตัวนับเวลาเป็นสีส้ม

/**
 * CallTimer — ตัวนับเวลาคอล + แถบแจ้งเตือน 5 นาทีสุดท้าย + ปุ่มขยายเวลา (เฉพาะพยาบาล)
 * วางเป็น children ของ VideoStage เพื่อให้เห็นในโหมดเต็มจอด้วย
 */
export default function CallTimer({ appointmentId, role, active, connected }) {
  const timer = useCallTimer({ appointmentId, active, connected });
  const { remainingSeconds, extensionCount, maxExtensions } = timer;

  if (remainingSeconds == null) return null;

  const isNurse = role === 'nurse';
  const timeUp = remainingSeconds === 0;
  const extensionsLeft = Math.max(0, maxExtensions - extensionCount);
  const level = timeUp ? 'expired' : remainingSeconds <= URGENT_SECONDS ? 'urgent' : 'normal';
  const time = `${String(Math.floor(remainingSeconds / 60)).padStart(2, '0')}:${String(remainingSeconds % 60).padStart(2, '0')}`;

  return (
    <div className="call-timer">
      <div className={`call-timer-clock call-timer-${level}`} role="timer">
        <span>เวลาคงเหลือ</span> <strong>{time}</strong>
      </div>

      {!timeUp && remainingSeconds <= WARNING_SECONDS && (
        <div className="call-timer-banner" role="status">
          {isNurse ? 'เหลือเวลา 5 นาทีสุดท้าย กรุณาเริ่มสรุปประเด็นสำคัญ' : 'เหลือเวลา 5 นาทีสุดท้ายของการปรึกษา'}
        </div>
      )}

      {timeUp && (
        <div className="call-timer-banner" role="status">
          {isNurse && extensionsLeft === 0
            ? 'ขยายเวลาครบแล้ว กรุณาสรุปและจบการปรึกษา'
            : 'ครบเวลาการปรึกษาแล้ว'}
        </div>
      )}

      {timeUp && isNurse && extensionsLeft > 0 && (
        <button type="button" className="call-timer-extend" onClick={timer.extend} disabled={timer.extending}>
          {`ขยายเวลา +${timer.extensionMinutes} นาที (เหลือ ${extensionsLeft} ครั้ง)`}
        </button>
      )}

      {timeUp && isNurse && timer.extendError && (
        <div className="call-timer-banner" role="alert">{timer.extendError}</div>
      )}
    </div>
  );
}
