import type { RiskLevel, TurnoverStatus } from "@/lib/types";

const RISK_ICON: Record<RiskLevel, string> = {
  BREACHED: "error",
  CRITICAL: "priority_high",
  AT_RISK: "warning",
  ON_TRACK: "check_circle",
  NO_DEADLINE: "remove",
  READY: "task_alt",
};

export function RiskBadge({ level, label }: { level: RiskLevel; label: string }) {
  return (
    <span className={`badge risk-${level}`}>
      <span className="material-symbols-outlined" style={{ fontSize: 14 }}>
        {RISK_ICON[level]}
      </span>
      {label}
    </span>
  );
}

export function StatusBadge({ status, label }: { status: TurnoverStatus; label: string }) {
  return <span className={`badge status status-${status}`}>{label}</span>;
}
