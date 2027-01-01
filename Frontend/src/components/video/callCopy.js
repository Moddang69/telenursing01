// ข้อความแยกตามบทบาท และการเลือกสถานะหน้าจอของ "คู่สนทนา"
export const AUTO_RECONNECT_MS = 30000;

export const mmss = (ms) => {
  const s = Math.ceil((ms || 0) / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

const COPY = {
  patient: {
    waiting: 'กำลังรอพยาบาลเข้าห้อง กรุณารอสักครู่',
    grace: () => 'พยาบาลกำลังเชื่อมต่อกลับ กรุณารอสักครู่',
    graceOver: 'พยาบาลจะติดต่อกลับผ่านแชทหรือโทรศัพท์โดยเร็ว',
    paused: 'พยาบาลออกจากห้องชั่วคราว',
  },
  nurse: {
    waiting: 'รอผู้ป่วยเข้าร่วมสาย',
    grace: (ms) => `ผู้ป่วยสัญญาณหลุด กำลังรอเชื่อมต่อใหม่ (เหลือ ${mmss(ms)})`,
    graceOver: 'หมดเวลารอผู้ป่วยแล้ว กรุณาเลือกวิธีดำเนินการต่อ',
    paused: 'ผู้ป่วยกดออกจากสายแล้ว',
  },
};

export function peerView({ role, live, remote, offlineMs }) {
  if (offlineMs != null) {
    return offlineMs < AUTO_RECONNECT_MS
      ? { kind: 'auto', title: 'กำลังเชื่อมต่อใหม่อัตโนมัติ...' }
      : {
        kind: 'selfDown',
        // ออฟไลน์อยู่จึงประมาณเวลาในเครื่อง — การปิดห้องจริงตัดสินที่ Backend
        title: role === 'patient' && live?.everConnected
          ? `การเชื่อมต่อขาดหาย กลับเข้าห้องเดิมได้ภายใน 5 นาที (เหลือประมาณ ${mmss(Math.max(0, 5 * 60000 - offlineMs))})`
          : 'สัญญาณของคุณขัดข้อง กรุณาตรวจสอบอินเทอร์เน็ต ระบบจะกลับเข้าห้องให้เอง',
      };
  }
  if (!live) return { kind: 'joining', title: 'กำลังเข้าห้อง...' };
  const copy = COPY[role];
  const peer = live[role === 'nurse' ? 'patient' : 'nurse'];
  if (peer.state === 'DROPPED') {
    if (peer.droppedForMs < AUTO_RECONNECT_MS) return { kind: 'auto', title: 'กำลังเชื่อมต่อใหม่อัตโนมัติ...' };
    return peer.graceRemainingMs > 0
      ? { kind: 'grace', title: copy.grace(peer.graceRemainingMs) }
      : { kind: 'graceOver', title: copy.graceOver };
  }
  if (peer.state === 'LEFT' && live.everConnected) return { kind: 'paused', title: copy.paused };
  if (peer.state !== 'IN') return { kind: 'waiting', title: copy.waiting };
  if (!remote.joined) return { kind: 'connecting', title: 'กำลังเชื่อมต่อภาพและเสียง...' };
  if (!remote.video && !remote.audio) return { kind: 'bothOff', title: 'คู่สนทนาปิดกล้องและไมค์ชั่วคราว' };
  if (!remote.video) return { kind: 'camOff', title: 'คู่สนทนาปิดกล้องอยู่ (ยังได้ยินเสียงปกติ)' };
  return { kind: 'live', title: 'เชื่อมต่อสำเร็จ' };
}

export const AUTO_END_LABEL = {
  NURSE_ABSENT: 'พยาบาลไม่เข้าห้องตามเวลา',
  NURSE_DISCONNECTED: 'พยาบาลออกจากห้องและไม่กลับภายใน 5 นาที',
  PATIENT_ABSENT: 'ผู้ป่วยไม่เข้าห้องภายในเวลาที่กำหนด',
  PATIENT_DISCONNECTED: 'ผู้ป่วยออกจากห้องหรือหลุด และไม่กลับภายใน 5 นาที',
  PATIENT_LEFT_EARLY: 'ผู้ป่วยออกจากห้องก่อนเริ่มปรึกษา และไม่กลับภายใน 5 นาที',
};
export const isAutoEnded = (live) => !!AUTO_END_LABEL[live?.endReason];

/** ข้อความนับถอยหลังก่อนระบบปิดห้อง (เวลาจาก Backend) */
export function autoEndText(role, autoEnd) {
  if (!autoEnd || autoEnd.remainingMs > 20 * 60000) return '';
  const time = mmss(autoEnd.remainingMs);
  if (['PATIENT_DISCONNECTED', 'PATIENT_LEFT_EARLY'].includes(autoEnd.reason)) {
    if (!autoEnd.left && autoEnd.remainingMs > 4.5 * 60000) return ''; // 30 วินาทีแรกยังไม่แจ้งว่าหลุด
    if (role === 'nurse') return `หากผู้ป่วยไม่กลับมา ระบบจะปิดห้องใน ${time}`;
    return autoEnd.left ? `กรุณากลับเข้าห้องภายใน ${time}` : `การเชื่อมต่อขาดหาย กรุณากลับเข้าห้องภายใน ${time}`;
  }
  if (autoEnd.reason === 'PATIENT_ABSENT') return role === 'nurse' ? `หากผู้ป่วยไม่เข้าห้อง ระบบจะปิดห้องใน ${time}` : '';
  if (role === 'nurse') return `กรุณากลับเข้าห้องภายใน ${time} ก่อนระบบปิดห้อง`;
  return autoEnd.reason === 'NURSE_DISCONNECTED' ? `หากพยาบาลไม่กลับมา ระบบจะปิดห้องใน ${time}` : `หากพยาบาลไม่เข้าห้อง ระบบจะปิดห้องใน ${time}`;
}
