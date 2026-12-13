"use client";

import { useTweenedNumber } from "@/lib/motion";
import { InfoTip } from "./InfoTip";
import type { Tone } from "./Tag";
import styles from "./ui.module.css";

interface Props {
  label: string;
  value: number | null;
  unit?: string;
  digits?: number;
  note?: string;
  info?: string[];
  prefix?: string;

  tone?: Tone;
}

export function Stat({ label, value, unit, digits = 0, note, info, prefix, tone = "gray" }: Props) {
  const shown = useTweenedNumber(value ?? 0);
  return (
    <div className={styles.stat}>
      <span className={`${styles.statDot} ${styles[`dot_${tone}`]}`} aria-hidden />
      <div className={styles.statLabel}>
        {label}
        {info && <InfoTip label={label} lines={info} />}
      </div>
      <div className={styles.statValue}>
        {value === null ? "-" : `${prefix ?? ""}${shown.toFixed(digits)}`}
        {value !== null && unit ? <span className={styles.statUnit}>{unit}</span> : null}
      </div>
      {note ? <div className={styles.statNote}>{note}</div> : null}
    </div>
  );
}
