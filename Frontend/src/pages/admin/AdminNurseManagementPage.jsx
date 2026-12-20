import React, { useEffect, useState } from 'react';
import { Search, Check, X, Ban, RotateCcw, Stethoscope } from 'lucide-react';
import { adminService } from '../../services/adminService.js';
import { NURSE_APPROVAL_STATUS } from '../../constants/statuses.js';
import { useNotification } from '../../context/NotificationContext.jsx';
import LoadingState from '../../components/common/LoadingState.jsx';
import ErrorState from '../../components/common/ErrorState.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import ConfirmDialog from '../../components/common/ConfirmDialog.jsx';
import Pagination, { usePagination } from '../../components/common/Pagination.jsx';
import './AdminNurseManagementPage.css';

const statusFilters = [
  { key: 'ALL', label: 'ทั้งหมด' },
  { key: NURSE_APPROVAL_STATUS.PENDING_APPROVAL, label: 'รออนุมัติ' },
  { key: NURSE_APPROVAL_STATUS.APPROVED, label: 'อนุมัติแล้ว' },
  { key: NURSE_APPROVAL_STATUS.REJECTED, label: 'ถูกปฏิเสธ' },
  { key: NURSE_APPROVAL_STATUS.SUSPENDED, label: 'ถูกระงับ' },
];
const STATUS_TEXT = Object.fromEntries(statusFilters.map((f) => [f.key, f.label]));
const ACTION = {
  approve: { label: 'อนุมัติ', tone: 'primary', needsReason: false, done: 'อนุมัติพยาบาลเรียบร้อยแล้ว' },
  reject: { label: 'ปฏิเสธ', tone: 'danger', needsReason: true, done: 'ปฏิเสธคำขอเรียบร้อยแล้ว' },
  suspend: { label: 'ระงับการใช้งาน', tone: 'danger', needsReason: true, done: 'ระงับการใช้งานเรียบร้อยแล้ว' },
  reactivate: { label: 'เปิดใช้งานอีกครั้ง', tone: 'primary', needsReason: false, done: 'เปิดใช้งานเรียบร้อยแล้ว' },
};

