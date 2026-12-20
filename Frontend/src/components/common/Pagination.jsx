import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import './Pagination.css';

/** แบ่งหน้าฝั่งหน้าจอ (ไม่เปลี่ยน API) — คืน { pageItems, page, setPage, totalPages } */
export function usePagination(items, pageSize = 10) {
  const [page, setPage] = React.useState(1);
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const safe = Math.min(page, totalPages);
  const pageItems = items.slice((safe - 1) * pageSize, safe * pageSize);
  return { pageItems, page: safe, setPage, totalPages };
}

export default function Pagination({ page, totalPages, total, onPage }) {
  if (totalPages <= 1) return null;
  return (
    <nav className="pagination" aria-label="เลือกหน้า">
      <span className="pagination-info">ทั้งหมด {total} รายการ · หน้า {page} จาก {totalPages}</span>
      <div className="pagination-btns">
        <button type="button" className="btn-secondary" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          <ChevronLeft size={20} aria-hidden="true" /> ก่อนหน้า
        </button>
        <button type="button" className="btn-secondary" disabled={page >= totalPages} onClick={() => onPage(page + 1)}>
          ถัดไป <ChevronRight size={20} aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
}
