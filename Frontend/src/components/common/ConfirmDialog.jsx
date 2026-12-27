import React, { useEffect, useRef } from 'react';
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
  const onCancelRef = useRef(onCancel);
  const titleId = useRef(`cd-${Math.random().toString(36).slice(2, 8)}`).current;

  // เก็บ callback ล่าสุดไว้ให้ event listener ใช้ โดยไม่ทำให้ effect จัดการ focus เริ่มใหม่ทุกครั้งที่ parent render
  onCancelRef.current = onCancel;

  useEffect(() => {
    const previous = document.activeElement;
    const box = boxRef.current;
    const focusables = () => box?.querySelectorAll(
      'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href]'
    ) ?? [];

    // ย้าย focus เข้ากล่องเพียงครั้งเดียวตอนเปิด Dialog
    (focusables()[0] || box)?.focus();

    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCancelRef.current?.();
        return;
      }

      if (e.key !== 'Tab') return;
      const list = focusables();
      if (!list.length) return;

      const first = list[0];
      const last = list[list.length - 1];

      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKey);

    return () => {
      document.removeEventListener('keydown', onKey);
      // คืน focus เมื่อ Dialog ปิดจริงเท่านั้น ไม่ใช่ทุกครั้งที่ผู้ใช้พิมพ์
      previous?.focus?.();
    };
  }, []);

  return (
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
          <button type="button" className="btn-secondary" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </button>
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
    </div>
  );
}
