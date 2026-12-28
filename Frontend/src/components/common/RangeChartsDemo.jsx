import React, { useMemo } from 'react';
import HealthOverview from './HealthOverview.jsx';
import { buildMockHealth } from '../../data/mockRangeChartData.js';

/** ดูตัวอย่างกราฟด้วยข้อมูลจำลอง — ใช้ชั่วคราวเพื่อพรีวิว (ไม่มีเส้นทางในแอป) */
export default function RangeChartsDemo() {
  const health = useMemo(() => buildMockHealth(), []);
  return (
    <div style={{ maxWidth: 720, margin: '0 auto', padding: 16 }}>
      <HealthOverview health={health} />
    </div>
  );
}