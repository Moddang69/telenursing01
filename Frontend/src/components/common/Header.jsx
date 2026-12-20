import React from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { MessageCircle } from 'lucide-react';
import NotificationBell from './NotificationBell.jsx';
import LanguageSwitcher from './LanguageSwitcher.jsx';
import HeaderSearch from './HeaderSearch.jsx';
import ChatPushPrompt from './ChatPushPrompt.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useChatUnread } from '../../hooks/useChatUnread.js';
import { useNurseConversations } from '../../hooks/useNurseConversations.js';
import { useUnreadBadge } from '../../hooks/useUnreadBadge.js';
import './Header.css';

/**
 * Header
 * @param {string} title
 * @param {{to:string, patientId?:string, mode?:'nurse'}} [chat]
 *   ผู้ป่วย/ผู้ดูแล: ส่ง patientId (ห้องแชทกลุ่มของผู้ป่วย) — badge = ข้อความที่ยังไม่อ่านในห้องนั้น
 *   พยาบาล: ส่ง mode:'nurse' (ไม่มี patientId) — กดแล้วเข้ารายการแชทผู้ป่วยหลายคน, badge = ยังไม่อ่านรวมทุกห้อง
 *   ส่งมาเฉพาะ Layout ที่ผู้ใช้แชทได้ (ผู้ป่วย/ผู้ดูแลที่มีสิทธิ์) — ถ้าไม่ส่งจะไม่แสดงปุ่มแชท
 *   to = หน้าแชท, patientId = thread key ที่ใช้นับข้อความที่ยังไม่ได้อ่าน
 */
export default function Header({ title, chat = null }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { user } = useAuth();

  const isNurseInbox = chat?.mode === 'nurse';
  // อยู่ในหน้าแชทหรือไม่ (พยาบาลมีหน้ารายการ + ห้องแชทย่อย /nurse/chat/:patientId)
  const onChatPage = !!chat && (pathname === chat.to || (isNurseInbox && pathname.startsWith(`${chat.to}/`)));

  // เรียกทั้งสอง hook เสมอ (กฎของ Hooks) แต่แต่ละตัวทำงานเฉพาะบทบาทของตน
  const patientUnread = useChatUnread({
    patientId: isNurseInbox ? undefined : chat?.patientId,
    userId: user?.id,
    onChatPage: !isNurseInbox && onChatPage,
  });
  const { totalUnread: nurseUnread } = useNurseConversations({ enabled: isNurseInbox });
  const chatUnread = isNurseInbox ? nurseUnread : patientUnread;

  // ข้อความแชทที่ยังไม่อ่าน → แสดง "(n)" บนชื่อแท็บ + ตัวเลขบนไอคอนแอป (PWA) ให้เห็นแม้อยู่แท็บ/แอปอื่น
  useUnreadBadge(chat ? chatUnread : 0);

  return (
    <header className="app-header">
      <h1 className="app-header-title">{title}</h1>
      <div className="app-header-actions">
        {/* ช่องค้นหาจริง (ผู้ป่วย/ผู้ดูแล/พยาบาล) — Admin ไม่แสดง */}
        <HeaderSearch />
        <LanguageSwitcher variant="icon" />
        {chat && (
          <div className="header-chat-wrap">
            <button
              className={`header-icon-btn ${onChatPage ? 'active' : ''}`}
              aria-label={chatUnread > 0 ? `แชท (${chatUnread} ข้อความที่ยังไม่ได้อ่าน)` : 'แชท'}
              onClick={() => navigate(chat.to)}
            >
              <MessageCircle size={20} />
              {chatUnread > 0 && <span className="header-badge">{chatUnread > 99 ? '99+' : chatUnread}</span>}
            </button>
            {/* ชวนเปิดแจ้งเตือนแชทบนอุปกรณ์นี้ (Web Push) — แสดงเมื่ออยู่หน้าแชทหรือมีข้อความค้างอ่าน */}
            <ChatPushPrompt active={onChatPage || chatUnread > 0} />
          </div>
        )}
        {/* กระดิ่งแจ้งเตือนจริง (ผู้ป่วย/ผู้ดูแล/พยาบาล) — Admin ไม่แสดง */}
        <NotificationBell />
      </div>
    </header>
  );
}