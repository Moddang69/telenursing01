import React, { useEffect, useState } from 'react';
import { Outlet } from 'react-router-dom';
import { BarChart3, Stethoscope, Users, UserCog, Handshake, FileText, ScrollText, PhoneOff, LogOut, Menu, HeartPulse } from 'lucide-react';
import NotificationBell from '../components/common/NotificationBell.jsx';
import LanguageSwitcher from '../components/common/LanguageSwitcher.jsx';
import SideNav from '../components/common/SideNav.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { ROUTES } from '../constants/routes.js';
import './AppShell.css';
import './AdminLayout.css';

const navItems = [
  { to: ROUTES.ADMIN_DASHBOARD, label: 'แดชบอร์ด', icon: BarChart3 },
  { to: ROUTES.ADMIN_NURSES, label: 'จัดการพยาบาล', icon: Stethoscope },
  { to: ROUTES.ADMIN_PATIENTS, label: 'จัดการผู้ป่วย', icon: Users },
  { to: ROUTES.ADMIN_CAREGIVERS, label: 'จัดการผู้ดูแล', icon: UserCog },
  { to: ROUTES.ADMIN_CAREGIVER_LINKS, label: 'อนุมัติผู้ดูแล', icon: Handshake },
  { to: ROUTES.ADMIN_DATA_REQUESTS, label: 'คำขอข้อมูล', icon: FileText },
  { to: ROUTES.ADMIN_AUTO_CLOSED_CALLS, label: 'คอลที่ปิดอัตโนมัติ', icon: PhoneOff },
  { to: ROUTES.ADMIN_AUDIT_LOGS, label: 'Audit Log', icon: ScrollText },
];

export default function AdminLayout() {
  const { user, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);

  // Esc ปิดเมนูบนจอเล็ก
  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setMenuOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  return (
    <div className="app-shell admin-shell">
      <a className="skip-link" href="#main-content">ข้ามไปยังเนื้อหาหลัก</a>
      <SideNav
        items={navItems}
        roleLabel="ผู้ดูแลระบบ"
        userName={user?.name}
        drawer
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        footer={(
          <>
          <LanguageSwitcher />
          <button type="button" className="btn-secondary btn-full" onClick={logout}>
            <LogOut size={20} aria-hidden="true" /> ออกจากระบบ
          </button>
          </>
        )}
      />
      <div className="app-shell-main">
        <header className="admin-topbar">
          <button
            type="button"
            className="header-icon-btn"
            aria-label="เปิดเมนู"
            aria-expanded={menuOpen}
            aria-controls="admin-drawer"
            onClick={() => setMenuOpen(true)}
          >
            <Menu size={24} aria-hidden="true" />
          </button>
          <span className="admin-topbar-title"><HeartPulse size={20} aria-hidden="true" /> Telenursing Admin</span>
          <NotificationBell />
          <span className="admin-topbar-lang"><LanguageSwitcher variant="icon" /></span>
        </header>
        <main id="main-content" className="app-shell-content app-shell-content--wide">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
