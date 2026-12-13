"use client";

import { useEffect, useState } from "react";
import styles from "./Pagination.module.css";

export function usePage<T>(rows: T[], size: number, resetKey: string) {
  const [page, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(rows.length / size));
  useEffect(() => setPage(1), [resetKey]);
  const current = Math.min(page, pages);
  return { page: current, pages, setPage, slice: rows.slice((current - 1) * size, current * size), total: rows.length, size };
}

export function Pagination({ page, pages, total, size, onChange }: { page: number; pages: number; total: number; size: number; onChange: (p: number) => void }) {
  if (total === 0) return null;
  const from = (page - 1) * size + 1;
  const to = Math.min(page * size, total);
  return (
    <nav className={styles.bar} aria-label="페이지">
      <span className={styles.range}>
        {from}-{to} / {total}
      </span>
      <div className={styles.pages}>
        <button className={styles.arrow} onClick={() => onChange(page - 1)} disabled={page === 1} aria-label="이전 페이지">
          <svg width="8" height="12" viewBox="0 0 8 12" aria-hidden>
            <path d="M6 1 1.5 6 6 11" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        {Array.from({ length: pages }, (_, i) => i + 1).map((p) => (
          <button key={p} className={`${styles.page} ${p === page ? styles.current : ""}`} onClick={() => onChange(p)} aria-current={p === page ? "page" : undefined}>
            {p}
          </button>
        ))}
        <button className={styles.arrow} onClick={() => onChange(page + 1)} disabled={page === pages} aria-label="다음 페이지">
          <svg width="8" height="12" viewBox="0 0 8 12" aria-hidden>
            <path d="M2 1l4.5 5L2 11" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>
    </nav>
  );
}
