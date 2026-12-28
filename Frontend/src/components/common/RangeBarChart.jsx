import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { STATUS_ORDER, STATUS_TEXT } from '../../constants/chartRanges.js';
import { formatThaiDate } from '../../utils/displayLabels.js';
import './ChartCard.css';
import './RangeBarChart.css';

const RANGES = [7, 14, 30];

/** ความกว้างของ container (px) — วาด SVG ตามขนาดจริง เพื่อไม่ให้ตัวหนังสือยืด/หด */
function useWidth(ref) {
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    setW(Math.round(el.clientWidth));
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return w;
}

const dayMonth = (date) => {
  const [, m, d] = String(date).slice(0, 10).split('-');
  return d && m ? `${d}/${m}` : String(date);
};
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * RangeBarChart — กราฟแท่งลอย (Floating / Range Bar) สำหรับข้อมูลที่บันทึกเป็น "ช่วง"
 * วาดแท่งครอบคลุมช่วง [lo, hi] ของค่าที่ผู้ป่วยเลือก — ไม่เฉลี่ย ไม่ลดเป็นจุดเดียว
 * สีแท่ง = ระดับสถานะ (เขียว ปกติ / เหลือง เฝ้าระวัง / ส้ม สูง / แดง วิกฤต) และบอกเป็นข้อความใน Tooltip + คำอธิบายสี
 *
 * props
 *  title, unit            หัวกราฟ / หน่วย
 *  domain [min,max]       ช่วงแกน Y        ticks  ค่าที่ติดป้ายบนแกน Y
 *  series [{key,name}]    1 ชุด = แท่งเดี่ยว; 2 ชุด = แท่งคู่ (Grouped) ซ้าย→ขวาตามลำดับ (เช่น ค่าบน, ค่าล่าง)
 *  points [{id,date,time?,bars:{[seriesKey]:{lo,hi,severity,label}|null}}]  เรียงเก่า→ใหม่
 *  refLines [{value,label}]  เส้นอ้างอิงเส้นประบาง ๆ (ไม่ระบายสีโซน)
 *  note                   ข้อความอธิบายการอ่านกราฟใต้คำอธิบายสี (เช่น แท่งซ้าย/ขวา)
 * Tooltip แสดง: วันที่ + เวลา, ข้อความช่วงจริงที่ผู้ป่วยเลือก + หน่วย + สถานะ — ไม่แสดงขอบเขตที่ใช้วาด
 */
