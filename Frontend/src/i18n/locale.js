/**
 * ภาษาที่ใช้แสดงผลขณะนี้ (ตั้งค่าโดย AccessibilityContext)
 *
 * วันที่/เวลา: โค้ดเรนเดอร์เป็น "ไทย (พ.ศ.)" เสมอ แล้วให้ translator.js แปลงเป็นอังกฤษ (ค.ศ.) ระดับ DOM
 * เหตุผล: ถ้าจัดรูปแบบตามภาษา ณ ตอนเรนเดอร์ วันที่ที่เรนเดอร์ไว้แล้วจะค้างภาษาเดิมเมื่อสลับภาษา
 * (React ไม่เรนเดอร์ซ้ำ) — การแปลระดับ DOM ทำให้สลับไป-กลับได้โดยไม่ต้องเรนเดอร์ใหม่
 */
let current = 'th';
export const getLanguage = () => current;
export const setCurrentLanguage = (lang) => { current = lang === 'en' ? 'en' : 'th'; };
export const uiLocale = () => 'th-TH';
