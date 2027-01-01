import React, { useEffect, useRef, useState } from 'react';
import { PhoneOff, ShieldCheck, MonitorSmartphone } from 'lucide-react';
import { AUTO_END_LABEL } from './callCopy.js';
import { requestDeviceStream, stopStream, deviceHint } from '../../utils/deviceCheck.js';
import './CallStatus.css';

export function PrivacyNotice() {
  return (
    <div className="call-privacy">
      <h2><ShieldCheck size={20} aria-hidden="true" /> ความเป็นส่วนตัว (PDPA)</h2>
      <p>ระบบ<strong>ไม่บันทึกภาพหรือเสียง</strong>ของการปรึกษา มีการบันทึกเวลาเข้า ออก หรือหลุดจากห้อง เพื่อตรวจสอบย้อนหลัง</p>
      <p>เมื่อกดปิดไมค์ เสียงจะไม่ถูกส่งออก แต่เครื่องของท่านยังตรวจระดับเสียง<strong>ภายในเครื่อง</strong>เพื่อเตือนเมื่อท่านพูด ไฟรูปไมค์บนแท็บเบราว์เซอร์จึงยังติดอยู่</p>
    </div>
  );
}

/** หน้าที่แทนวิดีโอ: ออกชั่วคราว / ใช้งานจากเครื่องอื่น / เข้าห้องไม่ได้ */
export function CallAway({ phase, message, onRejoin, homeLabel, onHome, children }) {
  const title = { left: 'ท่านออกจากห้องชั่วคราว', inUse: 'ท่านเปิดห้องนี้อยู่ที่อื่น', takenOver: 'ย้ายการสนทนาไปอีกเครื่องแล้ว', refused: 'ยังเข้าห้องไม่ได้' }[phase];
  const Icon = phase === 'left' || phase === 'refused' ? PhoneOff : MonitorSmartphone;
  return (
    <div className="state-page call-away" aria-live="polite">
      <Icon size={48} aria-hidden="true" />
      <h1>{title}</h1>
      {phase === 'left' && <p>การปรึกษายังไม่จบ ท่านกลับเข้าห้องเดิมได้</p>}
      {phase === 'refused' && <p>{message}</p>}
      {phase !== 'refused' && (
        <button type="button" className="btn-primary btn-large" onClick={() => onRejoin(phase !== 'left')}>
          {phase === 'left' ? 'กลับเข้าห้อง' : 'สลับมาใช้เครื่องนี้'}
        </button>
      )}
      <button type="button" className="btn-secondary" onClick={onHome}>{homeLabel}</button>
      {children}
    </div>
  );
}

/** ตรวจกล้อง/ไมค์ก่อนเข้าห้อง (ฝั่งพยาบาล — ผู้ป่วยใช้ PreConsultCheckPage) */
export function PreCallGate({ onEnter }) {
  const videoRef = useRef(null);
  const [status, setStatus] = useState('กำลังตรวจสอบกล้องและไมโครโฟน...');
  useEffect(() => {
    let dead = false;
    const streams = [];
    (async () => {
      const problems = [];
      for (const kind of ['video', 'audio']) {
        try {
          const stream = await requestDeviceStream(kind);
          if (dead) { stopStream(stream); return; }
          streams.push(stream);
          if (kind === 'video' && videoRef.current) videoRef.current.srcObject = stream;
        } catch (e) {
          problems.push(deviceHint(kind, e.code));
        }
      }
      if (!dead) setStatus(problems.join(' ') || 'กล้องและไมโครโฟนพร้อมใช้งาน');
    })();
    return () => { dead = true; streams.forEach(stopStream); };
  }, []);
  return (
    <div className="state-page call-gate">
      <h1>ตรวจอุปกรณ์ก่อนเข้าห้อง</h1>
      <video ref={videoRef} autoPlay muted playsInline aria-label="ภาพตัวอย่างจากกล้องของท่าน" />
      <p role="status">{status}</p>
      <PrivacyNotice />
      <button type="button" className="btn-primary btn-large" onClick={onEnter}>เข้าห้อง</button>
    </div>
  );
}

/** หน้าสรุปเมื่อระบบปิดห้องอัตโนมัติ (ไม่มีแบบประเมิน) */
export function CallNotServed({ reason, role, homeLabel, onHome, children }) {
  return (
    <div className="state-page call-away" role="alert">
      <PhoneOff size={48} aria-hidden="true" />
      <h1>{reason === 'PATIENT_DISCONNECTED' ? 'ห้องปิดแล้ว รอพยาบาลยืนยันผล' : 'การให้คำปรึกษาไม่สำเร็จ'}</h1>
      <p>ระบบปิดห้องอัตโนมัติ</p>
      <p><strong>{AUTO_END_LABEL[reason]}</strong></p>
      <p>{reason === 'PATIENT_DISCONNECTED' ? 'พยาบาลจะตรวจสอบและแจ้งผลการปรึกษาให้ทราบ'
        : role === 'nurse' ? 'นัดหมายนี้ไม่นับเป็นการปรึกษาที่เสร็จสิ้น กรุณาประสานงานนัดหมายใหม่กับผู้ป่วย' : 'กรุณาติดต่อโรงพยาบาลเพื่อประสานงานนัดหมายใหม่'}</p>
      {children}
      <button type="button" className="btn-primary btn-large" onClick={onHome}>{homeLabel}</button>
    </div>
  );
}
