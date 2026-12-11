import type { BoardSummary, SlaMetrics } from "@/lib/types";
import { duration, percent } from "@/lib/format";
import styles from "./SummaryTiles.module.css";

export function SummaryTiles({ summary, metrics }: { summary: BoardSummary; metrics: SlaMetrics | null }) {
  const progress = summary.total ? summary.ready / summary.total : 0;
  return (
    <div className={styles.grid}>
      <Tile
        label="오늘 정시 준비율"
        value={percent(metrics?.onTimeRate ?? null)}
        sub={metrics ? `판정 ${metrics.decided}건 중 ${metrics.onTime}건 정시` : "판정된 턴오버 없음"}
        tone="brand"
      />
      <Tile
        label="지금 봐야 할 방"
        value={`${summary.attention}`}
        unit="실"
        sub={`위반 ${summary.byLevel.BREACHED} · 개입 ${summary.byLevel.CRITICAL} · 주의 ${summary.byLevel.AT_RISK}`}
        tone={summary.byLevel.BREACHED + summary.byLevel.CRITICAL > 0 ? "danger" : summary.attention > 0 ? "warn" : "ok"}
      />
      <Tile
        label="예상 지각"
        value={`${summary.projectedLate}`}
        unit="실"
        sub={`하우스키퍼 ${summary.staff}명 기준`}
        tone={summary.projectedLate > 0 ? "danger" : "ok"}
      />
      <Tile label="입실 준비 완료" value={`${summary.ready}/${summary.total}`} sub={`진행률 ${Math.round(progress * 100)}%`} progress={progress} />
      <Tile
        label="퇴실 지연 · 미배정"
        value={`${summary.checkoutOverdue} · ${summary.unassigned}`}
        sub={metrics?.avgEarlyWarningLeadMinutes != null ? `평균 조기 경보 ${duration(metrics.avgEarlyWarningLeadMinutes)} 전` : "조기 경보 기록 없음"}
      />
    </div>
  );
}

function Tile({
  label,
  value,
  unit,
  sub,
  tone,
  progress,
}: {
  label: string;
  value: string;
  unit?: string;
  sub?: string;
  tone?: "brand" | "danger" | "warn" | "ok";
  progress?: number;
}) {
  return (
    <div className={`card ${styles.tile} ${tone ? styles[tone] : ""}`}>
      <div className={styles.label}>{label}</div>
      <div className={styles.value}>
        {value}
        {unit && <span className={styles.unit}>{unit}</span>}
      </div>
      {progress !== undefined && (
        <div className={styles.bar}>
          <div style={{ width: `${progress * 100}%` }} />
        </div>
      )}
      {sub && <div className={styles.sub}>{sub}</div>}
    </div>
  );
}

export function StaffingBanner({ summary }: { summary: BoardSummary }) {
  if (summary.projectedLate === 0) return null;
  const extra = summary.extraStaffNeeded;
  const fixable = summary.projectedLate - summary.unsalvageable;
  return (
    <div className={styles.banner} role="status">
      <span className="material-symbols-outlined">groups</span>
      <div>
        <strong>
          현재 인력 {summary.staff}명으로는 {summary.projectedLate}개 방이 마감을 넘길 것으로 예상됩니다.
        </strong>
        <div className={styles.bannerSub}>
          {fixable > 0 &&
            (extra === null
              ? `대기열 때문에 늦는 ${fixable}개 방은 추가 인력 5명으로도 해결되지 않습니다. `
              : `하우스키퍼를 최대 ${extra}명 추가하면 대기열 때문에 늦는 ${fixable}개 방을 지킬 수 있습니다. `)}
          {summary.unsalvageable > 0 &&
            `${summary.unsalvageable}개 방은 지금 시작해도 늦습니다 → 객실 변경·게스트 안내를 검토하세요.`}
        </div>
      </div>
    </div>
  );
}
