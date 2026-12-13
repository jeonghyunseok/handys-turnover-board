"use client";

import styles from "./ui.module.css";

interface Option<T extends string | number> {
  value: T;
  label: string;
  count?: number;
}

interface Props<T extends string | number> {
  label: string;
  options: Option<T>[];
  value: T | null;
  onChange: (value: T) => void;
}

export function ChipGroup<T extends string | number>({ label, options, value, onChange }: Props<T>) {
  return (
    <div role="radiogroup" aria-label={label} className={styles.chips}>
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={selected}
            className={`${styles.chip} ${selected ? styles.chipSelected : ""}`}
            onClick={() => onChange(o.value)}
          >
            {o.label}
            {o.count !== undefined && <span className={styles.chipCount}>{o.count}</span>}
          </button>
        );
      })}
    </div>
  );
}
