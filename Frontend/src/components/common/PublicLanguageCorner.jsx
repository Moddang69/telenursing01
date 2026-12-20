import React from 'react';
import { useAuth } from '../../context/AuthContext.jsx';
import LanguageSwitcher from './LanguageSwitcher.jsx';

/** ก่อนเข้าสู่ระบบ (เข้าสู่ระบบ/สมัครสมาชิก) ยังไม่มี Header — วางตัวสลับภาษามุมขวาบน */
export default function PublicLanguageCorner() {
  const { isAuthenticated } = useAuth();
  if (isAuthenticated) return null;
  return <div className="lang-public-corner"><LanguageSwitcher /></div>;
}
