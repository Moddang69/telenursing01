import React, { useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { Printer } from 'lucide-react';
import SmbgForm from '../../components/patient/SmbgForm.jsx';
import BloodPressureForm from '../../components/patient/BloodPressureForm.jsx';
import MealForm from '../../components/patient/MealForm.jsx';
import ExerciseForm from '../../components/patient/ExerciseForm.jsx';
import HbA1cForm from '../../components/patient/HbA1cForm.jsx';
import LdlForm from '../../components/patient/LDLForm.jsx';
import RecentRecords from '../../components/patient/RecentRecords.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import './HealthLogPage.css';

const TABS = [
  { key: 'smbg', label: 'น้ำตาลในเลือด' },
  { key: 'bp', label: 'ความดันโลหิต' },
  { key: 'meal', label: 'อาหาร' },
  { key: 'exercise', label: 'ออกกำลังกาย' },
  { key: 'hba1c', label: 'HbA1c' },
  { key: 'ldl', label: 'ไขมันในเลือด' },
];

export default function HealthLogPage() {
  // ?tab=smbg|bp|meal|exercise|hba1c|ldl — ลิงก์ลัดจากหน้าหลัก (ไม่ระบุ/ไม่ถูกต้อง = น้ำตาล)
  const [searchParams] = useSearchParams();
  const requested = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState(TABS.some((t) => t.key === requested) ? requested : 'smbg');
  const { user } = useAuth();
  const [reloadKey, setReloadKey] = useState(0);
  const bump = () => setReloadKey((k) => k + 1);
  const navigate = useNavigate();

  return (
    <div className="health-log-page">
      <div className="tab-bar" role="tablist" aria-label="เลือกประเภทข้อมูลที่ต้องการบันทึก">
        {TABS.map((tab) => (
          <button key={tab.key} role="tab" aria-selected={activeTab === tab.key}
            className={`tab-btn ${activeTab === tab.key ? 'active' : ''}`} onClick={() => setActiveTab(tab.key)}>
            {tab.label}
          </button>
        ))}
      </div>
      <div className="tab-panel">
        {activeTab === 'smbg' && <SmbgForm onSaved={bump} />}
        {activeTab === 'bp' && <BloodPressureForm onSaved={bump} />}
        {activeTab === 'meal' && <MealForm />}
        {activeTab === 'exercise' && <ExerciseForm />}
        {activeTab === 'hba1c' && <HbA1cForm onSaved={bump} />}
        {activeTab === 'ldl' && <LdlForm onSaved={bump} />}
        {['smbg', 'bp', 'hba1c', 'ldl'].includes(activeTab) && (
          <RecentRecords kind={activeTab} patientId={user?.roleRefId} reloadKey={reloadKey} />
        )}
        <button type="button" className="btn-secondary report-link" onClick={() => navigate('/patient/report')}>
          <Printer size={20} aria-hidden="true" />รายงานสุขภาพสำหรับพิมพ์ / ส่งให้แพทย์
        </button>
      </div>
    </div>
  );
}