import React, { useState } from 'react';
import { CalendarClock, Check } from 'lucide-react';
import { appointmentService } from '../../services/appointmentService.js';
import { useNotification } from '../../context/NotificationContext.jsx';
import ConfirmDialog from '../common/ConfirmDialog.jsx';
import '../patient/RescheduleRequest.css';

/** แจ้งพยาบาลว่าผู้ป่วยขอเลื่อนนัด + ปุ่ม "รับทราบ" (ปิดคำขอและแจ้งผู้ป่วย) — พยาบาลยกเลิก/นัดใหม่เองตามขั้นตอนเดิม */
export default function RescheduleNotice({ apt, onHandled }) {
  const { showToast } = useNotification();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const rr = apt.rescheduleRequest;
  if (rr?.status !== 'PENDING') return null;

  const submit = async () => {
    setBusy(true);
    try {
      await appointmentService.handleRescheduleRequest(apt.id, note.trim(), apt.patientId);
      showToast('รับทราบคำขอเลื่อนนัดแล้ว', 'success'); setOpen(false); setNote(''); onHandled?.();
    } catch (err) { showToast(err?.message || 'ดำเนินการไม่สำเร็จ', 'error'); }
    finally { setBusy(false); }
  };

  return (
    <div className="resched-box" role="status">
      <p className="resched-line"><CalendarClock size={18} aria-hidden="true" /> ผู้ป่วยขอเลื่อนนัด</p>
      <p className="list-row-sub">เหตุผล: {rr.reason}{rr.preferredNote ? ` · สะดวก: ${rr.preferredNote}` : ''}</p>
      <button type="button" className="btn-primary" onClick={() => setOpen(true)}><Check size={18} aria-hidden="true" />รับทราบคำขอ</button>
      {open && (
        <ConfirmDialog title="รับทราบคำขอเลื่อนนัด" confirmLabel="รับทราบและแจ้งผู้ป่วย" busy={busy} onCancel={() => setOpen(false)} onConfirm={submit}>
          <p>ผู้ป่วย <strong>{apt.patientName}</strong> ขอเลื่อนนัด — เหตุผล: {rr.reason}</p>
          <p className="form-hint">ระบบจะไม่เลื่อนเวลาให้เอง กรุณายกเลิกนัดเดิมและสร้างนัดใหม่ (หรือติดต่อผู้ป่วย) ก่อนหรือหลังกดรับทราบ</p>
          <div className="form-group">
            <label className="form-label" htmlFor="rn-note">ข้อความถึงผู้ป่วย (ถ้ามี)</label>
            <input id="rn-note" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="เช่น ย้ายเป็นวันศุกร์ 14:00" />
          </div>
        </ConfirmDialog>
      )}
    </div>
  );
}
