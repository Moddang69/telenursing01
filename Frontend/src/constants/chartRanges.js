import { getRange } from './healthRanges.js';

/**
 * chartRanges.js — ตั้งค่ากราฟแท่งลอย (Range Bar / Floating Bar) ของข้อมูลสุขภาพที่ผู้ป่วยบันทึกเป็น "ช่วง"
 *
 * - BAR_BOUNDS: ขอบเขต [ล่าง, บน] ที่ใช้ "วาดแท่ง" ของแต่ละช่วงที่ผู้ป่วยเลือก
 *   (บางช่วงเป็นปลายเปิด เช่น "ต่ำกว่า 70" / "250 ขึ้นไป" จึงกำหนดขอบเขตสมมติเพื่อการวาดเท่านั้น — ห้ามแสดงให้ผู้ใช้เห็น)
 * - สีของแท่งมาจาก severity ใน HEALTH_RANGES (healthRanges.js) โดยตรง จึงไม่มีการประเมินระดับซ้ำ:
 *   NORMAL = เขียว, WARNING = เหลือง, HIGH = ส้ม, CRITICAL = แดง
 */
export const BAR_BOUNDS = {
  smbg: {
    glu_lt70: [40, 70],
    glu_70_99: [70, 99],
    glu_100_125: [100, 125],
    glu_126_249: [126, 249],
    glu_gte250: [250, 290],
  },
  systolic: {
    sys_lt90: [60, 90],
    sys_90_120: [90, 120],
    sys_121_139: [121, 139],
    sys_gte140: [140, 175],
  },
  diastolic: {
    dia_lt60: [40, 60],
    dia_60_80: [60, 80],
    dia_81_89: [81, 89],
    dia_gte90: [90, 115],
  },
  pulse: {
    pulse_lt60: [35, 60],
    pulse_60_100: [60, 100],
    pulse_gt100: [100, 135],
  },
  hba1c: {
    a1c_lt57: [4.5, 5.7],
    a1c_57_64: [5.7, 6.4],
    a1c_65_69: [6.5, 6.9],
    a1c_70_89: [7.0, 8.9],
    a1c_gte90: [9.0, 10.5],
  },
  ldl: {
    ldl_lt100: [60, 100],
    ldl_100_129: [100, 129],
    ldl_130_159: [130, 159],
    ldl_160_189: [160, 189],
    ldl_gte190: [190, 230],
  },
};

/** แกน Y ของแต่ละกราฟ (ความดันตัวบน/ล่างใช้แกนเดียวกัน) */
export const CHART_AXES = {
  smbg: { domain: [40, 300], ticks: [50, 100, 150, 200, 250, 300] },
  bp: { domain: [40, 180], ticks: [40, 60, 80, 100, 120, 140, 160, 180] },
  pulse: { domain: [30, 140], ticks: [40, 60, 80, 100, 120, 140] },
  hba1c: { domain: [4, 11], ticks: [4, 5, 6, 7, 8, 9, 10, 11] },
  ldl: { domain: [50, 240], ticks: [50, 100, 150, 200] },
};

/** เส้นอ้างอิงบาง ๆ (เส้นประ) — ความดัน: 120 และ 80 แทนการระบายสีโซนพื้นหลัง */
export const BP_REF_LINES = [
  { value: 120, label: '120' },
  { value: 80, label: '80' },
];

export const STATUS_TEXT = { NORMAL: 'ปกติ', WARNING: 'เฝ้าระวัง', HIGH: 'สูง', CRITICAL: 'วิกฤต' };
export const STATUS_ORDER = ['NORMAL', 'WARNING', 'HIGH', 'CRITICAL'];

/**
 * สร้างข้อมูลแท่ง 1 แท่งจาก "คีย์ช่วงที่ผู้ป่วยเลือก"
 * @returns {{lo:number, hi:number, severity:string, label:string}|null}  null = ไม่มีคีย์/ไม่รู้จักช่วง (ไม่วาดแท่ง)
 * label = ข้อความช่วงจริงที่ผู้ป่วยเลือก (เช่น "100 – 125") ใช้ใน Tooltip — ไม่ใช่ขอบเขตที่ใช้วาด
 */
export function getBar(metric, rangeKey, label) {
  const bounds = BAR_BOUNDS[metric]?.[rangeKey];
  const range = getRange(metric, rangeKey);
  if (!bounds || !range) return null;
  return { lo: bounds[0], hi: bounds[1], severity: range.severity, label: label || range.short };
}