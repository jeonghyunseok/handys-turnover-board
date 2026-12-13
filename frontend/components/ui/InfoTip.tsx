"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import styles from "./InfoTip.module.css";

export function InfoTip({ label, lines, align = "left" }: { label: string; lines: string[]; align?: "left" | "right" }) {
  const id = useId();
  const [pinned, setPinned] = useState(false);
  const [hover, setHover] = useState(false);
  const [pos, setPos] = useState<{ top: number; left?: number; right?: number } | null>(null);
  const ref = useRef<HTMLButtonElement>(null);
  const tip = useRef<HTMLSpanElement>(null);
  const open = pinned || hover;

  useEffect(() => {
    if (!open || !ref.current) return setPos(null);
    const r = ref.current.getBoundingClientRect();
    setPos(align === "right" ? { top: r.bottom + 8, right: window.innerWidth - r.right - 8 } : { top: r.bottom + 8, left: Math.max(8, Math.min(r.left - 8, window.innerWidth - 328)) });
    const close = () => {
      setPinned(false);
      setHover(false);
    };
    const outside = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node) && !tip.current?.contains(e.target as Node)) setPinned(false);
    };
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    document.addEventListener("mousedown", outside);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
      document.removeEventListener("mousedown", outside);
    };
  }, [open, align]);

  return (
    <>
      <button
        ref={ref}
        type="button"
        className={styles.icon}
        aria-label={`${label} 기준`}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        onClick={(e) => {
          e.stopPropagation();
          setPinned((o) => !o);
        }}
        onKeyDown={(e) => e.key === "Escape" && setPinned(false)}
      >
        <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden>
          <circle cx="8" cy="8" r="7" fill="none" stroke="currentColor" strokeWidth="1.3" />
          <path d="M8 7.2v4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <circle cx="8" cy="4.8" r="0.9" fill="currentColor" />
        </svg>
      </button>
      {pos &&
        createPortal(
          <span ref={tip} role="tooltip" id={id} className={styles.tip} style={pos}>
            <b>{label}</b>
            {lines.map((l) => (
              <span key={l}>{l}</span>
            ))}
          </span>,
          document.body,
        )}
    </>
  );
}
