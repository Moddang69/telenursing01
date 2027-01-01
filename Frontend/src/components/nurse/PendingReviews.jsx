import React, { useCallback, useEffect, useState } from 'react';
import { ClipboardList } from 'lucide-react';
import apiClient from '../../config/apiClient.js';
import { mmss } from '../video/callCopy.js';

function ReviewItem({ item, onDone }) {
  const [result, setResult] = useState(item.consultationNote);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const name = `${item.patient?.firstName || ''} ${item.patient?.lastName || ''}`.trim();

  const send = async (outcome) => {
    setBusy(true);
    setError('');
    try {
      await apiClient.post(`/video-sessions/${item.appointmentId}/review`, { outcome, consultationNote: result, note });
      onDone();
    } catch (e) {
      setError(e?.response?.data?.message || e?.message || 'บันทึกไม่สำเร็จ กรุณาลองใหม่');
      setBusy(false);
    }
  };

  return (
    <article style={{ borderTop: '1px solid var(--color-border)', paddingTop: 12, marginTop: 12 }}>
      <strong>{name}</strong>
      <p className="form-hint">{new Date(item.dueDateTime).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' })}</p>
      {item.talkedMs != null && <p className="form-hint">{`คุยกันก่อนออกจากห้อง ${mmss(item.talkedMs)}`}</p>}
      <label>ผลการปรึกษา (ตามที่เกิดขึ้นจริง)
        <textarea className="form-input textarea" value={result} onChange={(e) => setResult(e.target.value)} maxLength={5000} />
      </label>
      <label>หมายเหตุเกี่ยวกับเหตุการณ์
        <textarea className="form-input textarea" value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />
      </label>
      {error && <p role="alert">{error}</p>}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <button type="button" className="btn-primary" disabled={busy || !result.trim()} onClick={() => send('COMPLETED')}>ยืนยันว่าให้คำปรึกษาแล้ว</button>
        <button type="button" className="btn-secondary" disabled={busy} onClick={() => send('INCOMPLETE')}>ไม่สมบูรณ์ ต้องนัดใหม่</button>
      </div>
    </article>
  );
}

/** รายการรอยืนยันผลการปรึกษา (ผู้ป่วยออกหรือหลุดแล้วไม่กลับ) */
export default function PendingReviews({ appointmentId }) {
  const [items, setItems] = useState([]);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    apiClient.get('/video-sessions/pending-review')
      .then((res) => {
        setItems((res.data || []).filter((i) => !appointmentId || String(i.appointmentId) === String(appointmentId)));
        setFailed(false);
      })
      .catch(() => setFailed(true));
  }, [appointmentId]);

  // โหลดซ้ำ เพราะระบบอาจปิดห้องระหว่างเปิดหน้านี้อยู่
  useEffect(() => {
    load();
    const t = setInterval(load, 10000);
    return () => clearInterval(t);
  }, [load]);

  if (!items.length && !failed) return null;
  return (
    <section className="panel" aria-labelledby="pending-reviews">
      <h3 className="panel-title" id="pending-reviews"><ClipboardList size={22} aria-hidden="true" />รอยืนยันผลการปรึกษา</h3>
      {failed && <p role="alert">โหลดรายการรอยืนยันไม่สำเร็จ</p>}
      {items.map((item) => <ReviewItem key={item.appointmentId} item={item} onDone={load} />)}
    </section>
  );
}
