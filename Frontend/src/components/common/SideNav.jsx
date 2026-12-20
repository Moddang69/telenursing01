import React from 'react';
import { NavLink } from 'react-router-dom';
import { HeartPulse } from 'lucide-react';
import './SideNav.css';

/**
 * SideNav — เมนูด้านข้างสำหรับจอ Desktop (ใช้ร่วม Patient / Caregiver / Nurse / Admin)
 * จอเล็กจะซ่อนไว้แล้วใช้ BottomNav แทน (รายการเมนูชุดเดียวกัน)
 * @param {Array<{to:string,label:string,icon:React.ComponentType}>} items
 * @param {string} roleLabel  ป้ายบทบาท เช่น "ผู้ป่วย"
 * @param {string} [userName]
 * @param {React.ReactNode} [footer]  ปุ่มท้ายเมนู (เช่น ออกจากระบบ)
 */
export default function SideNav({ items, roleLabel, userName, footer, drawer = false, open = false, onClose }) {
  // drawer = ใช้เป็นเมนูเลื่อนออกมาบนจอเล็ก (Admin ที่มีเมนูมากเกินกว่า BottomNav)
  return (
    <>
    {drawer && open && <div className="side-nav-scrim" onClick={onClose} aria-hidden="true" />}
    <aside id={drawer ? 'admin-drawer' : undefined} className={`side-nav ${drawer ? 'side-nav--drawer' : ''} ${open ? 'is-open' : ''}`}>
      <div className="side-nav-brand">
        <span className="side-nav-logo" aria-hidden="true"><HeartPulse size={24} /></span>
        <div>
          <p className="side-nav-name">Telenursing</p>
          {roleLabel && <p className="side-nav-role">{roleLabel}</p>}
        </div>
      </div>

      <nav className="side-nav-list" aria-label="เมนูหลัก">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) => `side-nav-item ${isActive ? 'active' : ''}`}
              onClick={onClose}
            >
              <span className="side-nav-icon" aria-hidden="true"><Icon size={22} /></span>
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <div className="side-nav-footer">
        {userName && <p className="side-nav-user" title={userName}>{userName}</p>}
        {footer}
      </div>
    </aside>
    </>
  );
}
