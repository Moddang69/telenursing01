import React, { useEffect, useState } from 'react';
import { Printer } from 'lucide-react';
import { healthService } from '../../services/healthService.js';
import { medicationService } from '../../services/medicationService.js';
import { useAuth } from '../../context/AuthContext.jsx';
import LoadingState from '../../components/common/LoadingState.jsx';
import ErrorState from '../../components/common/ErrorState.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import { formatThaiDate } from '../../utils/displayLabels.js';
import './ReportPage.css';

const RANGES = [7, 14, 30];
const cutoff = (days) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (days - 1)); return d.toISOString().slice(0, 10); };

/**
 * ReportPage — สรุปสุขภาพสำหรับพิมพ์/บันทึกเป็น PDF ให้แพทย์ดู (ใช้ฟังก์ชันพิมพ์ของเบราว์เซอร์ จึงรองรับฟอนต์ไทยครบ)
 * ใช้ข้อมูลและระดับสถานะจาก Backend ตามเดิม ไม่คำนวณ/ประเมินใหม่
 * หมายเหตุ: ระบบเก็บ SMBG/ความดัน 31 วัน, HbA1c/LDL 200 วัน ตามนโยบายเก็บข้อมูล
 */
export default function ReportPage() {
  const { user } = useAuth();
  const [days, setDays] = useState(14);
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let off = false;
    setError(false);
    Promise.all([
      healthService.getSmbg(), healthService.getBloodPressure(), healthService.getHbA1c(), healthService.getLdl(),
      medicationService.adherence(user.roleRefId, Math.min(days, 31)).catch(() => null),
    ]).then(([smbg, bp, hba1c, ldl, adherence]) => { if (!off) setData({ smbg, bp, hba1c, ldl, adherence }); })
      .catch((err) => { console.error('ReportPage load error:', err); if (!off) setError(true); });
    return () => { off = true; };
  }, [days, user.roleRefId]);

  if (error) return <ErrorState message="ไม่สามารถโหลดข้อมูลรายงานได้" onRetry={() => setDays((d) => d)} />;
  if (!data) return <LoadingState />;

  const from = cutoff(days);
  const recent = (list) => list.filter((r) => r.date >= from).slice().reverse();
  const smbg = recent(data.smbg); const bp = recent(data.bp);
  const Sev = ({ s }) => <StatusBadge status={s} />;
  const a = data.adherence;

  return (
    <div className="report-page">
      <div className="report-toolbar no-print">
        <h1 className="page-title">รายงานสุขภาพ</h1>
        <div className="tab-bar" role="group" aria-label="ช่วงเวลา">
          {RANGES.map((d) => (
            <button key={d} type="button" aria-pressed={days === d} className={`tab-btn ${days === d ? 'active' : ''}`} onClick={() => setDays(d)}>{d} วันล่าสุด</button>
          ))}
        </div>
        <button type="button" className="btn-primary btn-large" onClick={() => window.print()}><Printer size={20} aria-hidden="true" />พิมพ์ / บันทึกเป็น PDF</button>
        <p className="form-hint">ในหน้าต่างพิมพ์ เลือก "บันทึกเป็น PDF" เพื่อเก็บเป็นไฟล์หรือส่งให้แพทย์</p>
      </div>

      <article className="report-sheet">
        <header className="report-head">
          <h2>รายงานสุขภาพผู้ป่วยโรคเบาหวาน</h2>
          <p><strong>ผู้ป่วย:</strong> {user.name} · <strong>ช่วงข้อมูล:</strong> {days} วันล่าสุด (ตั้งแต่ {formatThaiDate(from)}) · <strong>พิมพ์เมื่อ:</strong> {formatThaiDate(new Date().toISOString())}</p>
        </header>

        <section><h3>ระดับน้ำตาลในเลือด (SMBG)</h3>
          {smbg.length === 0 ? <p>ไม่มีบันทึกในช่วงนี้</p> : (
            <table><thead><tr><th>วันที่</th><th>เวลา</th><th>ช่วงค่า (mg/dL)</th><th>สถานะ</th></tr></thead>
              <tbody>{smbg.map((r) => <tr key={r.id}><td>{formatThaiDate(r.date)}</td><td>{r.time || '-'}</td><td>{r.rangeLabel}</td><td><Sev s={r.severity} /></td></tr>)}</tbody></table>)}
        </section>

        <section><h3>ความดันโลหิต</h3>
          {bp.length === 0 ? <p>ไม่มีบันทึกในช่วงนี้</p> : (
            <table><thead><tr><th>วันที่</th><th>เวลา</th><th>ตัวบน/ตัวล่าง (mmHg)</th><th>ชีพจร</th><th>สถานะ</th></tr></thead>
              <tbody>{bp.map((r) => <tr key={r.id}><td>{formatThaiDate(r.date)}</td><td>{r.time || '-'}</td><td>{r.systolicLabel} / {r.diastolicLabel}</td><td>{r.pulseLabel || '-'}</td><td><Sev s={r.severity} /></td></tr>)}</tbody></table>)}
        </section>

        <section><h3>ผลตรวจ HbA1c และ LDL (ทั้งหมดที่มี)</h3>
          <table><thead><tr><th>ชนิด</th><th>วันที่</th><th>ช่วงค่า</th><th>สถานะ</th></tr></thead>
            <tbody>
              {[...data.hba1c.map((r) => ({ ...r, k: 'HbA1c (%)' })), ...data.ldl.map((r) => ({ ...r, k: 'LDL (mg/dL)' }))].sort((x, y) => (x.date < y.date ? 1 : -1))
                .map((r) => <tr key={`${r.k}${r.id}`}><td>{r.k}</td><td>{formatThaiDate(r.date)}</td><td>{r.rangeLabel}</td><td><Sev s={r.severity} /></td></tr>)}
              {data.hba1c.length + data.ldl.length === 0 && <tr><td colSpan="4">ไม่มีบันทึก</td></tr>}
            </tbody></table>
        </section>

        {a && a.percent != null && (
          <section><h3>การกินยา ({a.days} วันล่าสุด)</h3>
            <p>กินตามเวลา {a.percent}% — กินแล้ว {a.taken} มื้อ, ข้าม {a.skipped} มื้อ, ไม่ได้ยืนยัน {a.missed} มื้อ (จากที่ถึงเวลาแล้ว {a.expected} มื้อ)</p>
          </section>
        )}

        <footer className="report-foot">ข้อมูลนี้บันทึกโดยผู้ป่วย/ผู้ดูแลผ่านระบบ Telenursing เป็นเพียงข้อมูลประกอบการดูแล ไม่ใช่การวินิจฉัย ระดับสถานะเป็นผลการประเมินตามเกณฑ์ของระบบ</footer>
      </article>
    </div>
  );
}
