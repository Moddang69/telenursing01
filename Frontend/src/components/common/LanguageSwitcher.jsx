import React from 'react';
import { Languages } from 'lucide-react';
import { useAccessibility } from '../../context/AccessibilityContext.jsx';
import './LanguageSwitcher.css';

/**
 * LanguageSwitcher — สลับภาษาไทย / English
 *  variant="icon"      ปุ่มเดียวบน Header (แสดงภาษาที่จะสลับไป)
 *  variant="segmented" ปุ่มเลือก 2 ภาษา (หน้าตั้งค่า / เมนูข้าง / หน้าก่อนเข้าสู่ระบบ)
 * ป้ายภาษาใช้ translate="no" เพื่อไม่ให้ตัวแปลเปลี่ยนชื่อภาษา
 */
export default function LanguageSwitcher({ variant = 'segmented', className = '' }) {
  const { language, setLanguage } = useAccessibility();

  if (variant === 'icon') {
    const target = language === 'th' ? 'en' : 'th';
    return (
      <button
        type="button"
        translate="no"
        className={`header-icon-btn lang-icon-btn ${className}`}
        aria-label="Switch language / เปลี่ยนภาษา"
        title={target === 'en' ? 'English' : 'ไทย'}
        onClick={() => setLanguage(target)}
      >
        <Languages size={20} aria-hidden="true" />
        <span className="lang-icon-code">{target === 'en' ? 'EN' : 'TH'}</span>
      </button>
    );
  }

  return (
    <div className={`lang-switch ${className}`} role="group" aria-label="Language / ภาษา" translate="no">
      {[['th', 'ไทย'], ['en', 'English']].map(([code, label]) => (
        <button key={code} type="button" lang={code} aria-pressed={language === code} className={`lang-switch-btn ${language === code ? 'active' : ''}`} onClick={() => setLanguage(code)}>
          {label}
        </button>
      ))}
    </div>
  );
}
