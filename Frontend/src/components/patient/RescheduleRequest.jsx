import React, { useState } from 'react';
import { CalendarClock, Undo2, CheckCircle2 } from 'lucide-react';
import { appointmentService } from '../../services/appointmentService.js';
import { useNotification } from '../../context/NotificationContext.jsx';
import ConfirmDialog from '../common/ConfirmDialog.jsx';
import './RescheduleRequest.css';

/**
 * RescheduleRequest — ผู้ป่วยขอเลื่อนนัด (ระบบไม่เลื่อนให้อัตโนมัติ: แจ้งพยาบาลแล้วพยาบาลนัดใหม่เอง)
 * แสดงเฉพาะนัดที่ยังเป็น SCHEDULED; ส่งคำขอใหม่ได้ก่อนถึง dueDateTime เท่านั้น; รอตอบรับ → ถอนคำขอได้
 */
export default function RescheduleRequest({ appointment, patientId, onChanged }) {
  const { showToast } = useNotification();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [preferred, setPreferred] = useState('');
  const [busy, setBusy] = useState(false);
  const rr = appointment.rescheduleRequest;

  if (appointment.status !== 'SCHEDULED') return null;

  const run = async (fn, okMsg) => {
    setBusy(true);
    try { await fn(); showToast(okMsg, 'success'); setOpen(false); setReason(''); setPreferred(''); onChanged?.(); }
    catch (err) { showToast(err?.message || 'ดำเนินการไม่สำเร็จ', 'error'); }
    finally { setBusy(false); }
  };

  if (rr?.status === 'PENDING') {
    return (
      <div className="resched-box" role="status">
        <p className="resched-line"><CalendarClock size={18} aria-hidden="true" /> ส่งคำขอเลื่อนนัดแล้ว — รอพยาบาลตอบรับ</p>
        <p className="list-row-sub">เหตุผล: {rr.reason}{rr.preferredNote ? ` · สะดวก: ${rr.preferredNote}` : ''}</p>
        <button type="button" className="btn-ghost" disabled={busy} onClick={() => run(() => appointmentService.cancelRescheduleRequest(appointment.id, patientId), 'ถอนคำขอเลื่อนนัดแล้ว')}>
          <Undo2 size={18} aria-hidden="true" />ถอนคำขอ
        </button>
      </div>
    );
  }

  return (
    <>
      {rr?.status === 'HANDLED' && (
        <p className="resched-line resched-done" role="status">
          <CheckCircle2 size={18} aria-hidden="true" /> พยาบาลรับทราบคำขอเลื่อนนัดแล้ว{rr.handledNote ? ` — ${rr.handledNote}` : ''}
        </p>
      )}
      {new Date(appointment.dueDateTime).getTime() > Date.now() && (
        <button type="button" className="btn-secondary" onClick={() => setOpen(true)}>
          <CalendarClock size={20} aria-hidden="true" />ขอเลื่อนนัด
        </button>
      )}

      {open && (
        <ConfirmDialog
          title="ขอเลื่อนนัดหมาย" confirmLabel="ส่งคำขอ" busy={busy} confirmDisabled={!reason.trim()}
          onCancel={() => setOpen(false)}
          onConfirm={() => run(() => appointmentService.requestReschedule(appointment.id, { reason: reason.trim(), preferredNote: preferred.trim() }, patientId), 'ส่งคำขอเลื่อนนัดถึงพยาบาลแล้ว')}
        >
          <p className="form-hint">พยาบาลจะเป็นผู้ติดต่อและกำหนดเวลานัดใหม่ให้ นัดเดิมยังคงอยู่จนกว่าพยาบาลจะดำเนินการ</p>
          <div className="form-group">
            <label className="form-label" htmlFor="rs-reason">เหตุผลที่ขอเลื่อน (จำเป็น)</label>
            <textarea id="rs-reason" value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="rs-pref">วัน/เวลาที่สะดวก (ถ้ามี)</label>
            <input id="rs-pref" value={preferred} maxLength={200} onChange={(e) => setPreferred(e.target.value)} placeholder="เช่น วันศุกร์บ่าย" />
          </div>
        </ConfirmDialog>
      )}
    </>
  );
}
