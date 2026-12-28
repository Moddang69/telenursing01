import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import './ConfirmDialog.css';

/**
 * ConfirmDialog — กล่องยืนยันการกระทำ (ใช้ร่วมทุกบทบาท)
 * tone="danger" สำหรับการกระทำที่ย้อนกลับไม่ได้/กระทบความปลอดภัย (ปุ่มสีแดง + ข้อความชัดเจน)
 * Esc = ยกเลิก, โฟกัสเข้ากล่องทันทีและวนอยู่ในกล่อง, คืนโฟกัสให้ปุ่มเดิมเมื่อปิด
 */
export default function ConfirmDialog({
  title, children, confirmLabel = 'ยืนยัน', cancelLabel = 'ยกเลิก',
  tone = 'primary', busy = false, confirmDisabled = false, onConfirm, onCancel,
}) {
  const boxRef = useRef(null);
  const titleId = useRef(`cd-${Math.random().toString(36).slice(2, 8)}`).current;

  // เก็บ onCancel ล่าสุดไว้ใน ref: ผู้เรียกมักส่งฟังก์ชันใหม่ทุกครั้งที่ render (เช่น ตอนพิมพ์)
  // ถ้าใส่เป็น dependency ของ effect ด้านล่าง โฟกัสจะเด้งกลับไปช่องแรกทุกตัวอักษร
  const cancelRef = useRef(onCancel);
  cancelRef.current = onCancel;

  useEffect(() => {
    const previous = document.activeElement;
    const box = boxRef.current;
    const focusables = () => box.querySelectorAll('button:not([disabled]), input, select, textarea, [href]');
    (focusables()[0] || box).focus();
    const onKey = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); cancelRef.current?.(); return; }
      if (e.key !== 'Tab') return;
      const list = focusables();
      if (!list.length) return;
      const first = list[0]; const last = list[list.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); previous?.focus?.(); };
  }, []);

  // วาดที่ document.body: กล่องจะลอยเต็มหน้าจอ ไม่ถูกตัดหรือกลืนอยู่ในการ์ดที่เรียกใช้ (เช่น การ์ดคิวนัดหมาย)
  return createPortal(
    <div className="modal-overlay" onClick={onCancel}>
      <div
        ref={boxRef}
        className={`modal-content confirm-dialog confirm-dialog--${tone}`}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id={titleId} className="confirm-dialog-title">{title}</h2>
        <div className="confirm-dialog-body">{children}</div>
        <div className="modal-actions">
          <button type="button" className="btn-secondary" onClick={onCancel} disabled={busy}>{cancelLabel}</button>
          <button
            type="button"
            className={tone === 'danger' ? 'btn-danger' : 'btn-primary'}
            onClick={onConfirm}
            disabled={busy || confirmDisabled}
          >
            {busy ? 'กำลังดำเนินการ...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}