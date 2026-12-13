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
  if (level === "BREACHED") return `마감 ${hhmm(deadline)}이 지났습니다. 객실 변경이나 게스트 안내가 필요합니다.`;

  const causes: string[] = [];
  if (t.risk.checkoutOverdue) {
    const late = Math.round((new Date(now).getTime() - new Date(t.checkOutAt).getTime()) / 60000);
    causes.push(`퇴실이 ${duration(late)} 늦어지고 있고`);
  }
  if (t.queueDelayMinutes >= 10) causes.push(`손이 빌 때까지 ${duration(t.queueDelayMinutes)} 기다려야 해서`);
  const cause = causes.length ? `${causes.join(" ")} ` : "";

  if (level === "CRITICAL") {
    const after = `예상 완료 ${hhmm(projectedReadyAt)}, 마감 ${hhmm(deadline)}보다 ${duration(-(slackMinutes ?? 0))} 늦습니다.`;
    return t.deferred ? `${cause}${after} 다른 방을 지키려고 뒤로 미뤘습니다.` : `${cause}${after}`;
  }
  return `${cause}여유가 ${duration(slackMinutes)}뿐입니다. ${t.priority ? `순번 ${t.priority}번으로 지금 시작해야 합니다.` : ""}`.trim();
}

export const nextAction = (t: Turnover) => t.availableActions[0] ?? null;
