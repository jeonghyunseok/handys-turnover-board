"use client";

import { useEffect, useState } from "react";
import { AppHeader } from "@/components/AppHeader";
import { RiskBadge, StatusBadge } from "@/components/Badges";
import { api, ApiError } from "@/lib/api";
import { duration, hhmm, primaryAction } from "@/lib/format";
import { usePolling, useProperty } from "@/lib/hooks";
import type { Housekeeper, Turnover, TurnoverAction } from "@/lib/types";
import styles from "./housekeeper.module.css";

const NAME_KEY = "turnover.housekeeper";

/**
 * 하우스키퍼 모바일 화면. 한 손으로, 장갑 낀 채로도 누를 수 있게 큰 버튼 하나("다음 할 일")에 집중한다.
 * 순서는 보드가 계산한 작업 순번(인력 경합 반영)을 따른다.
 */
export default function HousekeeperPage() {
  const { properties, propertyId, setPropertyId } = useProperty();
  const [housekeepers, setHousekeepers] = useState<Housekeeper[]>([]);
  const [name, setName] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  useEffect(() => {
    if (!propertyId) return;
    api.housekeepers(propertyId).then((list) => {
      setHousekeepers(list);
      let saved = "";
      try {
        saved = localStorage.getItem(NAME_KEY) ?? "";
      } catch {
        /* ignore */
      }
      setName(list.some((h) => h.name === saved) ? saved : (list[0]?.name ?? ""));
    });
  }, [propertyId]);

  const tasks = usePolling(async () => (propertyId && name ? api.tasks(propertyId, name) : []), [propertyId, name], 10_000);

  function choose(n: string) {
    setName(n);
    try {
      localStorage.setItem(NAME_KEY, n);
    } catch {
      /* ignore */
    }
  }

  async function act(t: Turnover, action: TurnoverAction) {
    let note: string | undefined;
    if (action === "REPORT_ISSUE") {
      const input = window.prompt("어떤 문제가 있나요? (예: 욕실 배수 불량, 비품 파손)");
      if (!input?.trim()) return;
      note = input.trim();
    }
    setBusyId(t.id);
    setError(null);
    try {
      // 미배정 방을 시작하면 내가 맡는다
      if (!t.assignee && action === "START_CLEANING") await api.assign(t.id, name, name);
      await api.transition(t.id, action, name, note);
      await tasks.refresh();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : String(e));
      await tasks.refresh();
    } finally {
      setBusyId(null);
    }
  }

  const list = tasks.data ?? [];
  const active = list.filter((t) => t.status !== "READY");
  const done = list.filter((t) => t.status === "READY" && t.assignee === name);

  return (
    <>
      <AppHeader properties={properties} propertyId={propertyId} onPropertyChange={setPropertyId} />
      <main className={styles.page}>
        <div className={styles.who}>
          <span className="material-symbols-outlined">badge</span>
          <select className="select" value={name} onChange={(e) => choose(e.target.value)} aria-label="이름 선택">
            {housekeepers.map((h) => (
              <option key={h.id} value={h.name}>
                {h.name}
              </option>
            ))}
          </select>
          <span className="spacer" />
          <span className="secondary">
            남은 방 <strong>{active.length}</strong> · 완료 <strong>{done.length}</strong>
          </span>
        </div>

        {error && <div className="error-banner">{error}</div>}
        {tasks.error && <div className="error-banner">불러오기 실패: {tasks.error}</div>}

        {active.length === 0 && !tasks.loading && <div className={`card ${styles.empty}`}>지금 맡을 방이 없습니다 👏</div>}

        <ol className={styles.list}>
          {active.map((t, i) => {
            const next = primaryAction(t);
            const mine = t.assignee === name;
            const canIssue = t.availableActions.some((a) => a.action === "REPORT_ISSUE");
            return (
              <li key={t.id} className={`card ${styles.task} ${styles[t.risk.level]} ${i === 0 ? styles.first : ""}`}>
                <div className={styles.top}>
                  <div>
                    <div className={styles.room}>{t.room.number}</div>
                    <div className="muted">
                      {t.room.typeLabel} · {t.room.floor}층
                    </div>
                  </div>
                  <div className={styles.badges}>
                    <RiskBadge level={t.risk.level} label={t.risk.label} />
                    <StatusBadge status={t.status} label={t.statusLabel} />
                    {!mine && <span className="badge status">미배정</span>}
                  </div>
                </div>

                <div className={styles.times}>
                  <div>
                    <span>다음 체크인</span>
                    <strong>{t.inbound ? hhmm(t.inbound.checkInAt) : "없음"}</strong>
                  </div>
                  <div>
                    <span>준비 마감</span>
                    <strong>{hhmm(t.risk.deadline)}</strong>
                  </div>
                  <div>
                    <span>여유</span>
                    <strong style={{ color: (t.risk.slackMinutes ?? 1) < 0 ? "var(--risk-critical)" : undefined }}>
                      {duration(t.risk.slackMinutes)}
                    </strong>
                  </div>
                </div>

                {t.status === "WAITING_CHECKOUT" && (
                  <div className={styles.hint}>
                    퇴실 예정 {hhmm(t.outbound.checkOutAt)}
                    {t.risk.checkoutOverdue && " · 지연 중 — 문 앞 확인 후 퇴실 처리"}
                  </div>
                )}
                {t.status === "BLOCKED" && <div className={styles.hint}>이슈: {t.blockedReason} · 시설팀 확인 대기</div>}

                <div className={styles.actions}>
                  {next && (
                    <button className="btn btn-primary btn-lg" disabled={busyId === t.id} onClick={() => act(t, next.action)} style={{ flex: 1 }}>
                      {next.action === "START_CLEANING" && !mine ? "내가 맡고 청소 시작" : next.label}
                    </button>
                  )}
                  {canIssue && (
                    <button className="btn btn-lg" disabled={busyId === t.id} onClick={() => act(t, "REPORT_ISSUE")} aria-label="이슈 보고">
                      <span className="material-symbols-outlined">report</span>
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ol>

        {done.length > 0 && (
          <details className={styles.done}>
            <summary>오늘 완료한 방 {done.length}</summary>
            <ul>
              {done.map((t) => (
                <li key={t.id}>
                  <strong>{t.room.number}</strong> · {hhmm(t.readyAt)} 입실 가능 {t.risk.readyLate && <span style={{ color: "var(--risk-breached)" }}>(마감 초과)</span>}
                </li>
              ))}
            </ul>
          </details>
        )}
      </main>
    </>
  );
}
