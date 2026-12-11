import type { Turnover } from "./types";

const TZ = "Asia/Seoul";

const timeFmt = new Intl.DateTimeFormat("ko-KR", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const dateFmt = new Intl.DateTimeFormat("ko-KR", { timeZone: TZ, month: "long", day: "numeric", weekday: "short" });

export const hhmm = (iso: string | null | undefined): string => (iso ? timeFmt.format(new Date(iso)) : "-");
export const longDate = (iso: string): string => dateFmt.format(new Date(iso.length === 10 ? `${iso}T12:00:00+09:00` : iso));

/** 분 → "1시간 5분" / "-25분" */
export function duration(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined) return "-";
  const sign = minutes < 0 ? "-" : "";
  const m = Math.abs(Math.round(minutes));
  if (m < 60) return `${sign}${m}분`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return `${sign}${h}시간${rest ? ` ${rest}분` : ""}`;
}

export const percent = (v: number | null | undefined, digits = 1): string => (v === null || v === undefined ? "-" : `${(v * 100).toFixed(digits)}%`);

/** KST 날짜 + "HH:mm" → ISO (오프셋 포함) */
export function kstIso(date: string, time: string): string {
  return new Date(`${date}T${time}:00+09:00`).toISOString();
}

/** ISO → KST "HH:mm" (time input 기본값용) */
export const toTimeInput = (iso: string): string => hhmm(iso);

/** ISO → KST 날짜 "YYYY-MM-DD" */
export function kstDate(iso: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
  return parts;
}

/**
 * 왜 이 방이 위험한가를 사람 말로. 예외 큐의 핵심: 등급만 보여주면 매니저가 다시 원인을 찾아야 한다.
 * 가장 행동에 가까운 이유부터 나열한다.
 */
export function riskReasons(t: Turnover, now: string): string[] {
  const reasons: string[] = [];
  if (t.status === "BLOCKED") reasons.push(`이슈: ${t.blockedReason ?? "사유 미기재"}`);
  if (t.risk.checkoutOverdue) {
    const late = Math.round((new Date(now).getTime() - new Date(t.outbound.checkOutAt).getTime()) / 60000);
    reasons.push(`퇴실 지연 ${duration(late)} (예정 ${hhmm(t.outbound.checkOutAt)})`);
  }
  if (t.unsalvageable) reasons.push("지금 시작해도 마감 초과 · 객실 변경 또는 게스트 안내 필요");
  else if (t.deferred) reasons.push("후순위로 조정됨 · 인력 추가 시 해결 가능");
  if (t.queueDelayMinutes >= 10 && t.status !== "BLOCKED") reasons.push(`인력 대기 ${duration(t.queueDelayMinutes)}`);
  if (t.inspectionRejectCount > 0) reasons.push(`점검 반려 ${t.inspectionRejectCount}회`);
  if (t.risk.level === "BREACHED") reasons.push(`마감 ${hhmm(t.risk.deadline)} 경과`);
  else if (t.risk.deadline && t.risk.slackMinutes !== null && t.risk.slackMinutes < 0)
    reasons.push(`예상 완료 ${hhmm(t.risk.projectedReadyAt)} > 마감 ${hhmm(t.risk.deadline)}`);
  else if (t.risk.deadline) reasons.push(`여유 ${duration(t.risk.slackMinutes)} (마감 ${hhmm(t.risk.deadline)})`);
  return reasons;
}

/** 하우스키퍼에게 보여줄 "다음 할 일" = 이슈 보고·반려를 제외한 첫 번째 가능 작업 */
export function primaryAction(t: Turnover) {
  return t.availableActions.find((a) => a.action !== "REPORT_ISSUE" && a.action !== "REJECT_INSPECTION") ?? null;
}
