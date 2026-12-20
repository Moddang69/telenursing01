import React from 'react';
import StatusBadge from './StatusBadge.jsx';
import './DataCard.css';

/**
 * DataCard — ค่าล่าสุดของตัวชี้วัด 1 รายการ
 * icon (optional): คอมโพเนนต์จาก lucide-react — ใช้ไลบรารีไอคอนเดิมของโปรเจกต์
 * ระดับสถานะแสดงด้วย "ข้อความ + ไอคอน" ใน StatusBadge เสมอ (สีเป็นเพียงตัวช่วย)
 */
export default function DataCard({ title, value, unit, dateTime, status, trendSummary, onClick, icon: Icon, selected = false }) {
  const level = String(status || 'NORMAL').toLowerCase();
  return (
    <button
      className={`data-card data-card--${level} ${selected ? 'is-selected' : ''}`}
      onClick={onClick}
      type="button"
      aria-pressed={selected}
    >
      <div className="data-card-header">
        <span className="data-card-title">
          {Icon && <span className="data-card-icon" aria-hidden="true"><Icon size={20} /></span>}
          {title}
        </span>
        <StatusBadge status={status} />
      </div>
      <div className="data-card-value">
        {value ?? '--'} <span className="data-card-unit">{unit}</span>
      </div>
      <div className="data-card-footer">
        <span>{dateTime || 'ยังไม่มีข้อมูล'}</span>
        {trendSummary && <span className="data-card-trend">{trendSummary}</span>}
      </div>
    </button>
  );
}
