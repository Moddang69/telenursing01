import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BellRing, X } from 'lucide-react';
import { ROUTES } from '../../constants/routes.js';
import './RecordReminder.css';

const localToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const KEY = 'telenursing_reminder_dismissed';

/**
 * RecordReminder — เตือน "ตอนเปิดแอป" ถ้าวันนี้ยังไม่มีบันทึกน้ำตาล (ปิดได้ จำไว้ถึงสิ้นวัน)
 * หมายเหตุ: นี่ไม่ใช่การแจ้งเตือนแบบ Push ตามเวลา — ต้องมี Backend จึงจะเตือนตอนที่ไม่ได้เปิดแอป
 */
export default function RecordReminder({ smbg }) {
  const navigate = useNavigate();
  const today = localToday();
  const [dismissed, setDismissed] = useState(() => {
    try { return localStorage.getItem(KEY) === today; } catch { return false; }
  });

  const hasToday = (smbg || []).some((r) => r.date === today);
  if (hasToday || dismissed) return null;

  const latest = smbg && smbg.length ? smbg[smbg.length - 1].date : null;
  const days = latest ? Math.round((new Date(`${today}T00:00:00`) - new Date(`${latest}T00:00:00`)) / 86400000) : null;

  const dismiss = () => {
    try { localStorage.setItem(KEY, today); } catch { /* ใช้งานต่อได้ แค่ไม่จำ */ }
    setDismissed(true);
  };

  return (
    <section className="reminder-card order-0" aria-label="เตือนการบันทึกข้อมูล">
      <BellRing size={24} aria-hidden="true" className="reminder-icon" />
      <div className="reminder-text">
        <strong>วันนี้ยังไม่ได้บันทึกระดับน้ำตาล</strong>
        {days != null && days > 1 && <span>บันทึกล่าสุดเมื่อ {days} วันที่แล้ว</span>}
      </div>
      <button type="button" className="btn-primary" onClick={() => navigate(`${ROUTES.PATIENT_HEALTH_LOG}?tab=smbg`)}>บันทึกเลย</button>
      <button type="button" className="reminder-close" aria-label="ปิดการเตือนวันนี้" onClick={dismiss}><X size={20} aria-hidden="true" /></button>
    </section>
  );
}
