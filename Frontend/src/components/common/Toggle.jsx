import React from 'react';
import './Toggle.css';

/**
 * Toggle — สวิตช์เปิด/ปิดมาตรฐาน (role="switch")
 * รางสวิตช์ 52×30px ส่วนพื้นที่กดสูง ≥ 48px; สถานะแสดงด้วยตำแหน่งปุ่มวงกลม + สี (ไม่พึ่งสีอย่างเดียว)
 * ใช้ aria-label หรือ aria-labelledby เพื่อบอกว่าสวิตช์ควบคุมอะไร
 */
export default function Toggle({ checked, onChange, disabled = false, label, labelledBy, id }) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      aria-labelledby={labelledBy}
      disabled={disabled}
      className={`toggle ${checked ? 'is-on' : ''}`}
      onClick={() => onChange(!checked)}
    >
      <span className="toggle-track" aria-hidden="true"><span className="toggle-thumb" /></span>
    </button>
  );
}