export default function RangeBarChart({ title, unit, domain, ticks, series, points, refLines = [], note }) {
  const [days, setDays] = useState(7);
  const [active, setActive] = useState(null); // { i, key }
  const wrapRef = useRef(null);
  const width = useWidth(wrapRef);

  const filtered = useMemo(() => {
    const cutoff = new Date();
    cutoff.setHours(0, 0, 0, 0);
    cutoff.setDate(cutoff.getDate() - (days - 1));
    return points.filter(
      (p) => p.date && new Date(`${String(p.date).slice(0, 10)}T00:00:00`) >= cutoff && series.some((s) => p.bars[s.key])
    );
  }, [points, days, series]);

  const [min, max] = domain;
  const W = Math.max(width, 260);
  const H = W < 480 ? 250 : 290;
  const pad = { l: 42, r: 12, t: 22, b: 46 };
  const plotW = W - pad.l - pad.r;
  const plotH = H - pad.t - pad.b;
  const n = filtered.length;
  const slotW = n ? plotW / n : plotW;
  const k = series.length;
  const gap = 3;
  const bw = k === 1 ? clamp(slotW * 0.55, 4, 22) : clamp((slotW * 0.8 - gap * (k - 1)) / k, 3, 14);
  const groupW = k * bw + (k - 1) * gap;
  const y = (v) => pad.t + plotH * (1 - (v - min) / (max - min));
  const labelSkip = Math.max(1, Math.ceil(36 / slotW));

  const geom = (i, si) => {
    const cx = pad.l + slotW * (i + 0.5);
    const x = cx - groupW / 2 + si * (bw + gap);
    return { x, cx: x + bw / 2 };
  };

  const tip = (() => {
    if (!active || !filtered[active.i]) return null;
    const p = filtered[active.i];
    const bar = p.bars[active.key];
    if (!bar) return null;
    const si = series.findIndex((s) => s.key === active.key);
    const g = geom(active.i, si);
    return { p, bar, si, left: clamp(g.cx, 120, Math.max(120, W - 120)), top: y(bar.hi), bottom: y(bar.lo) };
  })();

  const summary = `กราฟแท่งช่วงค่า ${title} ${filtered.length} รายการ ข้อมูลเก่าอยู่ทางซ้าย ข้อมูลใหม่ล่าสุดอยู่ทางขวา`;
  const toggle = (i, key) => setActive((a) => (a && a.i === i && a.key === key ? null : { i, key }));

  return (
    <div className="chart-card range-bar-chart">
      <div className="chart-card-header">
        <h3>{title}</h3>
        <div className="chart-range-tabs">
          {RANGES.map((r) => (
            <button key={r} type="button" className={`chart-range-btn ${days === r ? 'active' : ''}`} aria-pressed={days === r} onClick={() => { setDays(r); setActive(null); }}>
              {`${r} วัน`}
            </button>
          ))}
        </div>
      </div>

      <div className="rbc-wrap" ref={wrapRef}>
        {n === 0 ? (
          <p className="chart-empty">ยังไม่มีข้อมูลในช่วงเวลานี้</p>
        ) : (
          <>
            <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="rbc-svg" role="img" aria-label={summary} onMouseLeave={() => setActive(null)}>
              <text x={pad.l - 6} y={10} textAnchor="end" className="rbc-unit">{unit}</text>

              {ticks.map((t) => (
                <g key={t}>
                  <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} className="rbc-grid" />
                  <text x={pad.l - 8} y={y(t) + 4} textAnchor="end" className="rbc-tick">{t}</text>
                </g>
              ))}

              {refLines.map((r) => (
                <g key={r.value}>
                  <line x1={pad.l} x2={W - pad.r} y1={y(r.value)} y2={y(r.value)} className="rbc-ref" />
                  <text x={W - pad.r} y={y(r.value) - 3} textAnchor="end" className="rbc-ref-label">{r.label}</text>
                </g>
              ))}

              <line x1={pad.l} x2={W - pad.r} y1={pad.t + plotH} y2={pad.t + plotH} className="rbc-axis" />

              {filtered.map((p, i) => (
                <g key={p.id ?? `${p.date}-${p.time}-${i}`}>
                  {series.map((s, si) => {
                    const bar = p.bars[s.key];
                    if (!bar) return null;
                    const { x } = geom(i, si);
                    const top = y(bar.hi);
                    const h = Math.max(y(bar.lo) - top, 3);
                    const isActive = active && active.i === i && active.key === s.key;
                    const text = `${formatThaiDate(p.date)}${p.time ? ` ${p.time}` : ''}: ${k > 1 ? `${s.name} ` : ''}${bar.label} ${unit} (${STATUS_TEXT[bar.severity]})`;
                    return (
                      <g key={s.key}>
                        {/* พื้นที่ชี้/แตะ กว้างกว่าแท่ง เพื่อให้ใช้งานง่ายบนมือถือ */}
                        <rect x={x - (slotW / k - bw) / 2 + 0.5} y={pad.t} width={Math.max(slotW / k - 1, bw)} height={plotH} className="rbc-hit"
                          onMouseEnter={() => setActive({ i, key: s.key })} onClick={() => toggle(i, s.key)} />
                        <rect x={x} y={top} width={bw} height={h} rx={Math.min(4, bw / 2)}
                          className={`rbc-bar rbc-bar--${bar.severity.toLowerCase()} ${isActive ? 'is-active' : ''}`}
                          tabIndex={0} role="img" aria-label={text}
                          onFocus={() => setActive({ i, key: s.key })} onBlur={() => setActive(null)}
                          onMouseEnter={() => setActive({ i, key: s.key })} onClick={() => toggle(i, s.key)}
                          onKeyDown={(e) => { if (e.key === 'Escape') setActive(null); }} />
                      </g>
                    );
                  })}
                  {i % labelSkip === 0 && (
                    <>
                      <text x={pad.l + slotW * (i + 0.5)} y={pad.t + plotH + 16} textAnchor="middle" className="rbc-xlabel">{dayMonth(p.date)}</text>
                      {p.time && slotW * labelSkip >= 34 && <text x={pad.l + slotW * (i + 0.5)} y={pad.t + plotH + 30} textAnchor="middle" className="rbc-xlabel rbc-xtime">{p.time}</text>}
                    </>
                  )}
                </g>
              ))}
            </svg>

            {tip && (
              <div className={`rbc-tooltip ${tip.top < 84 ? 'below' : ''}`} style={{ left: tip.left, top: tip.top < 84 ? tip.bottom + 8 : tip.top - 8 }} role="status">
                <strong>{formatThaiDate(tip.p.date)}{tip.p.time ? ` · ${tip.p.time}` : ''}</strong>
                <span className="rbc-tip-line">
                  <i className={`rbc-dot rbc-bar--${tip.bar.severity.toLowerCase()}`} aria-hidden="true" />
                  {k > 1 ? `${series[tip.si].name} ` : ''}{tip.bar.label} {unit} ({STATUS_TEXT[tip.bar.severity]})
                </span>
              </div>
            )}

            {/* ตารางข้อมูลสำหรับโปรแกรมอ่านหน้าจอ (ไม่แสดงบนหน้าจอ) */}
            {/* ห่อด้วย div: ถ้าใส่ sr-only ที่ <table> ตรง ๆ ตารางจะไม่หดเป็น 1px และดันหน้าให้ล้นจอ */}
            <div className="sr-only">
              <table>
                <caption>{summary}</caption>
                <thead><tr><th>วันที่</th>{series.map((s) => <th key={s.key}>{s.name || title}</th>)}</tr></thead>
                <tbody>
                  {filtered.map((p, i) => (
                    <tr key={i}>
                      <td>{formatThaiDate(p.date)}{p.time ? ` ${p.time}` : ''}</td>
                      {series.map((s) => {
                        const bar = p.bars[s.key];
                        return <td key={s.key}>{bar ? <>{bar.label} {unit} ({STATUS_TEXT[bar.severity]})</> : '-'}</td>;
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      <ul className="rbc-legend" aria-label="คำอธิบายสีของแท่ง">
        {STATUS_ORDER.map((s) => (
          <li key={s}><i className={`rbc-dot rbc-bar--${s.toLowerCase()}`} aria-hidden="true" />{STATUS_TEXT[s]}</li>
        ))}
      </ul>
      {note && <p className="rbc-note">{note}</p>}
    </div>
  );
}