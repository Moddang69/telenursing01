import React, { useMemo, useState } from 'react';
import { Droplet, Gauge, TestTube, Activity } from 'lucide-react';
import DataCard from './DataCard.jsx';
import RangeBarChart from './RangeBarChart.jsx';
import TrendSummary from './TrendSummary.jsx';
import { getBar, CHART_AXES, BP_REF_LINES } from '../../constants/chartRanges.js';
import './HealthOverview.css';

// 5 กราฟ: ความดันตัวบน/ตัวล่างอยู่กราฟเดียวกัน (แท่งคู่)
const CHART_TABS = [
  { key: 'smbg', label: 'น้ำตาล' },
  { key: 'bp', label: 'ความดัน' },
  { key: 'pulse', label: 'ชีพจร' },
  { key: 'hba1c', label: 'HbA1c' },
  { key: 'ldl', label: 'LDL' },
];

const last = (list) => (list && list.length ? list[list.length - 1] : undefined);
const withTime = (d) => ({ id: d.id, date: d.date, time: d.time });

/**
 * HealthOverview — การ์ดค่าล่าสุด + กราฟแท่งลอยช่วงค่า (ใช้ร่วมกันทั้งหน้าผู้ป่วย / ผู้ดูแล / พยาบาล)
 *
 * health: { smbg[], bp[], hba1c[], ldl[] } เรียงเก่า -> ใหม่ (จาก healthService) — แต่ละรายการมีคีย์ช่วงที่ผู้ใช้เลือก
 *   (rangeKey / systolicRangeKey / diastolicRangeKey / pulseRangeKey) และข้อความช่วง (rangeLabel / systolicLabel ...)
 * ระดับความรุนแรง/สีของแท่งมาจาก HEALTH_RANGES (ตามคีย์ช่วง) ไม่ประเมินซ้ำที่หน้าจอ
 */
export default function HealthOverview({ health }) {
  const [selected, setSelected] = useState('smbg');

  const latest = {
    smbg: last(health.smbg),
    bp: last(health.bp),
    hba1c: last(health.hba1c),
    ldl: last(health.ldl),
  };

  const charts = useMemo(
    () => ({
      smbg: {
        title: 'ระดับน้ำตาลในเลือด (SMBG)',
        unit: 'mg/dL',
        axis: CHART_AXES.smbg,
        series: [{ key: 'v', name: '' }],
        points: health.smbg.map((d) => ({ ...withTime(d), bars: { v: getBar('smbg', d.rangeKey, d.rangeLabel) } })),
      },
      bp: {
        title: 'ความดันโลหิต',
        unit: 'mmHg',
        axis: CHART_AXES.bp,
        series: [{ key: 'sys', name: 'ค่าบน (Systolic)' }, { key: 'dia', name: 'ค่าล่าง (Diastolic)' }],
        refLines: BP_REF_LINES,
        note: 'แท่งซ้าย = ค่าบน (Systolic) · แท่งขวา = ค่าล่าง (Diastolic) · เส้นประ = 120 และ 80',
        points: health.bp.map((d) => ({
          ...withTime(d),
          bars: { sys: getBar('systolic', d.systolicRangeKey, d.systolicLabel), dia: getBar('diastolic', d.diastolicRangeKey, d.diastolicLabel) },
        })),
      },
      pulse: {
        title: 'ชีพจร',
        unit: 'ครั้ง/นาที',
        axis: CHART_AXES.pulse,
        series: [{ key: 'v', name: '' }],
        points: health.bp.map((d) => ({ ...withTime(d), bars: { v: getBar('pulse', d.pulseRangeKey, d.pulseLabel) } })),
      },
      hba1c: {
        title: 'HbA1c',
        unit: '%',
        axis: CHART_AXES.hba1c,
        series: [{ key: 'v', name: '' }],
        points: health.hba1c.map((d) => ({ ...withTime(d), bars: { v: getBar('hba1c', d.rangeKey, d.rangeLabel) } })),
      },
      ldl: {
        title: 'LDL Cholesterol',
        unit: 'mg/dL',
        axis: CHART_AXES.ldl,
        series: [{ key: 'v', name: '' }],
        points: health.ldl.map((d) => ({ ...withTime(d), bars: { v: getBar('ldl', d.rangeKey, d.rangeLabel) } })),
      },
    }),
    [health]
  );

  const chart = charts[selected];

  return (
    <div className="health-overview">
      <TrendSummary smbg={health.smbg} />
      <div className="dashboard-grid">
        <DataCard
          title="ระดับน้ำตาล (SMBG)"
          icon={Droplet}
          selected={selected === 'smbg'}
          value={latest.smbg?.rangeLabel ?? latest.smbg?.value}
          unit="mg/dL"
          dateTime={latest.smbg?.date}
          status={latest.smbg?.severity || 'NORMAL'}
          onClick={() => setSelected('smbg')}
        />
        <DataCard
          title="ความดันโลหิต"
          icon={Gauge}
          selected={selected === 'bp' || selected === 'pulse'}
          value={
            latest.bp
              ? `${latest.bp.systolicLabel ?? latest.bp.systolic} / ${latest.bp.diastolicLabel ?? latest.bp.diastolic}`
              : null
          }
          unit="mmHg"
          dateTime={latest.bp?.date}
          status={latest.bp?.severity || 'NORMAL'}
          trendSummary={latest.bp?.pulseLabel ? `ชีพจร ${latest.bp.pulseLabel}` : undefined}
          onClick={() => setSelected('bp')}
        />
        <DataCard
          title="HbA1c"
          icon={TestTube}
          selected={selected === 'hba1c'}
          value={latest.hba1c?.rangeLabel ?? latest.hba1c?.value}
          unit="%"
          dateTime={latest.hba1c?.date}
          status={latest.hba1c?.severity || 'NORMAL'}
          onClick={() => setSelected('hba1c')}
        />
        <DataCard
          title="LDL Cholesterol"
          icon={Activity}
          selected={selected === 'ldl'}
          value={latest.ldl?.rangeLabel ?? latest.ldl?.value}
          unit="mg/dL"
          dateTime={latest.ldl?.date}
          status={latest.ldl?.severity || 'NORMAL'}
          onClick={() => setSelected('ldl')}
        />
      </div>

      <div className="tab-bar health-overview-tabs" role="tablist" aria-label="เลือกกราฟที่ต้องการดู">
        {CHART_TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={selected === t.key}
            className={`tab-btn ${selected === t.key ? 'active' : ''}`}
            onClick={() => setSelected(t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* key = เปลี่ยนกราฟแล้วรีเซ็ตตัวเลือก 7/14/30 วันและ Tooltip */}
      <RangeBarChart
        key={selected}
        title={chart.title}
        unit={chart.unit}
        domain={chart.axis.domain}
        ticks={chart.axis.ticks}
        series={chart.series}
        points={chart.points}
        refLines={chart.refLines}
        note={chart.note}
      />
    </div>
  );
}