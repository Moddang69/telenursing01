import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ROUTES } from '../../constants/routes.js';
import '../auth/AuthForm.css';

/**
 * NurseRegistrationSubmittedPage — หน้าที่พยาบาลเห็นหลังยืนยันอีเมลด้วย OTP สำเร็จ
 * พยาบาลยังไม่ถูกเข้าสู่ระบบอัตโนมัติ (ต้องรอแอดมินตรวจสอบใบอนุญาตก่อน) จึงเป็นหน้าสาธารณะ
 * เมื่อแอดมินอนุมัติ ระบบจะส่งอีเมลแจ้งว่าบัญชีพร้อมใช้งานแล้ว (ดู Backend accountNotification.service.js)
 */
export default function NurseRegistrationSubmittedPage() {
  const navigate = useNavigate();

  return (
    <main className="auth-page">
      <section className="auth-card" role="status">
        <h1 className="auth-title">บัญชีของท่านอยู่ระหว่างการตรวจสอบ</h1>
        <p className="auth-subtitle">
          ทีมผู้ดูแลระบบกำลังตรวจสอบใบอนุญาตประกอบวิชาชีพของท่าน กรุณารอการอนุมัติ
        </p>
        <p className="verification-note">
          ⓘ เมื่อได้รับการอนุมัติแล้ว ระบบจะแจ้งไปยังอีเมลที่ท่านลงทะเบียนไว้ว่าบัญชีพร้อมใช้งาน
        </p>
        <button className="btn-primary btn-large" onClick={() => navigate(ROUTES.LOGIN, { replace: true })}>
          กลับสู่หน้าเข้าสู่ระบบ
        </button>
      </section>
    </main>
  );
}
