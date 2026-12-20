import React from 'react';
import { useOutletContext } from 'react-router-dom';
import MedicationsView from '../../components/medication/MedicationsView.jsx';

/** ผู้ดูแลดูยาของผู้ป่วยที่เชื่อมโยงได้ (สิทธิ์ดูข้อมูลสุขภาพ); ยืนยันกินยา/จัดการรายการยาได้เมื่อมีสิทธิ์ช่วยบันทึก (assistHealthLog) */
export default function CaregiverMedicationsPage() {
  const { link } = useOutletContext();
  const canAssist = link.permissions?.assistHealthLog === true;
  return <MedicationsView patientId={link.patientId} canLog={canAssist} canManage={canAssist} />;
}
