import React, { useCallback, useEffect, useState } from 'react';
import { Pencil, Trash2, History } from 'lucide-react';
import { healthService } from '../../services/healthService.js';
import { useNotification } from '../../context/NotificationContext.jsx';
import { HEALTH_RANGES, METRIC_UNITS } from '../../constants/healthRanges.js';
import RangeSelect from '../common/RangeSelect.jsx';
import StatusBadge from '../common/StatusBadge.jsx';
import ConfirmDialog from '../common/ConfirmDialog.jsx';
import { formatThaiDate } from '../../utils/displayLabels.js';
import './RecentRecords.css';

// ต้องสอดคล้องกับ Backend: HEALTH_RECORD_EDIT_WINDOW_HOURS (ค่าต้นแบบ 24) — ถ้า Backend ตั้งต่างไป ระบบจะตอบ 403 และแสดงข้อความแทน
const EDIT_WINDOW_HOURS = 24;
const GETTER = { smbg: 'getSmbg', bp: 'getBloodPressure', hba1c: 'getHbA1c', ldl: 'getLdl' };
const TITLE = { smbg: 'น้ำตาล', bp: 'ความดัน', hba1c: 'HbA1c', ldl: 'LDL' };

const editable = (r) => r.source === 'manual' && r.createdAt && Date.now() - new Date(r.createdAt).getTime() < EDIT_WINDOW_HOURS * 3600 * 1000;
const summary = (kind, r) => (kind === 'bp'
  ? `${r.systolicLabel ?? '-'} / ${r.diastolicLabel ?? '-'} mmHg${r.pulseLabel ? ` · ชีพจร ${r.pulseLabel}` : ''}`
  : `${r.rangeLabel ?? '-'} ${METRIC_UNITS[kind] || ''}`);

/**
 * RecentRecords — บันทึกล่าสุดที่ยังแก้ไข/ลบได้ (กรอกเอง และอยู่ภายใน 24 ชม.)
 * หลังพ้นเวลานี้ให้แจ้งพยาบาล เพราะพยาบาลอาจใช้ค่านั้นประกอบการดูแลไปแล้ว
 * kind: smbg | bp | hba1c | ldl ; reloadKey: เปลี่ยนค่าเมื่อมีการบันทึกใหม่เพื่อโหลดซ้ำ
 */