export default function AdminNurseManagementPage() {
  const { showToast } = useNotification();
  const [nurses, setNurses] = useState(null);
  const [filter, setFilter] = useState('ALL');
  const [query, setQuery] = useState('');
  const [confirmAction, setConfirmAction] = useState(null); // { nurse, action }
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  const load = () => {
    setError(false);
    adminService.getNurses()
      .then(setNurses)
      .catch((err) => {
        console.error('AdminNurseManagementPage load error:', err);
        setError(true);
      });
  };

  useEffect(() => { load(); }, []);

  const q = query.trim().toLowerCase();
  const filtered = (nurses || []).filter((n) => (filter === 'ALL' || n.approvalStatus === filter)
    && (!q || `${n.name} ${n.licenseNumber} ${n.hospital}`.toLowerCase().includes(q)));
  const { pageItems, page, setPage, totalPages } = usePagination(filtered, 10);

  if (error) return <ErrorState message="ไม่สามารถโหลดรายชื่อพยาบาลได้" onRetry={load} />;
  if (!nurses) return <LoadingState />;

  const closeDialog = () => { setConfirmAction(null); setReason(''); };

  const runAction = async () => {
    const { nurse, action } = confirmAction;
    setBusy(true);
    try {
      if (action === 'approve') await adminService.approveNurse(nurse.id);
      if (action === 'reject') await adminService.rejectNurse(nurse.id, reason);
      if (action === 'suspend') await adminService.suspendNurse(nurse.id, reason);
      if (action === 'reactivate') await adminService.reactivateNurse(nurse.id);
      showToast(ACTION[action].done, 'success');
      closeDialog();
      load();
    } catch (err) {
      console.error('Admin action failed:', err);
      showToast(`การดำเนินการล้มเหลว: ${err.message}`, 'error');
    } finally {
      setBusy(false);
    }
  };

  const spec = confirmAction ? ACTION[confirmAction.action] : null;

  return (
    <div className="admin-nurse-page">
      <h1 className="page-title">จัดการพยาบาล</h1>
      <p className="page-subtitle">อนุมัติ ปฏิเสธ หรือระงับบัญชีพยาบาล</p>

      <div className="toolbar">
        <div className="search-field">
          <Search size={20} aria-hidden="true" />
          <input type="search" aria-label="ค้นหาพยาบาล" placeholder="ค้นหาชื่อ เลขที่ใบอนุญาต หรือโรงพยาบาล" value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }} />
        </div>
      </div>

      <div className="filter-tabs" role="group" aria-label="กรองตามสถานะ">
        {statusFilters.map((f) => (
          <button key={f.key} type="button" aria-pressed={filter === f.key} className={`filter-tab ${filter === f.key ? 'active' : ''}`} onClick={() => { setFilter(f.key); setPage(1); }}>
            {f.label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <EmptyState icon={Stethoscope} title="ไม่พบพยาบาลตามเงื่อนไข" description="ลองเปลี่ยนตัวกรองหรือคำค้นหา" />
      ) : (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr><th scope="col">ชื่อ</th><th scope="col">เลขที่ใบอนุญาต</th><th scope="col">โรงพยาบาล</th><th scope="col">สถานะ</th><th scope="col">การจัดการ</th></tr>
            </thead>
            <tbody>
              {pageItems.map((n) => (
                <tr key={n.id}>
                  <td>{n.name}</td>
                  <td>{n.licenseNumber}</td>
                  <td>{n.hospital}</td>
                  <td><span className={`status-pill status-${n.approvalStatus.toLowerCase()}`}>{STATUS_TEXT[n.approvalStatus] || n.approvalStatus}</span></td>
                  <td className="action-cell">
                    {n.approvalStatus === NURSE_APPROVAL_STATUS.PENDING_APPROVAL && (
                      <>
                        <button className="btn-primary" onClick={() => setConfirmAction({ nurse: n, action: 'approve' })}><Check size={18} aria-hidden="true" />อนุมัติ</button>
                        <button className="btn-danger-outline" onClick={() => setConfirmAction({ nurse: n, action: 'reject' })}><X size={18} aria-hidden="true" />ปฏิเสธ</button>
                      </>
                    )}
                    {n.approvalStatus === NURSE_APPROVAL_STATUS.APPROVED && (
                      <button className="btn-danger-outline" onClick={() => setConfirmAction({ nurse: n, action: 'suspend' })}><Ban size={18} aria-hidden="true" />ระงับการใช้งาน</button>
                    )}
                    {n.approvalStatus === NURSE_APPROVAL_STATUS.SUSPENDED && (
                      <button className="btn-primary" onClick={() => setConfirmAction({ nurse: n, action: 'reactivate' })}><RotateCcw size={18} aria-hidden="true" />เปิดใช้งานอีกครั้ง</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination page={page} totalPages={totalPages} total={filtered.length} onPage={setPage} />

      {confirmAction && (
        <ConfirmDialog
          title={`ยืนยัน${spec.label}`}
          tone={spec.tone}
          confirmLabel={`ยืนยัน${spec.label}`}
          busy={busy}
          confirmDisabled={spec.needsReason && !reason.trim()}
          onConfirm={runAction}
          onCancel={closeDialog}
        >
          <p>คุณต้องการ<strong>{spec.label}</strong>พยาบาล <strong>{confirmAction.nurse.name}</strong> ใช่หรือไม่?</p>
          {spec.needsReason && (
            <>
              <label className="form-label" htmlFor="reason">เหตุผล (จำเป็น)</label>
              <textarea id="reason" value={reason} onChange={(e) => setReason(e.target.value)} />
            </>
          )}
        </ConfirmDialog>
      )}
    </div>
  );
}
