import React, { useCallback, useEffect, useState } from 'react';
import { PhoneOff } from 'lucide-react';
import { adminService } from '../../services/adminService.js';
import LoadingState from '../../components/common/LoadingState.jsx';
import ErrorState from '../../components/common/ErrorState.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import { AUTO_END_LABEL } from '../../components/video/callCopy.js';

const name = (p) => (p ? `${p.firstName || ''} ${p.lastName || ''}`.trim() : '-');
const when = (d) => new Date(d).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' });

export default function AdminAutoClosedCallsPage() {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(false);
  const load = useCallback(() => {
    setError(false);
    adminService.getAutoClosedCalls().then(setRows).catch(() => setError(true));
  }, []);
  useEffect(() => { load(); }, [load]);

  if (error) return <ErrorState message="ไม่สามารถโหลดข้อมูลได้" onRetry={load} />;
  if (!rows) return <LoadingState />;

  return (
    <div className="auto-closed">
      <h1>วิดีโอคอลที่ปิดอัตโนมัติ</h1>
      {rows.length === 0 ? <EmptyState icon={PhoneOff} title="ยังไม่มีรายการ" /> : (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead><tr><th>เวลานัด</th><th>เวลาปิด</th><th>ผู้ป่วย</th><th>พยาบาล</th><th>เหตุผล</th><th>รหัสนัดหมาย</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r._id}>
                  <td>{when(r.dueDateTime)}</td>
                  <td>{when(r.autoClose.at)}</td>
                  <td>{name(r.patientId)}{r.patientId?.hn ? ` (${r.patientId.hn})` : ''}</td>
                  <td>{name(r.nurseId)}</td>
                  <td>{AUTO_END_LABEL[r.autoClose.reason] || r.autoClose.reason}</td>
                  <td>{r._id}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
