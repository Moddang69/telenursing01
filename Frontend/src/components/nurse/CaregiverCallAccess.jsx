import React, { useEffect, useState } from 'react';
import apiClient from '../../config/apiClient.js';
import { caregiverService } from '../../services/caregiverService.js';

/** พยาบาลเปิด/ปิดสิทธิ์ให้ผู้ดูแลเข้าวิดีโอคอลแทนผู้ป่วย */
export default function CaregiverCallAccess({ patientId }) {
  const [links, setLinks] = useState([]);
  const [error, setError] = useState('');

  useEffect(() => {
    apiClient.get(`/caregivers/patient/${patientId}/links`)
      .then((res) => setLinks((res.data || []).filter((l) => l.status === 'ACTIVE')))
      .catch(() => setError('โหลดรายชื่อผู้ดูแลไม่สำเร็จ'));
  }, [patientId]);

  const toggle = async (link, on) => {
    const permissions = { ...link.permissions, joinVideoCall: on };
    try {
      await caregiverService.updatePermissions(link._id, permissions);
      setLinks((list) => list.map((l) => (l._id === link._id ? { ...l, permissions } : l)));
      setError('');
    } catch (_) {
      setError('บันทึกสิทธิ์ไม่สำเร็จ กรุณาลองใหม่');
    }
  };

  if (!links.length && !error) return null;
  return (
    <section className="panel" aria-labelledby="cg-call-access">
      <h3 className="panel-title" id="cg-call-access">สิทธิ์ผู้ดูแลในวิดีโอคอล</h3>
      <p className="form-hint">เปิดเมื่อผู้ป่วยช่วยเหลือตัวเองไม่ได้ ผู้ดูแลจะเข้าห้อง กรอกแบบสอบถาม และให้คะแนนแทนผู้ป่วยได้</p>
      {links.map((l) => (
        <label key={l._id} style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 48 }}>
          <input type="checkbox" checked={!!l.permissions?.joinVideoCall} onChange={(e) => toggle(l, e.target.checked)} />
          <span>{`${l.caregiverId?.firstName || ''} ${l.caregiverId?.lastName || ''}`}</span>
        </label>
      ))}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
