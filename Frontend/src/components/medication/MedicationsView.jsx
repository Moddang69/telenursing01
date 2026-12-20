import React, { useCallback, useEffect, useState } from 'react';
import { Pill, Check, Ban, Undo2, Plus, Trash2, Clock, PauseCircle, PlayCircle, AlarmClock, Minus } from 'lucide-react';
import { medicationService } from '../../services/medicationService.js';
import { useNotification } from '../../context/NotificationContext.jsx';
import LoadingState from '../common/LoadingState.jsx';
import ErrorState from '../common/ErrorState.jsx';
import EmptyState from '../common/EmptyState.jsx';
import StatusBadge from '../common/StatusBadge.jsx';
import ConfirmDialog from '../common/ConfirmDialog.jsx';
import './MedicationsView.css';

const MAX_TIMES = 6;
const ADDED_BY = { nurse: 'เพิ่มโดยพยาบาล', caregiver: 'เพิ่มโดยผู้ดูแล', patient: 'เพิ่มโดยผู้ป่วย' };
const emptyForm = () => ({ name: '', dosage: '', instructions: '', times: ['08:00'] });

/**
 * MedicationsView — ยาวันนี้ / สรุปการกินยา / รายการยา (ใช้ร่วมผู้ป่วย-ผู้ดูแล)
 * canLog    = ยืนยันกินยาได้ (ผู้ป่วย หรือ ผู้ดูแลที่มีสิทธิ์ช่วยบันทึก)
 * canManage = เพิ่ม/หยุด/ลบรายการยาได้
 * ระบบช่วยเตือนและบันทึกเท่านั้น ไม่ตรวจขนาดยา/ยาตีกัน และไม่ใช่คำสั่งแพทย์
 */
