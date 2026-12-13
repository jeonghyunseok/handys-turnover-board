"use client";

import { useEffect, useRef, useState } from "react";
import { useShell } from "@/components/shell/AppShell";
import { longDate } from "@/lib/format";
import styles from "./DateNav.module.css";

function shift(day: string, n: number) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function DateNav() {
  const { date, today, setDate } = useShell();
  const day = date ?? today;
  if (!day) return null;
  const isToday = !date || date === today;
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) =>
      !wrap.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  return (
    <div className={styles.nav}>
      <button
        className={styles.arrow}
        onClick={() => setDate(shift(day, -1))}
        aria-label="전날"
      >
        <svg width="8" height="12" viewBox="0 0 8 12" aria-hidden>
          <path
            d="M6 1 1.5 6 6 11"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      <div className={styles.pick} ref={wrap}>
        <button
          className={styles.day}
          onClick={() => setOpen((o) => !o)}
          aria-haspopup="dialog"
          aria-expanded={open}
        >
          {longDate(day)}
          <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden>
            <rect
              x="2"
              y="3"
              width="12"
              height="11"
              rx="2"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.4"
            />
            <path
              d="M2 6.5h12M5.5 1.5v3M10.5 1.5v3"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
            />
          </svg>
        </button>
        {open && (
          <Calendar
            value={day}
            max={today ?? day}
            onPick={(d) => {
              setDate(d);
              setOpen(false);
            }}
          />
        )}
      </div>
      <button
        className={styles.arrow}
        onClick={() => setDate(shift(day, 1))}
        disabled={isToday}
        aria-label="다음 날"
      >
        <svg width="8" height="12" viewBox="0 0 8 12" aria-hidden>
          <path
            d="M2 1l4.5 5L2 11"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      {!isToday && (
        <button className={styles.today} onClick={() => setDate(null)}>
          오늘
        </button>
      )}
    </div>
  );
}

const WEEK = ["일", "월", "화", "수", "목", "금", "토"];

function Calendar({
  value,
  max,
  onPick,
}: {
  value: string;
  max: string;
  onPick: (d: string) => void;
}) {
  const [month, setMonth] = useState(value.slice(0, 7));
  const [y, m] = month.split("-").map(Number) as [number, number];
  const first = new Date(Date.UTC(y, m - 1, 1));
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells: (string | null)[] = [
    ...Array(first.getUTCDay()).fill(null),
    ...Array.from(
      { length: days },
      (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`,
    ),
  ];
  const move = (n: number) =>
    setMonth(new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7));
  return (
    <div className={styles.calendar} role="dialog" aria-label="날짜 선택">
      <div className={styles.calHead}>
        <button
          className={styles.calArrow}
          onClick={() => move(-1)}
          aria-label="이전 달"
        >
          <svg width="8" height="12" viewBox="0 0 8 12" aria-hidden>
            <path
              d="M6 1 1.5 6 6 11"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
        <strong>
          {y}년 {m}월
        </strong>
        <button
          className={styles.calArrow}
          onClick={() => move(1)}
          disabled={`${month}-01` > max}
          aria-label="다음 달"
        >
          <svg width="8" height="12" viewBox="0 0 8 12" aria-hidden>
            <path
              d="M2 1l4.5 5L2 11"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      </div>
      <div className={styles.grid}>
        {WEEK.map((w) => (
          <span key={w} className={styles.week}>
            {w}
          </span>
        ))}
        {cells.map((d, i) =>
          d ? (
            <button
              key={d}
              className={`${styles.cell} ${d === value ? styles.selected : ""} ${d === max ? styles.today : ""}`}
              disabled={d > max}
              onClick={() => onPick(d)}
              aria-pressed={d === value}
            >
              {Number(d.slice(8))}
            </button>
          ) : (
            <span key={`e${i}`} />
          ),
        )}
      </div>
    </div>
  );
}
