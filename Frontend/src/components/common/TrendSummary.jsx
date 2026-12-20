import React from 'react';
import { TrendingUp, TrendingDown, Minus } from 'lucide-react';
import './TrendSummary.css';

const DAY = 86400000;
const avg = (a) => a.reduce((s, x) => s + x, 0) / a.length;

/**
 * TrendSummary — เปรียบเทียบค่าเฉลี่ยน้ำตาล 7 วันล่าสุดกับ 7 วันก่อนหน้า (ภาษาง่าย ๆ)
 * - คำนวณจากค่ากลางของช่วงที่บันทึก จึงเป็นค่า "โดยประมาณ"
 * - เป็นการสรุปแนวโน้มเท่านั้น ไม่ประเมินดี/ไม่ดี และไม่ใช้/ไม่เปลี่ยนเกณฑ์ทางคลินิก
 */
export default function TrendSummary({ smbg }) {
  const now = new Date(); now.setHours(0, 0, 0, 0);
  const t = now.getTime();
  const within = (d, from, to) => { const x = new Date(`${d}T00:00:00`).getTime(); return x > t - to * DAY && x <= t - from * DAY; };
  const cur = (smbg || []).filter((r) => r.value != null && within(r.date, -1, 7)).map((r) => r.value);
  const prev = (smbg || []).filter((r) => r.value != null && within(r.date, 7, 14)).map((r) => r.value);

  if (cur.length < 2 || prev.length < 2) return null;

  const a = avg(cur); const b = avg(prev);
  const change = (a - b) / b;
  const dir = change > 0.05 ? 'up' : change < -0.05 ? 'down' : 'flat';
  const Icon = { up: TrendingUp, down: TrendingDown, flat: Minus }[dir];
  const word = { up: 'สูงขึ้น', down: 'ลดลง', flat: 'ใกล้เคียงเดิม' }[dir];

  return (
    <div className="trend-summary" role="note">
      <Icon size={22} aria-hidden="true" />
      <p>
        ค่าน้ำตาลเฉลี่ย 7 วันล่าสุดประมาณ <strong>{Math.round(a)} mg/dL</strong> — <strong>{word}</strong>
        {dir !== 'flat' ? ' เมื่อเทียบกับ' : ' กับ'} 7 วันก่อนหน้า (ประมาณ {Math.round(b)} mg/dL)
      </p>
      <small>คำนวณโดยประมาณจากช่วงค่าที่บันทึก</small>
    </div>
  );
}
