"use client";

import { useEffect, useState } from "react";
import { useShell } from "@/components/shell/AppShell";
import { Button } from "@/components/ui/Button";
import { ListSkeleton, Spinner } from "@/components/ui/Loading";
import { Select } from "@/components/ui/Select";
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
  WAITING_CHECKOUT: "퇴실: 게스트 출입 시 자동 기록",
  DIRTY: "청소 시작: 직원 코드 출입 시 자동 기록",
  CLEANING: "청소 완료: 직원 퇴장 시 자동 기록",
};
const LEAVE_MS = 240;
function since(d: Date) {
  const minutes = Math.floor((Date.now() - d.getTime()) / 60_000);
  return minutes < 1 ? "방금 갱신" : `${minutes}분 전 갱신`;
}

function MyWork() {
  const { propertyId, actor, actorName, openTurnover } = useShell();
  const [armedId, setArmedId] = useState<number | null>(null);
  useEffect(() => {
    if (armedId === null) return;
    const timer = setTimeout(() => setArmedId(null), 4000);
    return () => clearTimeout(timer);
  }, [armedId]);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [leavingId, setLeavingId] = useState<number | null>(null);

  const tasks = usePolling(
    async () => (propertyId ? api.tasks(propertyId, actor) : []),
    [propertyId, actor],
    10_000,
  );
  const list = tasks.data ?? [];

  const todo = list
    .filter((t) => t.status !== "READY")
    .sort(
      (a, b) =>
        Number(b.status === "CLEANING") - Number(a.status === "CLEANING"),
    );
  const done = list.filter((t) => t.status === "READY");
  const [first, ...rest] = todo;
  const listRef = useFlip<HTMLOListElement>([rest.map((t) => t.id).join(",")]);

  async function reopen(t: Turnover) {
    setBusyId(t.id);
    setError(null);
    try {
      await api.transition(t.id, "REOPEN", t.version, "완료 오기록");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      await tasks.refresh();
      setBusyId(null);
    }
  }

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
      setError(
        e instanceof ApiError && e.status === 409
          ? "변경 충돌, 최신 정보로 갱신"
          : String((e as Error).message ?? e),
      );
    } finally {
      await tasks.refresh();
      setLeavingId(null);
      setBusyId(null);
    }
  }

  return (
    <div className={styles.main} data-tour="tasks">
      <div className={styles.helloRow}>
        <p className={styles.hello}>
          <span>
            <strong>{actorName}</strong>님, 오늘 끝낸 방 {done.length}실
          </span>
          {tasks.loading && tasks.data && <Spinner size={12} />}
        </p>
        {tasks.updatedAt && (
          <span className={styles.synced}>
            {tasks.error ? "연결 끊김, " : ""}
            {since(tasks.updatedAt)}
          </span>
        )}
      </div>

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
          <NextCard
            key={first.id}
            t={first}
            busy={busyId === first.id}
            leaving={leavingId === first.id}
            onManual={() => manual(first)}
          />
        ) : (
          <p className={styles.empty}>대기 객실 없음</p>
        )}
      </section>

      {rest.length > 0 && (
        <section aria-label="남은 배정" className={styles.section}>
          <h2 className={styles.label}>남은 배정 {rest.length}실</h2>
          <ol ref={listRef} className={styles.queue}>
            {rest.map((t) => (
              <li key={t.id} data-flip-key={t.id} className={styles.queueRow}>
                <span className={styles.order}>{t.priority ?? "-"}</span>
                <strong>{t.room.number}</strong>
                <span className={styles.muted}>{t.statusLabel}</span>
                <span className={styles.deadline}>
                  {t.risk.deadline ? `${hhmm(t.risk.deadline)}까지` : ""}
                </span>
                <Tag tone={RISK_TONE[t.risk.level]}>{t.risk.label}</Tag>
              </li>
            ))}
          </ol>
        </section>
      )}

      {done.length > 0 && (
        <section aria-label="끝낸 방" className={styles.section}>
          <h2 className={styles.label}>끝낸 방 {done.length}실</h2>
          <p className={styles.doneNote}>
            완료 후 20분 안에는 되돌려 청소를 이어 갈 수 있습니다. 시간이 지난
            방은 매니저에게 요청하세요.
          </p>
          <ol className={styles.queue}>
            {done.map((t) => (
              <li key={t.id} className={styles.assignRow}>
                <button
                  className={`${styles.queueButton} ${styles.doneButton}`}
                  onClick={() => openTurnover(t.id)}
                >
                  <strong>{t.room.number}</strong>
                  <span className={styles.muted}>{t.room.typeLabel}</span>
                  <span className={styles.deadline}>
                    완료 {hhmm(t.readyAt)}
                    {t.reopenable && t.reopenUntil
                      ? `, ${hhmm(t.reopenUntil)}까지`
                      : ""}
                  </span>
                </button>
                <Button
                  size="sm"
                  variant={armedId === t.id ? "primary" : "secondary"}
                  disabled={!t.reopenable || busyId !== null}
                  busy={busyId === t.id}
                  title={
                    t.reopenable
                      ? undefined
                      : "완료 후 20분이 지나 되돌릴 수 없음"
                  }
                  onClick={() => {
                    if (armedId !== t.id) return setArmedId(t.id);
                    setArmedId(null);
                    reopen(t);
                  }}
                >
                  {armedId === t.id ? "한 번 더" : "되돌리기"}
                </Button>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}

function NextCard({
  t,
  busy,
  leaving,
  onManual,
}: {
  t: Turnover;
  busy: boolean;
  leaving: boolean;
  onManual: () => void;
}) {
  const next = nextAction(t);
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const timer = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(timer);
  }, [armed]);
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
          {t.risk.checkoutOverdue ? ", 퇴실 시각 경과, 현장 확인 필요" : ""}
        </p>
      )}

      {t.earlyRequest && (
        <p className={styles.hint}>
          이른 입실 요청 {hhmm(t.earlyRequest.requestedAt)}, 안내{" "}
          {hhmm(t.earlyRequest.offeredAt)}
        </p>
      )}

      <p className={styles.door}>
        <span className={styles.doorDot} aria-hidden />
        {DOOR_HINT[t.status]}
      </p>

      {next && (
        <Button
          variant={armed ? "primary" : "secondary"}
          block
          busy={busy}
          onClick={() => {
            if (!armed) return setArmed(true);
            setArmed(false);
            onManual();
          }}
          className={styles.manual}
        >
          {armed
            ? `한 번 더 눌러 ${next.label} 기록`
            : `수동 기록: ${next.label}`}
        </Button>
      )}
    </article>
  );
}

