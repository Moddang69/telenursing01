import React, { useState } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { validators } from '../../utils/validators.js';
import { ROUTES } from '../../constants/routes.js';
import { authService } from '../../services/authService.js';
import { patientConsentFullText } from '../../data/mockPatientConsentFullText.js';
import '../auth/AuthForm.css';
import '../patient/ConsentPage.css';
import LegalNotice from '../../components/common/LegalNotice.jsx';

/**
 * CaregiverRegistrationPage — ขั้นที่ 2 ของการลงทะเบียนผู้ดูแล (เหมือนฝั่งผู้ป่วย/พยาบาล)
 * รับ accountData (ชื่อ นามสกุล อีเมล รหัสผ่าน เบอร์โทร) มาจาก RegisterPage ผ่าน location.state
 *
 * Flow: กรอกข้อมูลเพิ่มเติม + ติ๊กยินยอม (Consent ฉบับเดียวกับผู้ป่วย)
 *   → register() → ขอ OTP → หน้ายืนยัน OTP → (เข้าสู่ระบบอัตโนมัติ) → หน้าเชื่อมต่อกับผู้ป่วย → รอพยาบาลอนุมัติ
 */
export default function CaregiverRegistrationPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { accountData } = location.state || {};

  const [form, setForm] = useState({
    firstName: accountData?.firstName || '',
    lastName: accountData?.lastName || '',
    phone: accountData?.phone || '',
    address: '',
    secondaryContact: '',
  });
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [agreedConsent, setAgreedConsent] = useState(false);
  const [consentError, setConsentError] = useState('');

  const handleChange = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));

  const validateAll = () => {
    const newErrors = {
      firstName: validators.required(form.firstName, 'ชื่อ'),
      lastName: validators.required(form.lastName, 'นามสกุล'),
      phone: validators.required(form.phone, 'เบอร์โทรศัพท์') || validators.phone(form.phone.trim()),
      secondaryContact: form.secondaryContact ? validators.phone(form.secondaryContact.trim()) : '',
    };
    setErrors(newErrors);
    return Object.values(newErrors).every((v) => !v);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitError('');

    if (!accountData?.email || !accountData?.password) {
      setSubmitError('ไม่พบข้อมูลบัญชีผู้ใช้งาน กรุณากลับไปหน้าลงทะเบียนและเริ่มใหม่อีกครั้ง');
      return;
    }
    if (!validateAll()) return;
    if (!agreedConsent) {
      setConsentError('ท่านต้องยินยอมตามนโยบายก่อนดำเนินการต่อ');
      return;
    }
    setConsentError('');

    setIsSubmitting(true);
    try {
      // ตรงตาม Caregiver.js: firstName, lastName, phone (required) + address, secondaryContact (optional)
      // consent: ส่งเวอร์ชันเดียวกับที่ผู้ป่วยยินยอม → Backend บันทึกลง collection consents (PATIENT_DATA_CONSENT)
      await authService.register({
        email: accountData.email,
        password: accountData.password,
        role: 'caregiver',
        consent: { accepted: true, version: patientConsentFullText.version },
        profile: {
          firstName: form.firstName.trim(),
          lastName: form.lastName.trim(),
          phone: form.phone.trim(),
          address: form.address || null,
          secondaryContact: form.secondaryContact || null,
        },
      });

      await authService.requestOtp(accountData.email, 'REGISTER');

      navigate(ROUTES.REGISTER + '/otp', {
        state: {
          email: accountData.email,
          flow: 'register',
          // ยืนยัน OTP สำเร็จ → ระบบเข้าสู่ระบบให้อัตโนมัติและไปหน้านี้ (ถ้าไม่ได้ session จะถูกส่งไป login ก่อนแล้วกลับมาที่นี่)
          postVerifyRoute: ROUTES.CAREGIVER_LINK_PATIENT,
        },
      });
    } catch (err) {
      setSubmitError(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="auth-page">
      <section className="auth-card auth-card-wide">
        <h1 className="auth-title">ข้อมูลผู้ดูแล</h1>
        <LegalNotice />
        <p className="auth-subtitle">
          กรุณากรอกข้อมูลเพิ่มเติมและยินยอมตามนโยบาย ก่อนยืนยันอีเมล — หลังจากนั้นท่านจะเชื่อมต่อกับผู้ป่วยที่ดูแลได้ในขั้นตอนถัดไป
        </p>

        {submitError && <div className="alert-error" role="alert">{submitError}</div>}

        <form onSubmit={handleSubmit} noValidate>
          <div className="form-row">
            <div className="form-group">
              <label htmlFor="firstName" className="form-label">ชื่อ</label>
              <input id="firstName" className={`form-input ${errors.firstName ? 'input-error' : ''}`}
                value={form.firstName} onChange={handleChange('firstName')} />
              {errors.firstName && <span className="form-error-message">{errors.firstName}</span>}
            </div>
            <div className="form-group">
              <label htmlFor="lastName" className="form-label">นามสกุล</label>
              <input id="lastName" className={`form-input ${errors.lastName ? 'input-error' : ''}`}
                value={form.lastName} onChange={handleChange('lastName')} />
              {errors.lastName && <span className="form-error-message">{errors.lastName}</span>}
            </div>
          </div>

          <div className="form-group">
            <label htmlFor="phone" className="form-label">เบอร์โทรศัพท์</label>
            <input id="phone" className={`form-input ${errors.phone ? 'input-error' : ''}`}
              placeholder="0812345678" value={form.phone} onChange={handleChange('phone')} />
            {errors.phone && <span className="form-error-message">{errors.phone}</span>}
          </div>

          <div className="form-group">
            <label htmlFor="address" className="form-label">ที่อยู่ปัจจุบัน (ไม่บังคับ)</label>
            <textarea id="address" className="form-input textarea" value={form.address} onChange={handleChange('address')} />
          </div>

          <div className="form-group">
            <label htmlFor="secondaryContact" className="form-label">เบอร์ติดต่อสำรอง (ไม่บังคับ)</label>
            <input id="secondaryContact" className={`form-input ${errors.secondaryContact ? 'input-error' : ''}`}
              value={form.secondaryContact} onChange={handleChange('secondaryContact')} />
            {errors.secondaryContact && <span className="form-error-message">{errors.secondaryContact}</span>}
          </div>

          <p className="verification-note">
            ⓘ หลังยืนยัน OTP สำเร็จ ท่านจะส่งคำขอเชื่อมโยงกับผู้ป่วยที่ดูแลได้ทันที
            (ด้วยชื่อ นามสกุล และเบอร์โทรศัพท์ของผู้ป่วย ไม่ต้องใช้ HN)
            ซึ่งต้องรอพยาบาลอนุมัติก่อนจึงจะเข้าถึงข้อมูลได้
          </p>

          {consentError && <div className="alert-error" role="alert">{consentError}</div>}

          <label className="consent-checkbox-row">
            <input
              type="checkbox"
              checked={agreedConsent}
              onChange={(e) => { setAgreedConsent(e.target.checked); if (e.target.checked) setConsentError(''); }}
            />
            <span>
              ข้าพเจ้ายินยอมให้จัดเก็บและใช้ข้อมูลสุขภาพของผู้ป่วยที่ข้าพเจ้าดูแล รวมถึงให้พยาบาลเข้าถึงข้อมูลเพื่อการดูแลรักษา
              ตามเงื่อนไขใน{' '}
              <Link to="/patient/consent-policy" target="_blank" className="policy-link-strong">
                [นโยบายความเป็นส่วนตัวและหนังสือแสดงความยินยอม]
              </Link>
            </span>
          </label>

          <button type="submit" className="btn-primary btn-large" disabled={isSubmitting || !agreedConsent}>
            {isSubmitting ? 'กำลังบันทึก...' : 'ถัดไป: ยืนยัน OTP'}
          </button>
        </form>

        <p className="auth-footer-text">
          มีบัญชีอยู่แล้ว? <Link to={ROUTES.LOGIN} className="auth-link">เข้าสู่ระบบ</Link>
        </p>
      </section>
    </main>
  );
}
