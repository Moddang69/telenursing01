import React, { useEffect, useState } from 'react';
import { ScrollText, Search } from 'lucide-react';
import { adminService } from '../../services/adminService.js';
import LoadingState from '../../components/common/LoadingState.jsx';
import ErrorState from '../../components/common/ErrorState.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import Pagination, { usePagination } from '../../components/common/Pagination.jsx';
import './AdminAuditLogPage.css';

export default function AdminAuditLogPage() {
  const [logs, setLogs] = useState(null);
  const [query, setQuery] = useState('');
  const [error, setError] = useState(false);

  const load = () => {
    setError(false);
    adminService.getAuditLogs()
      .then(setLogs)
      .catch((err) => {
        console.error('AdminAuditLogPage load error:', err);
        setError(true);
      });
  };

  useEffect(() => { load(); }, []);

  const filteredAll = (logs || []).filter(
    (l) => l.user.toLowerCase().includes(query.toLowerCase()) || l.action.toLowerCase().includes(query.toLowerCase())
  );
  const ordered = [...filteredAll].reverse();
  const { pageItems, page, setPage, totalPages } = usePagination(ordered, 15);

  if (error) return <ErrorState message="ไม่สามารถโหลด Audit Log ได้" onRetry={load} />;
  if (!logs) return <LoadingState />;

  const filtered = filteredAll;

  return (
    <div className="admin-audit-page">
      <h1 className="page-title">Audit Log</h1>
      <p className="page-subtitle">บันทึกการใช้งานระบบ เรียงจากล่าสุด</p>
      <div className="toolbar">
        <div className="search-field">
          <Search size={20} aria-hidden="true" />
          <input type="search" aria-label="ค้นหา Audit Log" placeholder="ค้นหาผู้ใช้งานหรือ Action" value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }} />
        </div>
      </div>
      {filtered.length === 0 ? (
        <EmptyState icon={ScrollText} title="ไม่พบข้อมูล Audit Log" />
      ) : (
        <>
        <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr><th scope="col">ผู้ใช้งาน</th><th scope="col">Action</th><th scope="col">Target</th><th scope="col">วันที่/เวลา</th><th scope="col">ผลลัพธ์</th></tr>
          </thead>
          <tbody>
            {pageItems.map((log) => (
              <tr key={log.id}>
                <td>{log.user}</td>
                <td>{log.action}</td>
                <td>{log.target}</td>
                <td>{log.datetime}</td>
                <td><span className="audit-result-tag">{log.result}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
        <Pagination page={page} totalPages={totalPages} total={filtered.length} onPage={setPage} />
        </>
      )}
    </div>
  );
}