function StaffOverview() {
  const { board, propertyId, openTurnover, refreshBoard, refreshStaff } =
    useShell();
  const [staff, setStaff] = useState<Housekeeper[] | null>(null);
  const [version, setVersion] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  useEffect(() => {
    if (propertyId)
      api
        .housekeepers(propertyId)
        .then(setStaff)
        .catch(() => setStaff([]));
  }, [propertyId, version]);

  if (!board || !staff) return <ListSkeleton rows={3} />;

  const open = board.turnovers.filter((t) => t.status !== "READY");
  const byPriority = (a: Turnover, b: Turnover) =>
    (a.priority ?? 99) - (b.priority ?? 99);
  const mine = (code: string) =>
    open
      .filter((t) => t.assigneeCode === code)
      .sort(
        (a, b) =>
          Number(b.status === "CLEANING") - Number(a.status === "CLEANING") ||
          byPriority(a, b),
      );
  const unassigned = open.filter((t) => !t.assigneeCode).sort(byPriority);
  const load = Object.fromEntries(
    staff.map((h) => [h.code, mine(h.code).length]),
  );
  const lightest = [...staff].sort(
    (a, b) => (load[a.code] ?? 0) - (load[b.code] ?? 0),
  )[0]?.code;

  async function assign(t: Turnover, code: string) {
    setBusy(t.id);
    setError(null);
    try {
      await api.assign(t.id, code, "미배정 지정", t.version);
      refreshBoard();
    } catch (e) {
      setError(
        e instanceof ApiError && e.status === 409
          ? "변경 충돌, 최신 정보로 갱신"
          : (e as Error).message,
      );
      refreshBoard();
    } finally {
      setBusy(null);
    }
  }

  async function changed() {
    setVersion((v) => v + 1);
    refreshStaff();
  }

  return (
    <div className={styles.overview}>
      <dl className={styles.summary}>
        <div>
          <dt>하우스키퍼</dt>
          <dd>{staff.length}명</dd>
        </div>
        <div>
          <dt>남은 객실</dt>
          <dd>{open.length}실</dd>
        </div>
        <div>
          <dt>미배정</dt>
          <dd>{unassigned.length}실</dd>
        </div>
      </dl>

      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}

      {unassigned.length > 0 && (
        <section className={styles.section}>
          <h2 className={styles.label}>미배정 {unassigned.length}실</h2>

          <ol className={styles.queue}>
            {unassigned.map((t) => (
              <li key={t.id} className={styles.assignRow}>
                <button
                  className={styles.queueButton}
                  onClick={() => openTurnover(t.id)}
                >
                  <span className={styles.order}>{t.priority ?? "-"}</span>
                  <strong>{t.room.number}</strong>
                  <span className={styles.muted}>{t.statusLabel}</span>
                  <span className={styles.deadline}>
                    {t.risk.deadline ? `${hhmm(t.risk.deadline)}까지` : ""}
                  </span>
                  <Tag tone={RISK_TONE[t.risk.level]}>{t.risk.label}</Tag>
                </button>
                <Select
                  label={`${t.room.number} 담당`}
                  value={null}
                  placeholder={busy === t.id ? "배정 중" : "담당 지정"}
                  disabled={busy !== null}
                  options={staff.map((h) => ({
                    value: h.code,
                    label: h.name,
                    hint:
                      h.code === lightest
                        ? `${h.code}, 남은 ${load[h.code]}실, 추천`
                        : `${h.code}, 남은 ${load[h.code]}실`,
                  }))}
                  onChange={(code) => assign(t, code)}
                  align="right"
                />
              </li>
            ))}
          </ol>
        </section>
      )}

      <section className={styles.section}>
        <h2 className={styles.label}>하우스키퍼별 배정 목록</h2>
        <div className={styles.staffGrid} data-tour="tasks">
          {staff.map((h) => {
            const list = mine(h.code);
            const done = board.turnovers.filter(
              (t) => t.assigneeCode === h.code && t.status === "READY",
            );
            const cleaning = list.some((t) => t.status === "CLEANING");
            return (
              <article key={h.id} className={styles.staffCard}>
                <header>
                  <strong>
                    {h.name} <span className={styles.code}>{h.code}</span>
                  </strong>
                  <Tag tone={cleaning ? "info" : "gray"}>
                    {cleaning ? "청소 중" : list.length ? "대기" : "배정 없음"}
                  </Tag>
                </header>
                {list.length === 0 ? (
                  <p className={styles.idle}>남은 배정 없음</p>
                ) : (
                  <ol className={styles.staffList}>
                    {list.map((t, i) => (
                      <li key={t.id}>
                        <button
                          className={styles.staffRow}
                          onClick={() => openTurnover(t.id)}
                        >
                          <span className={styles.order}>{i + 1}</span>
                          <strong>{t.room.number}</strong>
                          <span className={styles.muted}>
                            {t.status === "CLEANING"
                              ? `예상 완료 ${hhmm(t.risk.projectedReadyAt)}`
                              : t.statusLabel}
                          </span>
                          <Tag tone={RISK_TONE[t.risk.level]}>
                            {t.risk.label}
                          </Tag>
                        </button>
                      </li>
                    ))}
                  </ol>
                )}
                <p className={styles.doneLine}>
                  완료 {done.length}실
                  {done.map((t) => (
                    <button
                      key={t.id}
                      className={styles.doneLink}
                      onClick={() => openTurnover(t.id)}
                    >
                      {t.room.number}
                    </button>
                  ))}
                </p>
              </article>
            );
          })}
        </div>
      </section>

      <StaffManager
        propertyId={propertyId}
        staff={staff}
        load={load}
        onChanged={changed}
      />
    </div>
  );
}

