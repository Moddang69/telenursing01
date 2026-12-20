import React from 'react';
import Header from '../components/common/Header.jsx';
import BottomNav from '../components/common/BottomNav.jsx';
import SideNav from '../components/common/SideNav.jsx';
import './AppShell.css';

/**
 * AppShell — โครงหน้าเดียวกันของ Patient / Caregiver / Nurse
 *  - Desktop (≥1024px): SideNav ด้านซ้าย + Header + เนื้อหา
 *  - Tablet/Mobile: Header + เนื้อหา + BottomNav
 * ไม่มีตรรกะข้อมูล/สิทธิ์ — แต่ละ Layout เดิมยังเป็นผู้ตัดสินเรื่องสิทธิ์และการโหลดข้อมูล
 */
export default function AppShell({ title, chat, navItems, roleLabel, userName, banner, children }) {
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">ข้ามไปยังเนื้อหาหลัก</a>
      <SideNav items={navItems} roleLabel={roleLabel} userName={userName} />
      <div className="app-shell-main">
        <Header title={title} chat={chat} />
        {banner}
        <main id="main-content" className="app-shell-content">{children}</main>
      </div>
      <BottomNav items={navItems} />
    </div>
  );
}
