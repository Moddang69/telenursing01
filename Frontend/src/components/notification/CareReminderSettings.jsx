import React, { useEffect, useState } from 'react';
import { BellRing, Pill } from 'lucide-react';
import { notificationService } from '../../services/notificationService.js';
import Toggle from '../common/Toggle.jsx';
import { useNotification } from '../../context/NotificationContext.jsx';

/**
 * CareReminderSettings — เตือนให้บันทึกน้ำตาล (เฉพาะผู้ป่วย) และเตือนกินยา/แจ้งพลาดยา (ผู้ป่วยและผู้ดูแล)
 * บันทึกทันทีเมื่อสลับ/เปลี่ยนเวลา (ส่งเฉพาะส่วนที่แก้ ไม่แตะการตั้งค่าวิดีโอคอล)
 */
export default function CareReminderSettings({ role }) {
  const { showToast } = useNotification();
  const [s, setS] = useState(null);
  const [saving, setSaving] = useState(false);
  const isPatient = role === 'patient';

  useEffect(() => { notificationService.getSettings().then(setS).catch(() => setS(null)); }, []);
  if (!s || !s.medication) return null; // Backend รุ่นเก่าไม่มีข้อมูลส่วนนี้ — ซ่อนไว้

  const save = async (partial, next) => {
    const prev = s; setS(next); setSaving(true);
    try { await notificationService.savePartialSettings(partial); showToast('บันทึกการตั้งค่าแล้ว', 'success'); }
    catch (err) { setS(prev); showToast(err?.message || 'บันทึกไม่สำเร็จ', 'error'); }
    finally { setSaving(false); }
  };

  return (
    <section className="profile-section care-reminders" aria-labelledby="care-rem-title">
      <h2 id="care-rem-title">เตือนดูแลสุขภาพ</h2>

      {isPatient && (
        <div className="setting-row">
          <div className="toggle-row">
            <span className="toggle-row-label" id="lbl-rr"><BellRing size={18} className="inline-icon" aria-hidden="true" />เตือนให้บันทึกระดับน้ำตาลทุกวัน</span>
            <Toggle labelledBy="lbl-rr" checked={s.recordReminder.enabled} disabled={saving}
              onChange={(v) => save({ recordReminder: { enabled: v } }, { ...s, recordReminder: { ...s.recordReminder, enabled: v } })} />
          </div>
          {s.recordReminder.enabled && (
            <div className="form-group">
              <label className="form-label" htmlFor="rr-time">เวลาที่ให้เตือน</label>
              <input id="rr-time" type="time" value={s.recordReminder.time} disabled={saving}
                onChange={(e) => e.target.value && save({ recordReminder: { enabled: true, time: e.target.value } }, { ...s, recordReminder: { enabled: true, time: e.target.value } })} />
              <span className="form-hint">จะเตือนเฉพาะวันที่ยังไม่ได้บันทึกน้ำตาล</span>
            </div>
          )}
        </div>
      )}

      <div className="setting-row">
        <div className="toggle-row">
          <span className="toggle-row-label" id="lbl-med"><Pill size={18} className="inline-icon" aria-hidden="true" />{isPatient ? 'เตือนเมื่อถึงเวลากินยา' : 'แจ้งเมื่อผู้ป่วยยังไม่ได้ยืนยันการกินยา'}</span>
          <Toggle labelledBy="lbl-med" checked={s.medication.enabled} disabled={saving}
            onChange={(v) => save({ medication: { enabled: v } }, { ...s, medication: { enabled: v } })} />
        </div>
      </div>
    </section>
  );
}
