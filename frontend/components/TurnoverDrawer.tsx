"use client";

import { useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { duration, hhmm, kstDate, kstIso, riskReasons, toTimeInput } from "@/lib/format";
import type { ScheduleImpact, Stay, Turnover, TurnoverAction, TurnoverEvent } from "@/lib/types";
import { RiskBadge, StatusBadge } from "./Badges";
import styles from "./TurnoverDrawer.module.css";

const ACTOR = "운영매니저";

export function TurnoverDrawer({
  turnover,
  now,
  onClose,
  onChanged,
}: {
  turnover: Turnover;
  now: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [events, setEvents] = useState<TurnoverEvent[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.events(turnover.id).then(setEvents).catch(() => setEvents([]));
  }, [turnover.id, turnover.version]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function run(action: TurnoverAction) {
    let note: string | undefined;
    if (action === "REPORT_ISSUE" || action === "REJECT_INSPECTION") {
      const input = window.prompt(action === "REPORT_ISSUE" ? "이슈 내용을 입력하세요 (예: 욕실 배수 불량)" : "반려 사유 (선택)");
      if (input === null) return;
      if (action === "REPORT_ISSUE" && !input.trim()) return setError("이슈 보고에는 사유가 필요합니다.");
      note = input.trim() || undefined;
    }
    setBusy(true);
    setError(null);
    try {
      await api.transition(turnover.id, action, ACTOR, note, turnover.version);
      onChanged();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className={styles.backdrop} onClick={onClose} />
      <aside className={styles.drawer} role="dialog" aria-label={`${turnover.room.number} 상세`}>
        <header className={styles.head}>
          <div>
            <div className={styles.room}>
              {turnover.room.number} <span>{turnover.room.typeLabel} · {turnover.room.floor}층</span>
            </div>
            <div className="row" style={{ marginTop: 6 }}>
              <RiskBadge level={turnover.risk.level} label={turnover.risk.label} />
              <StatusBadge status={turnover.status} label={turnover.statusLabel} />
              {turnover.priority && <span className="badge status">작업 순번 {turnover.priority}</span>}
            </div>
          </div>
          <button className="btn btn-ghost" onClick={onClose} aria-label="닫기">
            <span className="material-symbols-outlined">close</span>
          </button>
        </header>

        <div className={styles.body}>
          {error && <div className="error-banner">{error}</div>}

          <section>
            <h3 className={styles.h3}>판단 근거</h3>
            <dl className={styles.facts}>
              <dt>마감</dt>
              <dd className="num">{hhmm(turnover.risk.deadline)}</dd>
              <dt>예상 완료</dt>
              <dd className="num">{hhmm(turnover.readyAt ?? turnover.risk.projectedReadyAt)}</dd>
              <dt>여유</dt>
              <dd className="num">{turnover.status === "READY" ? "-" : duration(turnover.risk.slackMinutes)}</dd>
              <dt>남은 작업</dt>
              <dd className="num">{duration(turnover.risk.remainingWorkMinutes)}</dd>
            </dl>
            <ul className={styles.reasons}>
              {riskReasons(turnover, now).map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          </section>

          {turnover.availableActions.length > 0 && (
            <section>
              <h3 className={styles.h3}>현장 상태 변경</h3>
              <div className="row" style={{ flexWrap: "wrap" }}>
                {turnover.availableActions.map((a) => (
                  <button
                    key={a.action}
                    className={`btn ${a.action === "REPORT_ISSUE" ? "" : a.action === "REJECT_INSPECTION" ? "" : "btn-primary"}`}
                    disabled={busy}
                    onClick={() => run(a.action)}
                  >
                    {a.label}
                  </button>
                ))}
              </div>
            </section>
          )}

          <section>
            <h3 className={styles.h3}>예약</h3>
            <StayCard title="나가는 게스트" stay={turnover.outbound} kind="checkout" onChanged={onChanged} disabled={turnover.status !== "WAITING_CHECKOUT"} />
            {turnover.inbound ? (
              <StayCard title="다음 게스트" stay={turnover.inbound} kind="checkin" onChanged={onChanged} disabled={turnover.status === "READY"} />
            ) : (
              <div className={styles.stay}>
                <div className="muted">후속 예약 없음 — 마감 없이 여유 있게 처리</div>
              </div>
            )}
          </section>

          <section>
            <h3 className={styles.h3}>이력</h3>
            <ol className={styles.events}>
              {events.length === 0 && <li className="muted">기록 없음</li>}
              {[...events].reverse().map((e) => (
                <li key={e.id} className={styles[`ev${e.type}`]}>
                  <span className={styles.evTime}>{hhmm(e.occurredAt)}</span>
                  <span className={styles.evBody}>
                    <strong>{e.message ?? e.type}</strong>
                    <span className="muted"> · {e.actor}</span>
                  </span>
                </li>
              ))}
            </ol>
          </section>
        </div>
      </aside>
    </>
  );
}

/** 얼리 체크인 / 레이트 체크아웃: 미리보기 후 반영 */
function StayCard({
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
