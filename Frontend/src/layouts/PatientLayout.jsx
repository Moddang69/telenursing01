import React from 'react';
import { Outlet } from 'react-router-dom';
import { Home, FileText, Heart, User } from 'lucide-react';
import AppShell from './AppShell.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { ROUTES } from '../constants/routes.js';

const navItems = [
  { to: ROUTES.PATIENT_HOME, label: 'หน้าหลัก', icon: Home },
  { to: ROUTES.PATIENT_HEALTH_LOG, label: 'บันทึกสุขภาพ', icon: FileText },
  { to: ROUTES.PATIENT_MY_CARE, label: 'การดูแลของฉัน', icon: Heart },
  { to: ROUTES.PATIENT_PROFILE, label: 'โปรไฟล์', icon: User },
];

export default function PatientLayout({ title }) {
  const { user } = useAuth();

  // แชทอยู่ที่ไอคอนบน Header (พร้อม badge ข้อความที่ยังไม่ได้อ่าน) — เปิดได้เมื่อมีพยาบาลผู้ดูแลแล้วเท่านั้น
  const chat = user?.hasAssignment
    ? { to: ROUTES.PATIENT_CHAT, patientId: user.roleRefId }
    : null;

  return (
    <AppShell title={title} chat={chat} navItems={navItems} roleLabel="ผู้ป่วย" userName={user?.name}>
      <Outlet />
    </AppShell>
  );
}