export default function RecentRecords({ kind, patientId, reloadKey = 0 }) {
  const { showToast } = useNotification();
  const [items, setItems] = useState(null);
  const [edit, setEdit] = useState(null); // { rec, draft }
  const [del, setDel] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    healthService[GETTER[kind]](patientId)
      .then((list) => setItems(list.filter(editable).slice(-5).reverse()))
      .catch(() => setItems([]));
  }, [kind, patientId]);

  useEffect(() => { setItems(null); load(); }, [load, reloadKey]);

  if (!items || items.length === 0) return null;

  const run = async (fn, okMsg) => {
    setBusy(true);
    try { await fn(); showToast(okMsg, 'success'); setEdit(null); setDel(null); load(); }
    catch (err) { showToast(err?.message || 'ดำเนินการไม่สำเร็จ', 'error'); }
    finally { setBusy(false); }
  };

  const draftValid = edit && (kind === 'bp' ? edit.draft.systolicRangeKey && edit.draft.diastolicRangeKey : edit.draft.rangeKey);
  const setD = (patch) => setEdit((e) => ({ ...e, draft: { ...e.draft, ...patch } }));
  const openEdit = (rec) => setEdit({
    rec,
    draft: { rangeKey: rec.rangeKey || '', systolicRangeKey: rec.systolicRangeKey || '', diastolicRangeKey: rec.diastolicRangeKey || '', pulseRangeKey: rec.pulseRangeKey || '', type: rec.type || 'other', date: rec.date, time: rec.time || '' },
  });

  return (
    <section className="recent-records" aria-labelledby={`recent-${kind}`}>
      <h3 id={`recent-${kind}`}><History size={20} aria-hidden="true" /> บันทึกล่าสุดของท่าน ({TITLE[kind]})</h3>
      <p className="form-hint">แก้ไขหรือลบได้ภายใน {EDIT_WINDOW_HOURS} ชั่วโมงหลังบันทึก หากเลยเวลาแล้วให้แจ้งพยาบาล</p>
      <ul className="list-plain">
        {items.map((r) => (
          <li key={r.id} className="recent-row">
            <div className="recent-info">
              <p className="list-row-title">{summary(kind, r)}</p>
              <p className="list-row-sub">{formatThaiDate(r.date)}{r.time ? ` · ${r.time} น.` : ''}</p>
              <StatusBadge status={r.severity} />
            </div>
            <div className="recent-actions">
              <button type="button" className="btn-secondary" onClick={() => openEdit(r)}><Pencil size={18} aria-hidden="true" />แก้ไข</button>
              <button type="button" className="btn-danger-outline" onClick={() => setDel(r)}><Trash2 size={18} aria-hidden="true" />ลบ</button>
            </div>
          </li>
        ))}
      </ul>

      {edit && (
        <ConfirmDialog title={`แก้ไขบันทึก${TITLE[kind]}`} confirmLabel="บันทึกการแก้ไข" busy={busy} confirmDisabled={!draftValid}
          onCancel={() => setEdit(null)} onConfirm={() => run(() => healthService.updateRecord(kind, edit.rec.id, edit.draft, patientId), 'แก้ไขบันทึกแล้ว')}>
          {kind === 'bp' ? (
            <>
              <RangeSelect id="er-sys" label="ความดันตัวบน (Systolic)" options={HEALTH_RANGES.systolic} unit={METRIC_UNITS.systolic} value={edit.draft.systolicRangeKey} onChange={(v) => setD({ systolicRangeKey: v })} />
              <RangeSelect id="er-dia" label="ความดันตัวล่าง (Diastolic)" options={HEALTH_RANGES.diastolic} unit={METRIC_UNITS.diastolic} value={edit.draft.diastolicRangeKey} onChange={(v) => setD({ diastolicRangeKey: v })} />
              <RangeSelect id="er-pulse" label="ชีพจร" optional options={HEALTH_RANGES.pulse} unit={METRIC_UNITS.pulse} value={edit.draft.pulseRangeKey} onChange={(v) => setD({ pulseRangeKey: v })} />
            </>
          ) : (
            <RangeSelect id="er-range" label="ช่วงค่าที่ถูกต้อง" options={HEALTH_RANGES[kind]} unit={METRIC_UNITS[kind]} value={edit.draft.rangeKey} onChange={(v) => setD({ rangeKey: v })} />
          )}
          <div className="form-group"><label className="form-label" htmlFor="er-date">วันที่</label><input id="er-date" type="date" value={edit.draft.date} onChange={(e) => setD({ date: e.target.value })} /></div>
          {(kind === 'smbg' || kind === 'bp') && <div className="form-group"><label className="form-label" htmlFor="er-time">เวลา</label><input id="er-time" type="time" value={edit.draft.time} onChange={(e) => setD({ time: e.target.value })} /></div>}
        </ConfirmDialog>
      )}

      {del && (
        <ConfirmDialog title="ลบบันทึกนี้" tone="danger" confirmLabel="ยืนยันลบ" busy={busy} onCancel={() => setDel(null)}
          onConfirm={() => run(() => healthService.deleteRecord(del.id, patientId), 'ลบบันทึกแล้ว')}>
          <p>{summary(kind, del)} · {formatThaiDate(del.date)}</p>
          <p className="form-hint">ใช้เมื่อกรอกผิด รายการนี้จะไม่แสดงในประวัติและกราฟอีก</p>
        </ConfirmDialog>
      )}
    </section>
  );
}
