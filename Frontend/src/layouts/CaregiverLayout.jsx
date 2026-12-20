import React, { useEffect, useState } from 'react';
import { Outlet, Navigate } from 'react-router-dom';
import { Home, FileText, Heart, User, UserRound } from 'lucide-react';
import AppShell from './AppShell.jsx';
import { caregiverService } from '../services/caregiverService.js';
import { useAuth } from '../context/AuthContext.jsx';
import { ROUTES } from '../constants/routes.js';
import LoadingState from '../components/common/LoadingState.jsx';
import './CaregiverLayout.css';

const navItems = [
  { to: ROUTES.CAREGIVER_HOME, label: 'หน้าหลัก', icon: Home },
  { to: ROUTES.CAREGIVER_HEALTH_LOG, label: 'บันทึกสุขภาพ', icon: FileText },
  { to: ROUTES.CAREGIVER_MY_CARE, label: 'การดูแลของฉัน', icon: Heart },
  { to: ROUTES.CAREGIVER_PROFILE, label: 'โปรไฟล์', icon: User },
];

export default function CaregiverLayout() {
  const { user } = useAuth();
  const [link, setLink] = useState(undefined);

  useEffect(() => {
    if (!user?.roleRefId) return;
    caregiverService.getLinkedPatient(user.roleRefId).then(setLink);
  }, [user]);

  if (link === undefined) return <LoadingState />;
  if (link === null) return <Navigate to={ROUTES.CAREGIVER_LINK_PATIENT} replace />;

  // แชทกลุ่ม (ผู้ป่วย/ผู้ดูแล/พยาบาล) — ผู้ดูแลที่เชื่อมโยงแล้วใช้ได้เสมอ ไม่ต้องรอสิทธิ์เพิ่ม
  const chat = { to: ROUTES.CAREGIVER_CHAT, patientId: link.patientId };

  return (
    <AppShell
      title="Telenursing — ผู้ดูแล"
      chat={chat}
      navItems={navItems}
      roleLabel="ผู้ดูแล"
      userName={user?.name}
      banner={(
        <div className="patient-context-banner" role="status">
          <UserRound size={18} aria-hidden="true" />
          <span>กำลังดูข้อมูลของผู้ป่วย: <strong>{link.patientName}</strong></span>
        </div>
      )}
    >
      <Outlet context={{ link }} />
    </AppShell>
  );
}
