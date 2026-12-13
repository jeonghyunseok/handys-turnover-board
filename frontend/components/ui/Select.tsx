"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import styles from "./Select.module.css";

export interface SelectOption<T extends string | number> {
  value: T;
  label: string;

  hint?: string;
  group?: string;
}

interface Props<T extends string | number> {
  label: string;
  value: T | null;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  placeholder?: string;

  variant?: "pill" | "field" | "cell";
  align?: "left" | "right";
  disabled?: boolean;
}

export function Select<T extends string | number>({
  label,
  value,
  options,
  onChange,
  placeholder = "선택",
  variant = "pill",
  align = "left",
  disabled,
}: Props<T>) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const wrap = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const listId = useId();
  const current = options.find((o) => o.value === value);
  const [fixed, setFixed] = useState<React.CSSProperties | undefined>();

  useEffect(() => {
    if (!open || variant !== "cell") return setFixed(undefined);
    const r = wrap.current!.getBoundingClientRect();
    setFixed({ position: "fixed", top: r.bottom + 4, left: r.left, right: "auto", minWidth: Math.max(r.width, 160), zIndex: 1000 });
    const close = (ev: Event) => {
      if (ev.type === "scroll" && list.current?.contains(ev.target as Node)) return;
      setOpen(false);
    };
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [open, variant]);

  useEffect(() => {
    if (!open) return;
    setActive(Math.max(0, options.findIndex((o) => o.value === value)));
    const close = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!wrap.current?.contains(t) && !list.current?.contains(t)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  function pick(o: SelectOption<T>) {
    onChange(o.value);
    setOpen(false);
  }

  function onKey(e: React.KeyboardEvent) {
    if (e.key === "Escape") return setOpen(false);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) return setOpen(true);
      setActive((i) => (i + (e.key === "ArrowDown" ? 1 : -1) + options.length) % options.length);
    }
    if ((e.key === "Enter" || e.key === " ") && open) {
      e.preventDefault();
      if (options[active]) pick(options[active]);
    }
  }

  let lastGroup: string | undefined;
  const listbox = (
      <ul ref={list} id={listId} role="listbox" aria-label={label} className={`${styles.list} ${styles[align]} ${open ? styles.listOpen : ""}`} style={fixed}>
        {options.map((o, i) => {
          const header = o.group && o.group !== lastGroup ? o.group : null;
          lastGroup = o.group;
          return (
            <li key={String(o.value)} role="presentation">
              {header && <div className={styles.group}>{header}</div>}
              <div
                role="option"
                aria-selected={o.value === value}
                className={`${styles.option} ${i === active ? styles.active : ""}`}
                onMouseEnter={() => setActive(i)}
                onClick={() => pick(o)}
              >
                <span>
                  {o.label}
                  {o.hint && <small>{o.hint}</small>}
                </span>
                {o.value === value && (
                  <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
                    <path d="M2.5 7.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                )}
              </div>
            </li>
          );
        })}
      </ul>
  );
  return (
    <div className={`${styles.wrap} ${variant === "cell" ? styles.block : ""}`} ref={wrap} onKeyDown={onKey}>
      <button
        type="button"
        className={`${styles.trigger} ${styles[variant]} ${open ? styles.open : ""}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={`${label}: ${current?.label ?? placeholder}`}
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
      >
        <span className={current ? styles.value : styles.placeholder}>{current?.label ?? placeholder}</span>
        <svg className={styles.chevron} width="10" height="6" viewBox="0 0 10 6" aria-hidden>
          <path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {variant === "cell" && fixed ? createPortal(listbox, document.body) : variant !== "cell" && listbox}
    </div>
  );
}
