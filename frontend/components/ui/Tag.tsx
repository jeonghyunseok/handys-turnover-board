import type { ReactNode } from "react";
import type { RiskLevel, Turnover, TurnoverStatus } from "@/lib/types";
import styles from "./ui.module.css";

export type Tone = "danger" | "warn" | "info" | "success" | "gray";

export function Tag({ tone = "gray", children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`${styles.tag} ${styles[`tag_${tone}`]}`}>{children}</span>;
}

export const RISK_TONE: Record<RiskLevel, Tone> = {
  BREACHED: "danger",
  CRITICAL: "danger",
  AT_RISK: "warn",
  ON_TRACK: "gray",
  NO_DEADLINE: "gray",
  READY: "success",
};

export const STATUS_TONE: Record<TurnoverStatus, Tone> = {
  WAITING_CHECKOUT: "gray",
  DIRTY: "gray",
  CLEANING: "info",
  READY: "success",
};

export const JUDGE_ORDER = ["마감 지남", "늦음", "빠듯함", "여유", "다음 예약 없음", "늦게 완료", "정시 완료"];

export function judge(t: Turnover): { label: string; tone: Tone } {
  if (t.status === "READY") {
    const late = t.risk.deadline && t.readyAt && new Date(t.readyAt) > new Date(t.risk.deadline);
    return late ? { label: "늦게 완료", tone: "danger" } : { label: "정시 완료", tone: "success" };
  }
  return { label: t.risk.label, tone: RISK_TONE[t.risk.level] };
}

export function JudgeTag({ t }: { t: Turnover }) {
  const j = judge(t);
  return <Tag tone={j.tone}>{j.label}</Tag>;
}

export const isAlert = (level: RiskLevel) => level === "CRITICAL" || level === "BREACHED";
