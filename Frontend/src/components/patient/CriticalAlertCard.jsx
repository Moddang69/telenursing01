import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertOctagon, MessageCircle, Phone, Siren } from 'lucide-react';
import { getPatientProfile } from '../../services/patientService.js';
import { ROUTES } from '../../constants/routes.js';
import './CriticalAlertCard.css';

const LABELS = { smbg: 'ระดับน้ำตาล', bp: 'ความดันโลหิต', hba1c: 'HbA1c', ldl: 'LDL' };
const last = (l) => (l && l.length ? l[l.length - 1] : undefined);

/**
 * CriticalAlertCard — แสดงเมื่อ "ค่าล่าสุด" ถูกประเมินจาก Backend เป็น CRITICAL
 * - ไม่ประเมินระดับซ้ำที่หน้าจอ ใช้ severity ที่ Backend ส่งมาเท่านั้น
 * - ไม่มีคำแนะนำทางคลินิก: นำทางไปยังช่องทางติดต่อ (พยาบาล / ผู้ติดต่อฉุกเฉิน / 1669) เท่านั้น
 *   หากโรงพยาบาลต้องการข้อความแนะนำเพิ่ม ให้ทีมพยาบาลเป็นผู้กำหนดแล้วเพิ่มที่นี่
 */
export default function CriticalAlertCard({ health, patientId, hasAssignment }) {
  const navigate = useNavigate();
  const [phone, setPhone] = useState(null);

  const critical = Object.keys(LABELS).filter((k) => last(health?.[k])?.severity === 'CRITICAL');

  useEffect(() => {
    if (critical.length === 0 || !patientId) return undefined;
    let cancelled = false;
    getPatientProfile(patientId)
      .then((p) => { if (!cancelled && p?.secondaryContactNumber) setPhone(String(p.secondaryContactNumber).replace(/[^0-9+]/g, '')); })
      .catch(() => {}); // ไม่มีเบอร์ก็ยังมีปุ่มอื่น
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [critical.length, patientId]);

  if (critical.length === 0) return null;

  return (
    <section className="critical-card order-0" role="alert" aria-labelledby="critical-title">
      <div className="critical-head">
        <AlertOctagon size={28} aria-hidden="true" />
        <div>
          <h3 id="critical-title">ค่าล่าสุดอยู่ในระดับวิกฤต</h3>
          <p>{critical.map((k) => LABELS[k]).join(' และ ')} — กรุณาติดต่อพยาบาลหรือผู้ดูแลของท่านโดยเร็ว</p>
        </div>
      </div>
      <div className="critical-actions">
        {hasAssignment && (
          <button type="button" className="btn-primary btn-large" onClick={() => navigate(ROUTES.PATIENT_CHAT)}>
            <MessageCircle size={20} aria-hidden="true" /> แชทกับพยาบาล
          </button>
        )}
        {phone && (
          <a className="btn-secondary btn-large" href={`tel:${phone}`}>
            <Phone size={20} aria-hidden="true" /> โทรหาผู้ติดต่อฉุกเฉิน
          </a>
        )}
        <a className="btn-danger btn-large" href="tel:1669">
          <Siren size={20} aria-hidden="true" /> โทร 1669 (เหตุฉุกเฉิน)
        </a>
      </div>
    </section>
  );
}