export default function MedicationsView({ patientId, canLog = true, canManage = true, canDelete = canManage, title = 'ยาของฉัน', embedded = false }) {
  const { showToast } = useNotification();
  const [meds, setMeds] = useState(null);
  const [today, setToday] = useState(null);
  const [adherence, setAdherence] = useState(null);
  const [error, setError] = useState(false);
  const [busyKey, setBusyKey] = useState(null);
  const [form, setForm] = useState(null); // null = ปิดฟอร์ม
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState(null); // { med }

  const load = useCallback(() => {
    setError(false);
    Promise.all([medicationService.list(patientId), medicationService.schedule(patientId), medicationService.adherence(patientId, 7)])
      .then(([m, s, a]) => { setMeds(m); setToday(s); setAdherence(a); })
      .catch((err) => { console.error('MedicationsView load error:', err); setError(true); });
  }, [patientId]);

  useEffect(() => { load(); }, [load]);

  if (error) return <ErrorState message="ไม่สามารถโหลดข้อมูลยาได้" onRetry={load} />;
  if (!meds || !today) return <LoadingState />;

  const act = async (key, fn, okMsg) => {
    setBusyKey(key);
    try { await fn(); if (okMsg) showToast(okMsg, 'success'); load(); }
    catch (err) { showToast(err?.message || 'เกิดข้อผิดพลาด', 'error'); }
    finally { setBusyKey(null); }
  };

  const logDose = (d, status) => act(`${d.medicationId}|${d.time}`, () => medicationService.log(patientId, { medicationId: d.medicationId, date: today.date, time: d.time, status }), status === 'taken' ? 'บันทึกว่ากินยาแล้ว' : 'บันทึกว่าข้ามยา');
  const undo = (d) => act(`${d.medicationId}|${d.time}`, () => medicationService.undoLog(patientId, d.logId), 'ยกเลิกการยืนยันแล้ว');

  const setTime = (i, v) => setForm((f) => ({ ...f, times: f.times.map((t, idx) => (idx === i ? v : t)) }));
  const formValid = form && form.name.trim() && form.times.length > 0 && form.times.every(Boolean) && new Set(form.times).size === form.times.length;

  const submit = async (e) => {
    e.preventDefault();
    if (!formValid) return;
    setSaving(true);
    try {
      await medicationService.create(patientId, { name: form.name.trim(), dosage: form.dosage.trim(), instructions: form.instructions.trim(), times: form.times });
      showToast('เพิ่มรายการยาแล้ว', 'success');
      setForm(null);
      load();
    } catch (err) {
      showToast(err?.message || 'เพิ่มรายการยาไม่สำเร็จ', 'error');
    } finally { setSaving(false); }
  };

  const doseStatus = (d) => {
    if (d.status === 'taken') return <StatusBadge status="NORMAL" text="กินแล้ว" />;
    if (d.status === 'skipped') return <StatusBadge status="WARNING" text="ข้ามยา" />;
    if (d.overdue) return <StatusBadge status="HIGH" text="เลยเวลา" />;
    return <span className="med-pending"><Clock size={16} aria-hidden="true" /> รอกิน</span>;
  };

  const activeMeds = meds.filter((m) => m.active);
  const inactiveMeds = meds.filter((m) => !m.active);

  return (
    <div className="meds-page">
      {embedded ? <h3 className="section-subheading">{title}</h3> : <h1 className="page-title">{title}</h1>}
      <p className="page-subtitle meds-disclaimer">ระบบนี้ช่วยเตือนและบันทึกการกินยาเท่านั้น ไม่ใช่คำสั่งแพทย์ หากไม่แน่ใจเรื่องยา ให้ปรึกษาแพทย์หรือเภสัชกร</p>

      <div className="dash-grid">
        <div className="dash-col">
          <section className="panel order-1" aria-labelledby="med-today">
            <div className="panel-head"><h2 className="panel-title" id="med-today"><AlarmClock size={22} aria-hidden="true" />ยาวันนี้</h2></div>
            {today.doses.length === 0 ? (
              <EmptyState icon={Pill} title="ไม่มียาที่ต้องกินวันนี้" description={activeMeds.length ? 'ยาที่เพิ่มไว้ไม่ตรงกับวันนี้' : 'เพิ่มรายการยาเพื่อให้ระบบช่วยเตือน'} />
            ) : (
              <ul className="list-plain">
                {today.doses.map((d) => {
                  const key = `${d.medicationId}|${d.time}`;
                  return (
                    <li key={key} className={`dose-row ${d.overdue ? 'is-overdue' : ''}`}>
                      <div className="dose-time">{d.time}</div>
                      <div className="dose-info">
                        <p className="dose-name">{d.name}{d.dosage ? ` · ${d.dosage}` : ''}</p>
                        {d.instructions && <p className="list-row-sub">{d.instructions}</p>}
                        <div>{doseStatus(d)}</div>
                      </div>
                      {canLog && (
                        <div className="dose-actions">
                          {d.status === 'pending' ? (
                            <>
                              <button type="button" className="btn-primary" disabled={busyKey === key} onClick={() => logDose(d, 'taken')}><Check size={20} aria-hidden="true" />กินแล้ว</button>
                              <button type="button" className="btn-secondary" disabled={busyKey === key} onClick={() => logDose(d, 'skipped')}><Ban size={20} aria-hidden="true" />ข้าม</button>
                            </>
                          ) : (
                            <button type="button" className="btn-ghost" disabled={busyKey === key} onClick={() => undo(d)}><Undo2 size={20} aria-hidden="true" />ยกเลิก</button>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="panel order-3" aria-labelledby="med-list">
            <div className="panel-head">
              <h2 className="panel-title" id="med-list"><Pill size={22} aria-hidden="true" />รายการยา</h2>
              {canManage && !form && <button type="button" className="btn-primary" onClick={() => setForm(emptyForm())}><Plus size={20} aria-hidden="true" />เพิ่มยา</button>}
            </div>

            {form && (
              <form className="med-form" onSubmit={submit} noValidate>
                <div className="form-group"><label className="form-label" htmlFor="med-name">ชื่อยา</label>
                  <input id="med-name" value={form.name} maxLength={100} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="เช่น Metformin" required /></div>
                <div className="form-group"><label className="form-label" htmlFor="med-dose">ขนาด/จำนวนที่กิน (ถ้ามี)</label>
                  <input id="med-dose" value={form.dosage} maxLength={100} onChange={(e) => setForm({ ...form, dosage: e.target.value })} placeholder="เช่น 1 เม็ด (500 mg)" /></div>
                <div className="form-group"><label className="form-label" htmlFor="med-inst">วิธีกิน (ถ้ามี)</label>
                  <input id="med-inst" value={form.instructions} maxLength={300} onChange={(e) => setForm({ ...form, instructions: e.target.value })} placeholder="เช่น หลังอาหาร" /></div>
                <fieldset className="med-times">
                  <legend className="form-label">เวลาที่กิน</legend>
                  {form.times.map((t, i) => (
                    <div className="med-time-row" key={i}>
                      <input type="time" aria-label={`เวลากินครั้งที่ ${i + 1}`} value={t} onChange={(e) => setTime(i, e.target.value)} />
                      {form.times.length > 1 && (
                        <button type="button" className="btn-ghost" aria-label={`ลบเวลากินครั้งที่ ${i + 1}`} onClick={() => setForm({ ...form, times: form.times.filter((_, idx) => idx !== i) })}><Minus size={20} aria-hidden="true" /></button>
                      )}
                    </div>
                  ))}
                  {form.times.length < MAX_TIMES && (
                    <button type="button" className="btn-secondary" onClick={() => setForm({ ...form, times: [...form.times, ''] })}><Plus size={18} aria-hidden="true" />เพิ่มเวลา</button>
                  )}
                  {form.times.some(Boolean) && new Set(form.times).size !== form.times.length && <span className="form-error-message">มีเวลาซ้ำกัน</span>}
                </fieldset>
                <div className="modal-actions">
                  <button type="button" className="btn-secondary" onClick={() => setForm(null)} disabled={saving}>ยกเลิก</button>
                  <button type="submit" className="btn-primary" disabled={!formValid || saving}>{saving ? 'กำลังบันทึก...' : 'บันทึกยา'}</button>
                </div>
              </form>
            )}

            {activeMeds.length === 0 && !form ? (
              <EmptyState icon={Pill} title="ยังไม่มีรายการยา" description={canManage ? 'กด "เพิ่มยา" เพื่อให้ระบบช่วยเตือนเวลากินยา' : ''} />
            ) : (
              <ul className="list-plain">
                {activeMeds.map((m) => (
                  <MedRow key={m._id} m={m} canManage={canManage} canDelete={canDelete} busy={busyKey === m._id}
                    onToggle={() => act(m._id, () => medicationService.update(patientId, m._id, { active: false }), 'หยุดใช้ยานี้แล้ว')}
                    onDelete={() => setConfirm({ med: m })} />
                ))}
              </ul>
            )}

            {inactiveMeds.length > 0 && (
              <details className="med-inactive">
                <summary>ยาที่หยุดใช้แล้ว ({inactiveMeds.length})</summary>
                <ul className="list-plain">
                  {inactiveMeds.map((m) => (
                    <MedRow key={m._id} m={m} canManage={canManage} canDelete={canDelete} busy={busyKey === m._id} inactive
                      onToggle={() => act(m._id, () => medicationService.update(patientId, m._id, { active: true }), 'เปิดใช้ยานี้อีกครั้งแล้ว')}
                      onDelete={() => setConfirm({ med: m })} />
                  ))}
                </ul>
              </details>
            )}
          </section>
        </div>

        <div className="dash-col">
          <section className="panel order-2" aria-labelledby="med-adh">
            <div className="panel-head"><h2 className="panel-title" id="med-adh">การกินยา 7 วันล่าสุด</h2></div>
            {adherence?.percent == null ? (
              <p className="list-row-sub">ยังไม่มีข้อมูลเพียงพอ</p>
            ) : (
              <>
                <p className="adherence-percent" aria-label={`กินยาตามเวลา ${adherence.percent} เปอร์เซ็นต์`}>{adherence.percent}<small>%</small></p>
                <div className="adherence-bar" role="presentation"><span style={{ width: `${adherence.percent}%` }} /></div>
                <ul className="adherence-stats">
                  <li>กินแล้ว <strong>{adherence.taken}</strong></li>
                  <li>ข้าม <strong>{adherence.skipped}</strong></li>
                  <li>ยังไม่ได้ยืนยัน <strong>{adherence.missed}</strong></li>
                </ul>
                <p className="form-hint">นับจากมื้อที่ถึงเวลาแล้ว ทั้งหมด {adherence.expected} มื้อ</p>
              </>
            )}
          </section>
        </div>
      </div>

      {confirm && (
        <ConfirmDialog
          title="ลบรายการยา" tone="danger" confirmLabel="ยืนยันลบ"
          onCancel={() => setConfirm(null)}
          onConfirm={async () => { const m = confirm.med; setConfirm(null); await act(m._id, () => medicationService.remove(patientId, m._id), 'ลบรายการยาแล้ว'); }}
        >
          <p>ลบ <strong>{confirm.med.name}</strong> และประวัติการกินยาของยานี้ทั้งหมด ใช่หรือไม่?</p>
          <p className="form-hint">หากแค่หยุดกินชั่วคราว ให้เลือก "หยุดใช้" แทนเพื่อเก็บประวัติไว้</p>
        </ConfirmDialog>
      )}
    </div>
  );
}

function MedRow({ m, canManage, canDelete, busy, inactive, onToggle, onDelete }) {
  return (
    <li className={`list-row med-row ${inactive ? 'is-inactive' : ''}`}>
      <span className="list-row-icon" aria-hidden="true"><Pill size={20} /></span>
      <div className="list-row-body">
        <p className="list-row-title">{m.name}{m.dosage ? ` · ${m.dosage}` : ''}</p>
        {m.instructions && <p className="list-row-sub">{m.instructions}</p>}
        {ADDED_BY[m.createdByRole] && <p className={`med-added-by med-added-by--${m.createdByRole}`}>{ADDED_BY[m.createdByRole]}</p>}
        <p className="med-times-chips">{m.times.map((t) => <span key={t} className="time-chip"><Clock size={14} aria-hidden="true" />{t}</span>)}</p>
      </div>
      {canManage && (
        <div className="med-row-actions">
          <button type="button" className="btn-secondary" disabled={busy} onClick={onToggle}>
            {inactive ? <><PlayCircle size={18} aria-hidden="true" />เปิดใช้</> : <><PauseCircle size={18} aria-hidden="true" />หยุดใช้</>}
          </button>
          {canDelete && (
            <button type="button" className="btn-danger-outline" disabled={busy} aria-label={`ลบ ${m.name}`} onClick={onDelete}>
              <Trash2 size={18} aria-hidden="true" /> ลบ
            </button>
          )}
        </div>
      )}
    </li>
  );
}
