import React, { useState } from 'react';
import { Clock, VideoOff, MicOff, WifiLow, RefreshCw, LogOut, MessageCircle, User } from 'lucide-react';
import { mmss, autoEndText } from './callCopy.js';
import './CallStatus.css';

const ICONS = { joining: RefreshCw, connecting: RefreshCw, auto: RefreshCw, selfDown: WifiLow, grace: RefreshCw, graceOver: Clock, waiting: Clock, paused: LogOut, camOff: VideoOff, bothOff: VideoOff };

export function AutoEndNotice({ role, live }) {
  const text = autoEndText(role, live?.autoEnd);
  return text ? <p className="call-autoend" role="timer">{text}</p> : null;
}

/** การ์ดทับภาพคู่สนทนา — ไม่ปล่อยให้จอดำโดยไม่บอกสาเหตุ */
export function PeerCover({ view, live, role, speaking, onChat, children }) {
  if (view.kind === 'live') return null;
  const Icon = ICONS[view.kind];
  const media = view.kind === 'camOff' || view.kind === 'bothOff';
  const spin = ['joining', 'connecting', 'auto', 'grace'].includes(view.kind);
  return (
    <div className={`call-cover call-cover-${view.kind}`}>
      <div className={`call-avatar ${view.kind === 'waiting' ? 'pulse' : ''} ${speaking ? 'speaking' : ''}`} aria-hidden="true">
        <User size={44} />
      </div>
      <p className="call-cover-title">
        <Icon size={22} className={spin ? 'spin' : ''} aria-hidden="true" />
        {view.kind === 'bothOff' && <MicOff size={22} aria-hidden="true" />}
        <span>{view.title}</span>
      </p>
      <AutoEndNotice role={role} live={live} />
      {view.kind === 'grace' && role === 'patient' && !live.autoEnd && (
        <p className="call-cover-clock" role="timer">{mmss(live.nurse.graceRemainingMs)}</p>
      )}
      {(media || ['waiting', 'grace', 'paused'].includes(view.kind)) && (
        <button type="button" className="btn-secondary" onClick={onChat}>
          <MessageCircle size={20} aria-hidden="true" /> เปิดแชท
        </button>
      )}
      {children}
    </div>
  );
}

export function NetworkBanner({ net, reconnecting, cameraOn, onAudioOnly }) {
  const mine = net.local || reconnecting;
  if (!mine && !net.remote) return null;
  return (
    <div className="call-net" role="status">
      <WifiLow size={20} aria-hidden="true" />
      <span>{mine ? 'เน็ตของคุณไม่เสถียร ภาพหรือเสียงอาจกระตุก' : 'เน็ตของคู่สนทนาไม่เสถียร ภาพหรือเสียงอาจกระตุก'}</span>
      {cameraOn && <button type="button" onClick={onAudioOnly}>ปิดกล้องชั่วคราวเพื่อรักษาเสียง</button>}
    </div>
  );
}

export function MutedHint({ show, onUnmute }) {
  if (!show) return null;
  return (
    <button type="button" className="call-muted-hint" role="alert" onClick={onUnmute}>
      <MicOff size={20} aria-hidden="true" /> ไมค์ของคุณปิดอยู่ กดเพื่อเปิดเสียง
    </button>
  );
}

/** ประกาศสถานะให้โปรแกรมอ่านหน้าจอ (ไม่อ่านเวลานับถอยหลังซ้ำทุกวินาที) */
export function Announcer({ view, remote }) {
  const text = view.kind === 'grace' ? 'สัญญาณหลุด กำลังรอเชื่อมต่อใหม่' : view.title;
  return (
    <div className="sr-announce" aria-live="polite">
      {text}{view.kind === 'live' && !remote.audio ? ' คู่สนทนาปิดไมค์' : ''}
    </div>
  );
}

/** ตัวเลือกพยาบาลเมื่อผู้ป่วยกลับเข้าห้องไม่ได้แล้ว และปุ่มแจ้งผู้ดูแล */
export function NurseFollowUp({ view, live, phone, session, onChat, onEnd }) {
  const [message, setMessage] = useState('');
  const patient = live.patient;
  const away = view.kind === 'graceOver' || view.kind === 'grace' || view.kind === 'paused';
  if (!away) return null;
  const timeUp = live.remainingMs === 0;
  const locked = timeUp && live.extensionCount >= live.maxExtensions;
  const run = async (promise, ok) => {
    const res = await promise;
    setMessage(res.ok ? ok(res) : res.message);
  };
  return (
    <div className="call-followup">
      {locked && <p>ครบเวลาและต่อเวลาครบแล้ว ผู้ป่วยกลับเข้าห้องนี้ไม่ได้ กรุณาติดต่อผ่านแชทหรือโทรศัพท์ หรือจบการปรึกษาแล้วนัดหมายใหม่</p>}
      {timeUp && !locked && <p>ครบเวลาแล้ว กดต่อเวลา +5 นาที เพื่อให้ผู้ป่วยกลับเข้าห้องได้</p>}
      {locked && (
        <>
          <button type="button" className="btn-secondary" onClick={onChat}>สลับไปติดตามผ่านแชท</button>
          {phone && <a className="btn-secondary" href={`tel:${phone}`}>โทรหาผู้ป่วย</a>}
          <button type="button" className="btn-danger" onClick={onEnd}>จบการปรึกษา</button>
        </>
      )}
      <button type="button" className="btn-secondary" onClick={() => run(session.notifyCaregiver(), (r) => (r.notified ? 'แจ้งเตือนผู้ดูแลแล้ว' : 'ไม่มีผู้ดูแลที่แจ้งได้ หรือแจ้งไปแล้ว'))}>แจ้งเตือนผู้ดูแล</button>
      {message && <p role="status">{message}</p>}
    </div>
  );
}
