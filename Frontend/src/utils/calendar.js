/**
 * สร้างไฟล์ปฏิทิน (.ics) จากนัดหมาย — ทำงานฝั่งเบราว์เซอร์ทั้งหมด ไม่เรียก API
 * ใช้เวลาแบบ "floating" (เวลาท้องถิ่นของเครื่อง) ตรงกับเวลาที่แสดงในหน้านัดหมาย
 */
const pad = (n) => String(n).padStart(2, '0');
const esc = (t) => String(t ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

function stamp(d) {
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
}

/** date = 'YYYY-MM-DD', time = 'HH:mm' */
export function buildIcs({ id, title, date, time, durationMin = 30, description = '' }) {
  const [y, m, d] = String(date).slice(0, 10).split('-').map(Number);
  const [hh, mm] = String(time || '09:00').split(':').map(Number);
  const start = new Date(y, m - 1, d, hh, mm);
  if (Number.isNaN(start.getTime())) return null;
  const end = new Date(start.getTime() + durationMin * 60000);
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//TeleNursing//TH', 'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:telenursing-${id || stamp(start)}@telenursing`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(start)}`, `DTEND:${stamp(end)}`,
    `SUMMARY:${esc(title)}`, `DESCRIPTION:${esc(description)}`,
    'BEGIN:VALARM', 'TRIGGER:-PT30M', 'ACTION:DISPLAY', `DESCRIPTION:${esc(title)}`, 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n');
}

export function downloadIcs(args, filename = 'telenursing-appointment.ics') {
  const ics = buildIcs(args);
  if (!ics) return false;
  const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}
