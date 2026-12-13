"use client";

import { useEffect, useState } from "react";
import { useShell } from "@/components/shell/AppShell";
import { Button } from "@/components/ui/Button";
import { ListSkeleton, Spinner } from "@/components/ui/Loading";
import { RISK_TONE, STATUS_TONE, Tag } from "@/components/ui/Tag";
import { api, ApiError } from "@/lib/api";
import { duration, hhmm, nextAction } from "@/lib/format";
import { usePolling } from "@/lib/hooks";
import { prefersReducedMotion, useFlip } from "@/lib/motion";
import type { Housekeeper, Turnover } from "@/lib/types";
import styles from "./housekeeper.module.css";

export default function HousekeeperPage() {
  const { role } = useShell();
  return role === "HOUSEKEEPER" ? <MyWork /> : <StaffOverview />;
}

const DOOR_HINT: Record<string, string> = {
  WAITING_CHECKOUT: "게스트가 나가면 도어락이 퇴실로 기록합니다.",
  DIRTY: "직원 코드로 문을 열면 청소 시작으로 기록됩니다.",
  CLEANING: "청소를 마치고 문을 닫고 나오면 완료로 기록됩니다.",
};
const LEAVE_MS = 240;

function MyWork() {
  const { propertyId, actor } = useShell();
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [leavingId, setLeavingId] = useState<number | null>(null);

  const tasks = usePolling(async () => (propertyId ? api.tasks(propertyId, actor) : []), [propertyId, actor], 10_000);
  const list = tasks.data ?? [];

  const todo = list.filter((t) => t.status !== "READY").sort((a, b) => Number(b.status === "CLEANING") - Number(a.status === "CLEANING"));
  const done = list.filter((t) => t.status === "READY");
  const [first, ...rest] = todo;
  const listRef = useFlip<HTMLOListElement>([rest.map((t) => t.id).join(",")]);

  async function manual(t: Turnover) {
    const next = nextAction(t);
    if (!next) return;
    setBusyId(t.id);
    setError(null);
    try {
      await api.transition(t.id, next.action, t.version, "도어락 기록 누락");
      if (next.action === "FINISH_CLEANING" && !prefersReducedMotion()) {
        setLeavingId(t.id);
        await new Promise((r) => setTimeout(r, LEAVE_MS));
      }
    } catch (e) {
      setError(e instanceof ApiError && e.status === 409 ? "다른 사람이 먼저 바꿨습니다. 새로 불러왔어요." : String((e as Error).message ?? e));
    } finally {
      await tasks.refresh();
      setLeavingId(null);
      setBusyId(null);
    }
  }

  return (
    <div className={styles.main}>
      <p className={styles.hello}>
        <strong>{actor}</strong>님, 오늘 끝낸 방 {done.length}실{tasks.loading && tasks.data && <Spinner size={12} />}
      </p>

      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}

      <section aria-label="다음 작업" className={styles.section}>
        <h2 className={styles.label}>다음 작업</h2>
        {!tasks.data ? (
          <ListSkeleton rows={1} />
        ) : first ? (
          <NextCard key={first.id} t={first} busy={busyId === first.id} leaving={leavingId === first.id} onManual={() => manual(first)} />
        ) : (
          <p className={styles.empty}>지금 맡을 방이 없습니다.</p>
        )}
      </section>

      {rest.length > 0 && (
        <section aria-label="대기" className={styles.section}>
          <h2 className={styles.label}>대기 {rest.length}실</h2>
          <ol ref={listRef} className={styles.queue}>
            {rest.map((t) => (
              <li key={t.id} data-flip-key={t.id} className={styles.queueRow}>
                <span className={styles.order}>{t.priority ?? "-"}</span>
                <strong>{t.room.number}</strong>
                <span className={styles.muted}>{t.assignee === actor ? "내 배정" : t.statusLabel}</span>
                <span className={styles.deadline}>{t.risk.deadline ? `${hhmm(t.risk.deadline)}까지` : ""}</span>
                <Tag tone={RISK_TONE[t.risk.level]}>{t.risk.label}</Tag>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}

function NextCard({ t, busy, leaving, onManual }: { t: Turnover; busy: boolean; leaving: boolean; onManual: () => void }) {
  const next = nextAction(t);
  return (
    <article className={`${styles.card} ${leaving ? styles.leaving : ""}`}>
      <div className={styles.cardTop}>
        <div>
          <div className={styles.room}>{t.room.number}</div>
          <div className={styles.muted}>{t.room.typeLabel}</div>
        </div>
        <div className={styles.tags}>
          <Tag tone={STATUS_TONE[t.status]}>{t.statusLabel}</Tag>
          <Tag tone={RISK_TONE[t.risk.level]}>{t.risk.label}</Tag>
        </div>
      </div>

      <dl className={styles.facts}>
        <div>
          <dt>준비 마감</dt>
          <dd>{hhmm(t.risk.deadline)}</dd>
        </div>
        <div>
          <dt>예상 완료</dt>
          <dd>{hhmm(t.risk.projectedReadyAt)}</dd>
        </div>
        <div>
          <dt>여유</dt>
          <dd>{t.risk.deadline ? duration(t.risk.slackMinutes) : "-"}</dd>
        </div>
      </dl>

      {t.status === "WAITING_CHECKOUT" && (
        <p className={styles.hint}>
          퇴실 예정 {hhmm(t.checkOutAt)}
          {t.risk.checkoutOverdue ? ", 지났습니다. 문 앞에서 확인해 주세요." : ""}
        </p>
      )}

      <p className={styles.door}>
        <span className={styles.doorDot} aria-hidden />
        {DOOR_HINT[t.status]}
      </p>

      {next && (
        <Button variant="ghost" size="sm" busy={busy} onClick={onManual} className={styles.manual}>
          수동 기록: {next.label}
        </Button>
      )}
    </article>
  );
}

function StaffOverview() {
  const { board, propertyId, openTurnover } = useShell();
  const [staff, setStaff] = useState<Housekeeper[] | null>(null);
  useEffect(() => {
    if (propertyId) api.housekeepers(propertyId).then(setStaff).catch(() => setStaff([]));
  }, [propertyId]);

  if (!board || !staff) return <ListSkeleton rows={3} />;

  const by = (name: string) => board.turnovers.filter((t) => t.assignee === name);
  const unassigned = board.turnovers
    .filter((t) => !t.assignee && t.status !== "READY")
    .sort((a, b) => (a.priority ?? 99) - (b.priority ?? 99));

  return (
    <div className={styles.overview}>
      <p className={styles.lead}>
        하우스키퍼 {staff.length}명, 기록은 도어락이 자동으로 남깁니다. 방을 누르면 담당을 바꾸거나 이력을 볼 수 있습니다.
      </p>
      <div className={styles.staffGrid}>
        {staff.map((h) => {
          const mine = by(h.name);
          const now = mine.find((t) => t.status === "CLEANING");
          const queued = mine.filter((t) => t.status === "WAITING_CHECKOUT" || t.status === "DIRTY");
          const done = mine.filter((t) => t.status === "READY");
          return (
            <article key={h.id} className={styles.staffCard}>
              <header>
                <strong>{h.name}</strong>
                <Tag tone={now ? "info" : "gray"}>{now ? "청소 중" : "대기"}</Tag>
              </header>
              {now ? (
                <button className={styles.current} onClick={() => openTurnover(now.id)}>
                  <span className={styles.currentRoom}>{now.room.number}</span>
                  <span>
                    {now.room.typeLabel}, 예상 완료 <b>{hhmm(now.risk.projectedReadyAt)}</b>
                  </span>
                  <Tag tone={RISK_TONE[now.risk.level]}>{now.risk.label}</Tag>
                </button>
              ) : (
                <p className={styles.idle}>지금 맡은 방이 없습니다</p>
              )}
              <dl className={styles.counts}>
                <div>
                  <dt>완료</dt>
                  <dd>{done.length}</dd>
                </div>
                <div>
                  <dt>배정</dt>
                  <dd>{queued.length}</dd>
                </div>
              </dl>
              {queued.length > 0 && (
                <div className={styles.chipsRow}>
                  {queued.map((t) => (
                    <button key={t.id} className={styles.roomChip} onClick={() => openTurnover(t.id)}>
                      {t.room.number}
                    </button>
                  ))}
                </div>
              )}
            </article>
          );
        })}
      </div>

      <section className={styles.section}>
        <h2 className={styles.label}>미배정 {unassigned.length}실</h2>
        {unassigned.length === 0 ? (
          <p className={styles.empty}>모든 방에 담당이 있습니다.</p>
        ) : (
          <ol className={styles.queue}>
            {unassigned.map((t) => (
              <li key={t.id}>
                <button className={styles.queueButton} onClick={() => openTurnover(t.id)}>
                  <span className={styles.order}>{t.priority ?? "-"}</span>
                  <strong>{t.room.number}</strong>
                  <span className={styles.muted}>{t.statusLabel}</span>
                  <span className={styles.deadline}>{t.risk.deadline ? `${hhmm(t.risk.deadline)}까지` : ""}</span>
                  <Tag tone={RISK_TONE[t.risk.level]}>{t.risk.label}</Tag>
                </button>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
