"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import { duration, hhmm, kstDate, kstIso, toTimeInput } from "@/lib/format";
import type { ScheduleImpact, Stay } from "@/lib/types";
import { RiskBadge } from "./Badges";
import styles from "./TurnoverDrawer.module.css";

/** 일정 변경은 운영 매니저 화면에서만 한다 */
const ACTOR = "운영매니저";

/** 얼리 체크인 / 레이트 체크아웃: 미리보기 후 반영 */
export function StayCard({
  title,
  stay,
  kind,
  disabled,
  onChanged,
}: {
  title: string;
  stay: Stay;
  kind: "checkin" | "checkout";
  disabled: boolean;
  onChanged: () => void;
}) {
  const current = kind === "checkin" ? stay.checkInAt : stay.checkOutAt;
  const [editing, setEditing] = useState(false);
  const [time, setTime] = useState(toTimeInput(current));
  const [impact, setImpact] = useState<ScheduleImpact | null>(null);
  const [error, setError] = useState<string | null>(null);

  const change = () => {
    const iso = kstIso(kstDate(current), time);
    return kind === "checkin" ? { checkInAt: iso } : { checkOutAt: iso };
  };

  async function preview() {
    setError(null);
    try {
      setImpact(await api.scheduleImpact(stay.reservationId, change()));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function apply() {
    try {
      await api.reschedule(stay.reservationId, change(), ACTOR);
      setEditing(false);
      setImpact(null);
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  const affected = impact && (kind === "checkin" ? impact.inboundTurnover : impact.outboundTurnover);

  return (
    <div className={styles.stay}>
      <div className="row">
        <strong>{title}</strong>
        <span className="secondary">{stay.guest}</span>
        <span className="badge status">{stay.channelLabel}</span>
        <span className="spacer" />
        <span className="num">
          {kind === "checkin" ? "체크인" : "체크아웃"} <strong>{hhmm(current)}</strong>
        </span>
      </div>
      {!disabled && !editing && (
        <button className="btn btn-sm" style={{ marginTop: 8 }} onClick={() => setEditing(true)}>
          <span className="material-symbols-outlined">{kind === "checkin" ? "login" : "logout"}</span>
          {kind === "checkin" ? "얼리 체크인 요청" : "레이트 체크아웃 요청"}
        </button>
      )}
      {editing && (
        <div className={styles.edit}>
          <div className="row">
            <input type="time" className="input" value={time} onChange={(e) => (setTime(e.target.value), setImpact(null))} step={600} />
            <button className="btn" onClick={preview}>
              영향 미리보기
            </button>
            <button className="btn btn-ghost" onClick={() => (setEditing(false), setImpact(null))}>
              취소
            </button>
          </div>
          {error && <div className="error-banner" style={{ marginTop: 8 }}>{error}</div>}
          {impact && (
            <div className={`${styles.impact} ${impact.safe ? styles.safe : styles.unsafe}`}>
              {impact.conflict ? (
                <div>{impact.conflict}</div>
              ) : affected ? (
                <>
                  <div className="row">
                    <span>{affected.roomNumber}호 턴오버</span>
                    <RiskBadge level={affected.before.level} label={affected.before.label} />
                    <span className="material-symbols-outlined">arrow_forward</span>
                    <RiskBadge level={affected.after.level} label={affected.after.label} />
                  </div>
                  <div className="secondary" style={{ marginTop: 4 }}>
                    마감 {hhmm(affected.before.deadline)} → {hhmm(affected.after.deadline)} · 여유 {duration(affected.before.slackMinutes)} →{" "}
                    {duration(affected.after.slackMinutes)}
                  </div>
                  {affected.otherRoomsNewlyLate.length > 0 && (
                    <div className="secondary" style={{ marginTop: 4 }}>
                      인력이 이 방으로 몰리면서 {affected.otherRoomsNewlyLate.join(", ")}호가 새로 늦어집니다
                    </div>
                  )}
                </>
              ) : (
                <div>영향받는 턴오버 없음</div>
              )}
              <div className="row" style={{ marginTop: 10 }}>
                <strong>{impact.safe
                    ? "여유를 두고 준비 가능 — 승인해도 됩니다"
                    : affected && affected.after.level === "AT_RISK" && affected.otherRoomsNewlyLate.length === 0
                      ? "빠듯합니다 — 퇴실 지연·청소 편차를 흡수할 여유가 없습니다"
                      : "준비가 늦어질 수 있습니다"}</strong>
                <span className="spacer" />
                {!impact.conflict && (
                  <button className={`btn btn-sm ${impact.safe ? "btn-primary" : "btn-accent"}`} onClick={apply}>
                    {impact.safe ? "승인·반영" : "그래도 반영"}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
