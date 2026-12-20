import React from 'react';
import { Info } from 'lucide-react';
import { useAccessibility } from '../../context/AccessibilityContext.jsx';

/**
 * LegalNotice — แสดงเฉพาะเมื่อใช้ภาษาอังกฤษ: เนื้อหากฎหมาย/ความยินยอม/การรักษาความลับ แสดงเป็นภาษาไทยเท่านั้น
 * (คำแปลทางกฎหมายต้องผ่านการตรวจโดยผู้เชี่ยวชาญก่อน จึงไม่แปลเอง) — ข้อความในนี้เป็นภาษาอังกฤษจึงไม่ถูกตัวแปลแตะ
 */
export default function LegalNotice() {
  const { language } = useAccessibility();
  if (language !== 'en') return null;
  return (
    <p className="legal-notice" role="note" translate="no">
      <Info size={18} aria-hidden="true" /> The consent, privacy and confidentiality texts on this page are shown in Thai only.
      An official English version requires legal review.
    </p>
  );
}
