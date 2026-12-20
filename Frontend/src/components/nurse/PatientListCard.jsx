import React from 'react';
import { useNavigate } from 'react-router-dom';
import { MessageCircle, ChevronRight } from 'lucide-react';
import StatusBadge from '../common/StatusBadge.jsx';
import './PatientListCard.css';

/**
 * PatientListCard — แถวผู้ป่วยที่สแกนง่าย (ใช้ร่วมหน้าหลัก/รายชื่อผู้ป่วยของพยาบาล)
 * ระดับความรุนแรงมาจาก Backend (alertSeverity) แสดงด้วยข้อความ + ไอคอน + แถบสี
 */
export default function PatientListCard({ patient: p, showChat = false }) {
  const navigate = useNavigate();
  const level = String(p.alertSeverity || 'NORMAL').toLowerCase();
  const initial = (p.name || '?').trim().charAt(0);
  return (
    <div className={`patient-list-card patient-list-card--${level}`}>
      <span className="patient-avatar" aria-hidden="true">{initial}</span>
      <div className="patient-list-info">
        <div className="patient-list-name">
          <strong>{p.name}</strong>
          <StatusBadge status={p.alertSeverity} />
        </div>
        <p className="patient-hn">HN: {p.hn}</p>
        <p className="patient-abnormal">
          {p.latestAbnormal
            ? `${p.latestAbnormal.metric}: ${p.latestAbnormal.value} ${p.latestAbnormal.unit}`
            : 'ไม่มีค่าผิดปกติ'}
        </p>
      </div>
      <div className="patient-list-actions">
        {showChat && (
          <button type="button" className="btn-secondary" aria-label={`แชทกับ ${p.name}`} onClick={() => navigate(`/nurse/chat/${p.patientId}`)}>
            <MessageCircle size={20} aria-hidden="true" />
          </button>
        )}
        <button type="button" className="btn-primary" onClick={() => navigate(`/nurse/patients/${p.patientId}`)}>
          เปิดดู<ChevronRight size={20} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
