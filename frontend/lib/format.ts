import type { Turnover } from "./types";

const TZ = "Asia/Seoul";

const timeFmt = new Intl.DateTimeFormat("ko-KR", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const dateFmt = new Intl.DateTimeFormat("ko-KR", { timeZone: TZ, month: "long", day: "numeric", weekday: "short" });

export const hhmm = (iso: string | null | undefined): string => (iso ? timeFmt.format(new Date(iso)) : "-");
export const longDate = (iso: string): string => dateFmt.format(new Date(iso.length === 10 ? `${iso}T12:00:00+09:00` : iso));

export function duration(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined) return "-";
  const sign = minutes < 0 ? "-" : "";
  const m = Math.abs(Math.round(minutes));
  if (m < 60) return `${sign}${m}분`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return `${sign}${h}시간${rest ? ` ${rest}분` : ""}`;
}

export function kstIso(date: string, time: string): string {
  return new Date(`${date}T${time}:00+09:00`).toISOString();
}

export function reason(t: Turnover, now: string): string | null {
  const { level, deadline, projectedReadyAt, slackMinutes } = t.risk;
  if (level !== "BREACHED" && level !== "CRITICAL" && level !== "AT_RISK") return null;
  if (level === "BREACHED") return `마감 ${hhmm(deadline)} 경과, 객실 변경 또는 게스트 안내 필요`;

  const causes: string[] = [];
  if (t.risk.checkoutOverdue) {
    const late = Math.round((new Date(now).getTime() - new Date(t.checkOutAt).getTime()) / 60000);
    causes.push(`퇴실 ${duration(late)} 지연`);
  }
  if (t.queueDelayMinutes >= 10) causes.push(`인력 대기 ${duration(t.queueDelayMinutes)}`);
  const cause = causes.length ? `${causes.join(", ")}, ` : "";

  if (level === "CRITICAL") {
    const after = `예상 완료 ${hhmm(projectedReadyAt)}, 마감 ${hhmm(deadline)} 대비 ${duration(-(slackMinutes ?? 0))} 지연`;
    return t.deferred ? `${cause}${after}, 타 객실 우선으로 후순위` : `${cause}${after}`;
  }
  return `${cause}여유 ${duration(slackMinutes)}${t.priority ? `, 순번 ${t.priority} 즉시 착수` : ""}`;
}

export const nextAction = (t: Turnover) => t.availableActions[0] ?? null;
