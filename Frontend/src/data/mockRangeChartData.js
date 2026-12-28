/**
 * mockRangeChartData.js — ข้อมูลตัวอย่างสำหรับดูตัวอย่างกราฟแท่งลอย (ไม่ได้ใช้ในแอปจริง)
 * รูปแบบเดียวกับที่ healthService ส่งให้ HealthOverview: { smbg[], bp[], hba1c[], ldl[] } เรียงเก่า -> ใหม่
 * วันที่คิดย้อนหลังจากวันนี้ จึงแสดงผลได้ทั้งตัวเลือก 7 / 14 / 30 วัน
 */
const iso = (daysAgo) => {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export function buildMockHealth() {
  // น้ำตาล (SMBG) 7 วัน — ครบทั้ง 5 ช่วง
  const smbgSeq = [
    ['glu_70_99', '70 – 99', 'NORMAL', '07:10'], ['glu_100_125', '100 – 125', 'NORMAL', '07:05'],
    ['glu_126_249', '126 – 249', 'WARNING', '08:20'], ['glu_gte250', '250 ขึ้นไป', 'CRITICAL', '07:40'],
    ['glu_100_125', '100 – 125', 'NORMAL', '07:15'], ['glu_lt70', 'ต่ำกว่า 70', 'CRITICAL', '06:50'],
    ['glu_70_99', '70 – 99', 'NORMAL', '07:00'],
  ];
  const smbg = smbgSeq.map(([rangeKey, rangeLabel, severity, time], i) => ({ id: `s${i}`, date: iso(6 - i), time, rangeKey, rangeLabel, severity }));

  // ความดัน + ชีพจร 7 วัน
  const bpSeq = [
    ['sys_90_120', '90 – 120', 'dia_60_80', '60 – 80', 'pulse_60_100', '60 – 100', 'NORMAL'],
    ['sys_121_139', '121 – 139', 'dia_81_89', '81 – 89', 'pulse_60_100', '60 – 100', 'WARNING'],
    ['sys_gte140', '140 ขึ้นไป', 'dia_gte90', '90 ขึ้นไป', 'pulse_gt100', 'มากกว่า 100', 'HIGH'],
    ['sys_lt90', 'ต่ำกว่า 90', 'dia_lt60', 'ต่ำกว่า 60', 'pulse_lt60', 'ต่ำกว่า 60', 'WARNING'],
    ['sys_90_120', '90 – 120', 'dia_60_80', '60 – 80', 'pulse_60_100', '60 – 100', 'NORMAL'],
    ['sys_121_139', '121 – 139', 'dia_60_80', '60 – 80', 'pulse_60_100', '60 – 100', 'WARNING'],
    ['sys_gte140', '140 ขึ้นไป', 'dia_81_89', '81 – 89', 'pulse_60_100', '60 – 100', 'HIGH'],
  ];
  const bp = bpSeq.map(([systolicRangeKey, systolicLabel, diastolicRangeKey, diastolicLabel, pulseRangeKey, pulseLabel, severity], i) => ({
    id: `b${i}`, date: iso(6 - i), time: '08:30', systolicRangeKey, systolicLabel, diastolicRangeKey, diastolicLabel, pulseRangeKey, pulseLabel, severity,
  }));

  // HbA1c / LDL — ผลตรวจห่างกัน (ไม่มีเวลา) ครอบคลุมทุกช่วง
  const a1c = [['a1c_lt57', 'ต่ำกว่า 5.7', 'NORMAL', 28], ['a1c_57_64', '5.7 – 6.4', 'NORMAL', 23], ['a1c_65_69', '6.5 – 6.9', 'WARNING', 18], ['a1c_70_89', '7.0 – 8.9', 'HIGH', 9], ['a1c_gte90', '9.0 ขึ้นไป', 'CRITICAL', 3]];
  const hba1c = a1c.map(([rangeKey, rangeLabel, severity, ago], i) => ({ id: `h${i}`, date: iso(ago), rangeKey, rangeLabel, severity }));
  const l = [['ldl_lt100', 'ต่ำกว่า 100', 'NORMAL', 27], ['ldl_100_129', '100 – 129', 'NORMAL', 21], ['ldl_130_159', '130 – 159', 'WARNING', 14], ['ldl_160_189', '160 – 189', 'HIGH', 7], ['ldl_gte190', '190 ขึ้นไป', 'CRITICAL', 2]];
  const ldl = l.map(([rangeKey, rangeLabel, severity, ago], i) => ({ id: `l${i}`, date: iso(ago), rangeKey, rangeLabel, severity }));

  return { smbg, bp, hba1c, ldl };
}