import { env } from '../config/env.js';

/**
 * mail.service.js — ส่งอีเมล OTP ผ่าน Brevo API หรือ SMTP (Brevo, Resend SMTP, Mailgun, SES, Gmail App Password)
 * โหลด nodemailer แบบ lazy เพื่อไม่ให้เทสต์/โหมดพัฒนาพังถ้ายังไม่ได้ติดตั้งหรือยังไม่ตั้งค่า
 * ติดตั้ง: npm install nodemailer (ในโฟลเดอร์ Backend เพื่ออัปเดต package-lock.json ด้วย)
 */
export const isMailConfigured = () =>
  !!(env.BREVO_API_KEY && env.MAIL_FROM_EMAIL) ||
  !!(env.MAIL_HOST && env.MAIL_USER && env.MAIL_PASS && env.MAIL_FROM);

let transporterPromise = null;
function getTransporter() {
  if (!transporterPromise) {
    transporterPromise = import('nodemailer').then((mod) => {
      const nodemailer = mod.default || mod;
      return nodemailer.createTransport({
        host: env.MAIL_HOST,
        port: env.MAIL_PORT,
        secure: env.MAIL_SECURE,
        auth: { user: env.MAIL_USER, pass: env.MAIL_PASS },
        connectionTimeout: 8000,
        greetingTimeout: 8000,
        socketTimeout: 10000,
      });
    });
    transporterPromise.catch(() => { transporterPromise = null; }); // ลองใหม่ได้ในครั้งถัดไป
  }
  return transporterPromise;
}

async function sendViaBrevo({ to, subject, text, html }) {
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': env.BREVO_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sender: { name: 'TeleNursing', email: env.MAIL_FROM_EMAIL }, // ต้องเป็นอีเมลที่ยืนยันใน Brevo
      to: [{ email: to }],
      subject,
      textContent: text,
      htmlContent: html,
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`Brevo ${res.status}: ${await res.text()}`);
}

const SUBJECTS = {
  REGISTER: 'รหัส OTP ยืนยันอีเมล — TeleNursing',
  FORGOT_PASSWORD: 'รหัส OTP ตั้งรหัสผ่านใหม่ — TeleNursing',
};

// ส่งอีเมลทั่วไปผ่าน Brevo API (ถ้าตั้งค่าไว้) ไม่เช่นนั้นผ่าน SMTP — ใช้ร่วมกันทุกประเภทอีเมล
async function deliver({ to, subject, text, html }) {
  if (!isMailConfigured()) {
    throw new Error('ยังไม่ได้ตั้งค่าอีเมล (BREVO_API_KEY / MAIL_FROM_EMAIL หรือ MAIL_HOST / MAIL_USER / MAIL_PASS / MAIL_FROM)');
  }

  // ถ้าตั้งค่า Brevo API ไว้ ให้ส่งผ่าน Brevo API ก่อน
  if (env.BREVO_API_KEY && env.MAIL_FROM_EMAIL) {
    await sendViaBrevo({ to, subject, text, html });
    return;
  }

  // ถ้าไม่ได้ตั้งค่า Brevo API ให้ส่งผ่าน SMTP (nodemailer) ตามปกติ
  const transporter = await getTransporter();
  await transporter.sendMail({ from: env.MAIL_FROM, to, subject, text, html });
}

export async function sendOtpEmail({ to, otpCode, purpose, expiresInSeconds }) {
  const minutes = Math.round(expiresInSeconds / 60);
  const subject = SUBJECTS[purpose] || 'รหัส OTP — TeleNursing';
  const text = `รหัส OTP ของท่านคือ ${otpCode}\nรหัสนี้ใช้ได้ภายใน ${minutes} นาที\nห้ามแจ้งรหัสนี้แก่ผู้อื่น หากท่านไม่ได้เป็นผู้ขอ โปรดเพิกเฉยต่ออีเมลนี้`;
  const html = `<p>รหัส OTP ของท่านคือ</p><p style="font-size:28px;letter-spacing:6px;font-weight:bold">${otpCode}</p><p>รหัสนี้ใช้ได้ภายใน ${minutes} นาที ห้ามแจ้งรหัสนี้แก่ผู้อื่น<br>หากท่านไม่ได้เป็นผู้ขอ โปรดเพิกเฉยต่ออีเมลนี้</p>`;
  await deliver({ to, subject, text, html });
}

// ---------- อีเมลแจ้งว่าบัญชี/การเชื่อมต่อพร้อมใช้งาน ----------
const escapeHtml = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ลิงก์เข้าสู่ระบบ — ใช้โดเมนแรกของ FRONTEND_ORIGIN
const loginUrl = () => `${String(env.FRONTEND_ORIGIN || '').split(',')[0].trim().replace(/\/$/, '')}/login`;

const READY_TEMPLATES = {
  // พยาบาล: แอดมินอนุมัติบัญชีแล้ว
  NURSE_APPROVED: {
    subject: 'บัญชีของท่านได้รับการอนุมัติแล้ว — TeleNursing',
    headline: 'บัญชีของท่านพร้อมใช้งานแล้ว',
    body: 'ทีมผู้ดูแลระบบตรวจสอบใบอนุญาตประกอบวิชาชีพของท่านเรียบร้อยแล้ว ท่านสามารถเข้าสู่ระบบและเริ่มใช้งานได้ทันที',
  },
  // ผู้ดูแล: คำขอเชื่อมต่อกับผู้ป่วยได้รับการอนุมัติแล้ว (ไม่ใส่ชื่อผู้ป่วยในอีเมล เพราะเป็นข้อมูลส่วนบุคคล)
  CAREGIVER_LINK_APPROVED: {
    subject: 'คำขอเชื่อมต่อกับผู้ป่วยได้รับการอนุมัติแล้ว — TeleNursing',
    headline: 'บัญชีของท่านพร้อมใช้งานแล้ว',
    body: 'คำขอเชื่อมต่อกับผู้ป่วยที่ท่านดูแลได้รับการอนุมัติเรียบร้อยแล้ว ท่านสามารถเข้าสู่ระบบเพื่อดูข้อมูลและติดตามการดูแลได้ทันที',
  },
};

export async function sendAccountReadyEmail({ to, recipientName, kind }) {
  const tpl = READY_TEMPLATES[kind];
  if (!tpl) throw new Error(`ไม่รู้จักประเภทอีเมล: ${kind}`);

  const url = loginUrl();
  const greeting = recipientName ? `เรียน คุณ${recipientName}` : 'เรียน ผู้ใช้งาน';
  const text = `${greeting}\n\n${tpl.headline}\n${tpl.body}\n\nเข้าสู่ระบบ: ${url}\n\nTeleNursing`;
  const html =
    `<p>${escapeHtml(greeting)}</p>` +
    `<p style="font-size:18px;font-weight:bold">${escapeHtml(tpl.headline)}</p>` +
    `<p>${escapeHtml(tpl.body)}</p>` +
    `<p><a href="${escapeHtml(url)}" style="display:inline-block;padding:10px 20px;background:#0b6bcb;color:#fff;border-radius:6px;text-decoration:none">เข้าสู่ระบบ</a></p>` +
    `<p style="color:#666;font-size:12px">อีเมลนี้ส่งอัตโนมัติจากระบบ TeleNursing กรุณาอย่าตอบกลับ</p>`;

  await deliver({ to, subject: tpl.subject, text, html });
}

export default { isMailConfigured, sendOtpEmail, sendAccountReadyEmail };