function StaffManager({
  propertyId,
  staff,
  load,
  onChanged,
}: {
  propertyId: number | null;
  staff: Housekeeper[];
  load: Record<string, number>;
  onChanged: () => void;
}) {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(job: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await job();
      onChanged();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!propertyId) return null;
  return (
    <section className={styles.section}>
      <h2 className={styles.label}>하우스키퍼 관리</h2>
      <div className={styles.manager}>
        <form
          className={styles.addForm}
          onSubmit={(e) => {
            e.preventDefault();
            const n = name.trim();
            if (n)
              run(() =>
                api.registerHousekeeper(propertyId, n, code.trim()).then(() => {
                  setName("");
                  setCode("");
                }),
              );
          }}
        >
          <input
            className={styles.input}
            value={name}
            maxLength={20}
            placeholder="이름"
            aria-label="새 하우스키퍼 이름"
            onChange={(e) => setName(e.target.value)}
          />
          <input
            className={styles.input}
            value={code}
            maxLength={20}
            placeholder="사번 (비우면 자동)"
            aria-label="새 하우스키퍼 사번"
            onChange={(e) => setCode(e.target.value.toUpperCase())}
          />
          <Button type="submit" busy={busy} disabled={!name.trim()}>
            등록
          </Button>
        </form>
        <ul className={styles.staffChips}>
          {staff.map((h) => (
            <li key={h.id}>
              <span>{h.name}</span>
              <span className={styles.code}>{h.code}</span>
              <button
                className={styles.remove}
                disabled={busy || (load[h.code] ?? 0) > 0}
                title={
                  (load[h.code] ?? 0) > 0
                    ? "배정이 남아 있어 제외할 수 없음"
                    : `${h.name} 제외`
                }
                onClick={() =>
                  run(() => api.removeHousekeeper(propertyId, h.id))
                }
              >
                제외
              </button>
            </li>
          ))}
        </ul>
        <p className={styles.managerNote}>
          사번이 사람을 구분하고 도어락 직원 코드가 됩니다. 같은 이름도 사번이
          다르면 등록됩니다. 배정이 남은 직원은 제외할 수 없습니다.
        </p>
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
      </div>
    </section>
  );
}
