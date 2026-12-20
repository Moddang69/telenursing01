import React, { useEffect, useState } from 'react';
import { UserCheck, Search } from 'lucide-react';
import { nurseService } from '../../services/nurseService.js';
import PatientListCard from '../../components/nurse/PatientListCard.jsx';
import LoadingState from '../../components/common/LoadingState.jsx';
import ErrorState from '../../components/common/ErrorState.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import Pagination, { usePagination } from '../../components/common/Pagination.jsx';
import './NursePatientListPage.css';

export default function NursePatientListPage() {
  const [patients, setPatients] = useState(null);
  const [query, setQuery] = useState('');
  const [error, setError] = useState(false);

  const load = React.useCallback(() => {
    setError(false);
    nurseService.getAssignedPatients().then(setPatients).catch((err) => {
      console.error('NursePatientListPage load error:', err);
      setError(true);
    });
  }, []);

  useEffect(() => { load(); }, [load]);

  const q = query.trim().toLowerCase();
  const filtered = (patients || []).filter((p) => !q || `${p.name} ${p.hn}`.toLowerCase().includes(q));
  const { pageItems, page, setPage, totalPages } = usePagination(filtered, 10);

  if (error) return <ErrorState message="ไม่สามารถโหลดรายชื่อผู้ป่วยได้" onRetry={load} />;
  if (!patients) return <LoadingState />;
  if (patients.length === 0) return <EmptyState icon={UserCheck} title="ยังไม่มีผู้ป่วยในความดูแล" />;

  return (
    <div className="patient-list-page">
      <h1 className="page-title">ผู้ป่วยในความดูแล</h1>
      <p className="page-subtitle">เรียงตามความเร่งด่วนของค่าสุขภาพ</p>
      <div className="toolbar">
        <div className="search-field">
          <Search size={20} aria-hidden="true" />
          <input type="search" aria-label="ค้นหาผู้ป่วย" placeholder="ค้นหาชื่อหรือ HN" value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }} />
        </div>
      </div>
      {filtered.length === 0 ? (
        <EmptyState icon={Search} title="ไม่พบผู้ป่วยที่ค้นหา" />
      ) : (
        <div className="patient-card-list">
          {pageItems.map((p) => <PatientListCard key={p.patientId} patient={p} showChat />)}
        </div>
      )}
      <Pagination page={page} totalPages={totalPages} total={filtered.length} onPage={setPage} />
    </div>
  );
}
