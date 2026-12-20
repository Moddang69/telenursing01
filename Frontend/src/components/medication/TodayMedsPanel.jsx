import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Pill, ChevronRight, Check } from 'lucide-react';
import { medicationService } from '../../services/medicationService.js';

/** สรุป "ยาวันนี้" บนหน้าหลัก — ดึงข้อมูลไม่สำเร็จจะซ่อนตัวเอง (ไม่ทำให้หน้าหลักล้ม) */
export default function TodayMedsPanel({ patientId, to, className = '' }) {
  const navigate = useNavigate();
  const [data, setData] = useState(undefined); // undefined = กำลังโหลด, null = โหลดไม่ได้

  useEffect(() => {
    let off = false;
    medicationService.schedule(patientId).then((s) => { if (!off) setData(s); }).catch(() => { if (!off) setData(null); });
    return () => { off = true; };
  }, [patientId]);

  if (!data) return null;
  const pending = data.doses.filter((d) => d.status === 'pending');
  const overdue = pending.filter((d) => d.overdue).length;

  return (
    <section className={`panel ${className}`} aria-labelledby="home-meds">
      <div className="panel-head">
        <h3 className="panel-title" id="home-meds"><Pill size={22} aria-hidden="true" />ยาวันนี้</h3>
        <button type="button" className="panel-link" onClick={() => navigate(to)}>{data.doses.length ? 'ดูทั้งหมด' : 'เพิ่มยา'}<ChevronRight size={18} aria-hidden="true" /></button>
      </div>
      {data.doses.length === 0 ? (
        <p className="list-row-sub">ยังไม่มียาที่ต้องกินวันนี้ — เพิ่มรายการยาเพื่อให้ระบบช่วยเตือน</p>
      ) : pending.length === 0 ? (
        <p className="list-row-sub med-all-done"><Check size={18} aria-hidden="true" /> วันนี้ยืนยันการกินยาครบแล้ว</p>
      ) : (
        <>
          <p className="list-row-sub">{overdue > 0 ? `เลยเวลาแล้ว ${overdue} มื้อ · ` : ''}ยังไม่ได้ยืนยัน {pending.length} จาก {data.doses.length} มื้อ</p>
          <ul className="list-plain">
            {pending.slice(0, 3).map((d) => (
              <li key={`${d.medicationId}|${d.time}`} className="list-row">
                <span className="list-row-body"><span className="list-row-title" style={{ display: 'block' }}>{d.time} น. · {d.name}</span>{d.dosage && <span className="list-row-sub" style={{ display: 'block' }}>{d.dosage}</span>}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
