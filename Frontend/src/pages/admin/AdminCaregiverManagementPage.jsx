import React, { useEffect, useState, useCallback } from 'react';
import { adminService } from '../../services/adminService.js';
import LoadingState from '../../components/common/LoadingState.jsx';
import ErrorState from '../../components/common/ErrorState.jsx';
import './AdminNurseManagementPage.css';
import './AdminCaregiverManagementPage.css';

const statusFilters = [
  { key: 'ALL', label: 'ทั้งหมด' },
  { key: 'ACTIVE', label: 'ใช้งานอยู่' },
  { key: 'SUSPENDED', label: 'ถูกระงับ' },
];

const STATUS_LABEL = { ACTIVE: 'ใช้งานอยู่', SUSPENDED: 'ถูกระงับ' };

/**
 * AdminCaregiverManagementPage — แอดมินจัดการผู้ดูแล: ค้นหา / ระงับ-เปิดใช้งาน / ลบบัญชี
 * การลบเป็นแบบถาวร จึงแสดงรายชื่อผู้ป่วยที่ผู้ดูแลคนนี้เชื่อมโยงอยู่ในหน้ายืนยันก่อนเสมอ
 */
export default function AdminCaregiverManagementPage() {
  const [caregivers, setCaregivers] = useState(null);
  const [filter, setFilter] = useState('ALL');
  const [query, setQuery] = useState('');
  const [error, setError] = useState(false);
  const [confirm, setConfirm] = useState(null); // { caregiver, action: 'suspend' | 'reactivate' | 'delete', links? }
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');

  const load = useCallback(() => {
    setError(false);
    adminService
      .getCaregivers()
      .then(setCaregivers)
      .catch((err) => {
        console.error('AdminCaregiverManagementPage load error:', err);
        setError(true);
      });
  }, []);

  useEffect(() => { load(); }, [load]);

  const openConfirm = async (caregiver, action) => {
    setReason('');
    setActionError('');
    setConfirm({ caregiver, action, links: null });
    if (action === 'delete') {
      try {
        const links = await adminService.getCaregiverLinks(caregiver.id);
        setConfirm((c) => (c && c.caregiver.id === caregiver.id ? { ...c, links } : c));
      } catch (_) {
        setConfirm((c) => (c ? { ...c, links: [] } : c));
      }
    }
  };

  const closeConfirm = () => {
    if (busy) return;
    setConfirm(null);
    setReason('');
    setActionError('');
  };

  const runAction = async () => {
    const { caregiver, action } = confirm;
    setBusy(true);
    setActionError('');
    try {
      if (action === 'suspend') await adminService.suspendCaregiver(caregiver.id, reason || undefined);
      if (action === 'reactivate') await adminService.reactivateCaregiver(caregiver.id);
      if (action === 'delete') await adminService.deleteCaregiver(caregiver.id);
      setConfirm(null);
      setReason('');
      load();
    } catch (err) {
      console.error('Admin caregiver action failed:', err);
      setActionError(err.message || 'การดำเนินการล้มเหลว');
    } finally {
      setBusy(false);
    }
  };

  if (error) return <ErrorState message="ไม่สามารถโหลดรายชื่อผู้ดูแลได้" onRetry={load} />;
  if (!caregivers) return <LoadingState />;

  const keyword = query.trim().toLowerCase();
  const filtered = caregivers.filter((c) => {
    if (filter !== 'ALL' && c.accountStatus !== filter) return false;
    if (!keyword) return true;
    return [c.name, c.email, c.phone].some((v) => String(v || '').toLowerCase().includes(keyword));
  });

  const actionText = {
    suspend: { title: 'ระงับบัญชีผู้ดูแล', button: 'ระงับบัญชี', danger: true },
    reactivate: { title: 'เปิดใช้งานบัญชีผู้ดูแลอีกครั้ง', button: 'เปิดใช้งาน', danger: false },
    delete: { title: 'ลบบัญชีผู้ดูแล', button: 'ลบถาวร', danger: true },
  };

  return (
    <div className="admin-caregiver-page">
      <h1 className="page-title">จัดการผู้ดูแล</h1>

      <div className="caregiver-toolbar">
        <div className="filter-tabs">
          {statusFilters.map((f) => (
            <button key={f.key} className={`filter-tab ${filter === f.key ? 'active' : ''}`} onClick={() => setFilter(f.key)}>
              {f.label}
            </button>
          ))}
        </div>
        <input
          type="search"
          className="form-input caregiver-search"
          placeholder="ค้นหาชื่อ อีเมล หรือเบอร์โทร"
          aria-label="ค้นหาผู้ดูแล"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      {filtered.length === 0 ? (
        <p className="caregiver-empty">ไม่พบผู้ดูแลที่ตรงกับเงื่อนไข</p>
      ) : (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>ชื่อ</th>
                <th>อีเมล</th>
                <th>เบอร์โทร</th>
                <th>ผู้ป่วยที่ดูแล</th>
                <th>สถานะ</th>
                <th>เข้าสู่ระบบล่าสุด</th>
                <th>การจัดการ</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => (
                <tr key={c.id}>
                  <td>{c.name}</td>
                  <td>
                    {c.email || '-'}
                    {!c.emailVerified && <span className="caregiver-unverified"> (ยังไม่ยืนยันอีเมล)</span>}
                  </td>
                  <td>{c.phone}</td>
                  <td>
                    {c.activeLinks} คน
                    {c.pendingLinks > 0 && <span className="caregiver-pending"> · รออนุมัติ {c.pendingLinks}</span>}
                  </td>
                  <td>
                    <span className={`status-pill status-${c.accountStatus === 'SUSPENDED' ? 'suspended' : 'approved'}`}>
                      {STATUS_LABEL[c.accountStatus] || c.accountStatus}
                    </span>
                  </td>
                  <td>{c.lastLoginLabel}</td>
                  <td className="action-cell">
                    {c.accountStatus === 'SUSPENDED' ? (
                      <button className="btn-primary" onClick={() => openConfirm(c, 'reactivate')}>เปิดใช้งาน</button>
                    ) : (
                      <button className="btn-secondary" onClick={() => openConfirm(c, 'suspend')}>ระงับ</button>
                    )}
                    <button className="btn-danger-outline" onClick={() => openConfirm(c, 'delete')}>ลบ</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {confirm && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="caregiver-confirm-title">
          <div className="modal-content">
            <h2 id="caregiver-confirm-title">{actionText[confirm.action].title}</h2>
            <p>
              ผู้ดูแล: <strong>{confirm.caregiver.name}</strong>
              {confirm.caregiver.email ? ` (${confirm.caregiver.email})` : ''}
            </p>

            {confirm.action === 'delete' && (
              <div className="caregiver-delete-warning">
                <p>
                  การลบจะ<strong>ลบบัญชีและข้อมูลของผู้ดูแลคนนี้ถาวร</strong> และยกเลิกการเชื่อมโยงกับผู้ป่วยทั้งหมด
                  กู้คืนไม่ได้ (ข้อมูลสุขภาพของผู้ป่วยและประวัติแชทไม่ถูกลบ)
                </p>
                {confirm.links === null ? (
                  <p>กำลังตรวจสอบผู้ป่วยที่เชื่อมโยงอยู่...</p>
                ) : confirm.links.length === 0 ? (
                  <p>ผู้ดูแลคนนี้ไม่มีการเชื่อมโยงกับผู้ป่วย</p>
                ) : (
                  <>
                    <p>ผู้ป่วยที่เชื่อมโยงอยู่ ({confirm.links.length}):</p>
                    <ul>
                      {confirm.links.map((l) => (
                        <li key={l.id}>
                          {l.patientName} (HN {l.patientHn}) — {l.status === 'ACTIVE' ? 'เชื่อมต่อแล้ว' : l.status === 'REVOKED' ? 'ยกเลิกแล้ว' : 'รออนุมัติ'}
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            )}

            {confirm.action === 'suspend' && (
              <>
                <label className="form-label" htmlFor="caregiver-reason">เหตุผล (ไม่บังคับ)</label>
                <textarea id="caregiver-reason" className="form-input textarea" value={reason} onChange={(e) => setReason(e.target.value)} />
              </>
            )}

            {actionError && <div className="alert-error" role="alert">{actionError}</div>}

            <div className="modal-actions">
              <button className="btn-secondary" onClick={closeConfirm} disabled={busy}>ยกเลิก</button>
              <button
                className={actionText[confirm.action].danger ? 'btn-danger' : 'btn-primary'}
                onClick={runAction}
                disabled={busy || (confirm.action === 'delete' && confirm.links === null)}
              >
                {busy ? 'กำลังดำเนินการ...' : actionText[confirm.action].button}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
