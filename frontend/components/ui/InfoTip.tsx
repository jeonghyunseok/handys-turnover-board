"use client";

import { useEffect, useId, useRef, useState } from "react";
import styles from "./InfoTip.module.css";

export function InfoTip({ label, lines, align = "left" }: { label: string; lines: string[]; align?: "left" | "right" }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  return (
    <span className={`${styles.wrap} ${open ? styles.open : ""}`} ref={ref}>
      <button
        type="button"
        className={styles.icon}
        aria-label={`${label} 기준`}
        aria-expanded={open}
        aria-describedby={id}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((o) => !o);
        }}
        onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
      >
        <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden>
          <circle cx="8" cy="8" r="7" fill="none" stroke="currentColor" strokeWidth="1.3" />
          <path d="M8 7.2v4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <circle cx="8" cy="4.8" r="0.9" fill="currentColor" />
        </svg>
      </button>
      <span role="tooltip" id={id} className={`${styles.tip} ${styles[align]}`}>
        <b>{label}</b>
        {lines.map((l) => (
          <span key={l}>{l}</span>
        ))}
      </span>
    </span>
  );
}
