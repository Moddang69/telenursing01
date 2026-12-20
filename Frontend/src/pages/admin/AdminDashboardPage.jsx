import React, { useEffect, useState } from 'react';
import { Users, Stethoscope, UserCheck, Link2, FileText, BellRing } from 'lucide-react';
import { adminService } from '../../services/adminService.js';
import LoadingState from '../../components/common/LoadingState.jsx';
import ErrorState from '../../components/common/ErrorState.jsx';
import './AdminDashboardPage.css';

export default function AdminDashboardPage() {
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState(false);

  const load = () => {
    setError(false);
    adminService.getDashboardSummary()
      .then(setSummary)
      .catch((err) => {
        console.error('AdminDashboardPage load error:', err);
        setError(true);
      });
  };

  useEffect(() => { load(); }, []);

  if (error) return <ErrorState message="ไม่สามารถโหลดข้อมูลแดชบอร์ดได้" onRetry={load} />;
  if (!summary) return <LoadingState />;

  const cards = [
    { label: 'ผู้ป่วยทั้งหมด', value: summary.totalPatients, icon: Users },
    { label: 'พยาบาลทั้งหมด', value: summary.totalNurses, icon: Stethoscope },
    { label: 'รออนุมัติพยาบาล', value: summary.pendingApproval, icon: UserCheck, warn: true },
    { label: 'Assignment ที่ใช้งาน', value: summary.activeAssignments, icon: Link2 },
    { label: 'คำขอข้อมูล', value: summary.dataDeletionRequests, icon: FileText, warn: true },
    { label: 'System Alerts', value: summary.systemAlerts, icon: BellRing, danger: true },
  ];

  return (
    <div className="admin-dashboard">
      <h1 className="page-title">แดชบอร์ดผู้ดูแลระบบ</h1>
      <p className="page-subtitle">ภาพรวมการใช้งานระบบ Telenursing</p>
      <div className="admin-overview-grid">
        {cards.map(({ label, value, icon: Icon, warn, danger }) => (
          <div key={label} className={`admin-overview-card ${warn ? 'warn' : ''} ${danger ? 'danger' : ''}`}>
            <span className="overview-icon" aria-hidden="true"><Icon size={24} /></span>
            <span className="overview-value">{value ?? 0}</span>
            <span className="overview-label">{label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
