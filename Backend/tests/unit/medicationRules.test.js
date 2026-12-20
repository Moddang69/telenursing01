import {
  bangkokParts, shiftDate, isDueOn, buildDaySchedule, computeAdherence, computeMedicationAlerts, isRecordReminderDue,
} from '../../src/services/medicationRules.js';

const at = (hhmmBangkok, date = '2026-12-14') => {
  const [h, m] = hhmmBangkok.split(':').map(Number);
  return new Date(Date.UTC(...date.split('-').map((x, i) => (i === 1 ? Number(x) - 1 : Number(x))), h - 7, m)); // เวลาไทย -> UTC
};
const med = (over = {}) => ({ _id: 'm1', patientId: 'p1', name: 'Metformin', dosage: '500 mg', times: ['08:00', '20:00'], active: true, createdAt: at('00:00', '2026-12-01'), ...over });

describe('medicationRules (เวลาประเทศไทย)', () => {
  test('bangkokParts ข้ามเที่ยงคืนตามเวลาไทย: 17:30 UTC = 00:30 วันถัดไป', () => {
    expect(bangkokParts(new Date('2026-12-14T17:30:00Z'))).toEqual({ date: '2026-12-15', minutes: 30 });
  });

  test('shiftDate ข้ามเดือน/ปี', () => {
    expect(shiftDate('2026-01-01', -1)).toBe('2025-12-31');
    expect(shiftDate('2026-02-28', 1)).toBe('2026-03-01');
  });

  test('isDueOn: ไม่กินก่อนวันเริ่ม/หลังวันสิ้นสุด/เมื่อหยุดใช้', () => {
    const m = med({ startDate: new Date('2026-12-10T00:00:00Z'), endDate: new Date('2026-12-12T00:00:00Z') });
    expect(isDueOn(m, '2026-12-09')).toBe(false);
    expect(isDueOn(m, '2026-12-11')).toBe(true);
    expect(isDueOn(m, '2026-12-13')).toBe(false);
    expect(isDueOn(med({ active: false }), '2026-12-14')).toBe(false);
  });

  test('buildDaySchedule: taken/skipped/pending และ overdue เฉพาะที่เลยเวลา 60 นาที', () => {
    const now = at('09:30');
    const rows = buildDaySchedule({ medications: [med()], logs: [{ _id: 'l1', medicationId: 'm1', date: '2026-12-14', time: '08:00', status: 'taken' }], date: '2026-12-14', now });
    expect(rows.map((r) => [r.time, r.status, r.overdue])).toEqual([['08:00', 'taken', false], ['20:00', 'pending', false]]);
    const late = buildDaySchedule({ medications: [med()], logs: [], date: '2026-12-14', now });
    expect(late[0]).toMatchObject({ time: '08:00', status: 'pending', overdue: true }); // 09:30 เลย 08:00 เกิน 60 นาที
    const yesterday = buildDaySchedule({ medications: [med()], logs: [], date: '2026-12-13', now });
    expect(yesterday.every((r) => r.overdue)).toBe(true);
  });

  test('computeAdherence นับเฉพาะมื้อที่ถึงเวลาแล้ว และยาที่เพิ่มหลังวันนั้นไม่ถูกนับ', () => {
    const now = at('12:00'); // วันนี้ถึงแค่มื้อ 08:00
    const m = med({ createdAt: at('00:00', '2026-12-13') }); // เพิ่มเมื่อวาน
    const logs = [
      { medicationId: 'm1', date: '2026-12-13', time: '08:00', status: 'taken' },
      { medicationId: 'm1', date: '2026-12-13', time: '20:00', status: 'skipped' },
      { medicationId: 'm1', date: '2026-12-14', time: '08:00', status: 'taken' },
    ];
    const r = computeAdherence({ medications: [m], logs, days: 7, now });
    expect(r).toMatchObject({ expected: 3, taken: 2, skipped: 1, missed: 0, percent: 67 });
    expect(computeAdherence({ medications: [], logs: [], days: 7, now }).percent).toBeNull();
  });

  test('computeMedicationAlerts: เตือนภายใน 30 นาที, แจ้งผู้ดูแลช่วง 2–3 ชม., ไม่แจ้งถ้ายืนยันแล้ว', () => {
    const base = { medications: [med({ times: ['08:00'] })], logs: [] };
    expect(computeMedicationAlerts({ ...base, now: at('07:59') })).toEqual({ reminders: [], missed: [] });
    expect(computeMedicationAlerts({ ...base, now: at('08:10') }).reminders).toHaveLength(1);
    expect(computeMedicationAlerts({ ...base, now: at('08:31') }).reminders).toHaveLength(0);
    expect(computeMedicationAlerts({ ...base, now: at('10:05') }).missed).toHaveLength(1);
    expect(computeMedicationAlerts({ ...base, now: at('11:05') }).missed).toHaveLength(0); // พ้นช่วงแล้ว ไม่แจ้งซ้ำ
    const confirmed = { medications: base.medications, logs: [{ medicationId: 'm1', date: '2026-12-14', time: '08:00', status: 'taken' }] };
    expect(computeMedicationAlerts({ ...confirmed, now: at('10:05') })).toEqual({ reminders: [], missed: [] });
  });

  test('isRecordReminderDue: ถึงเวลาแล้วไม่เกิน 60 นาที', () => {
    expect(isRecordReminderDue({ time: '09:00', now: at('08:59') })).toBe(false);
    expect(isRecordReminderDue({ time: '09:00', now: at('09:00') })).toBe(true);
    expect(isRecordReminderDue({ time: '09:00', now: at('10:00') })).toBe(true);
    expect(isRecordReminderDue({ time: '09:00', now: at('10:01') })).toBe(false);
  });
});
