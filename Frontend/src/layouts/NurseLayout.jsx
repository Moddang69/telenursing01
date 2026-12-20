import React from 'react';
import { Outlet } from 'react-router-dom';
import { Home, Calendar, BarChart3, User } from 'lucide-react';
import AppShell from './AppShell.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { ROUTES } from '../constants/routes.js';

const navItems = [
  { to: ROUTES.NURSE_HOME, label: 'หน้าหลัก', icon: Home },
  { to: ROUTES.NURSE_APPOINTMENTS, label: 'นัดหมาย', icon: Calendar },
  { to: ROUTES.NURSE_HISTORY, label: 'History', icon: BarChart3 },
  { to: ROUTES.NURSE_PROFILE, label: 'โปรไฟล์', icon: User },
];

export default function NurseLayout() {
  const { user } = useAuth();
  // ปุ่มแชทบน Header ของพยาบาล: เข้ารายการแชทของผู้ป่วยหลายคน + badge ข้อความที่ยังไม่อ่านรวม
  const chat = { to: ROUTES.NURSE_CHAT, mode: 'nurse' };

  return (
    <AppShell title="Telenursing — พยาบาล" chat={chat} navItems={navItems} roleLabel="พยาบาล" userName={user?.name}>
      <Outlet />
    </AppShell>
  );
}
