"use client";

import { useEffect, useState } from "react";
import { useShell } from "@/components/shell/AppShell";
import { Button } from "@/components/ui/Button";
import { CallButton } from "@/components/ui/CallButton";
import { Modal } from "@/components/ui/Modal";
import { ListSkeleton, Spinner } from "@/components/ui/Loading";
import { Select } from "@/components/ui/Select";
import { RISK_TONE, STATUS_TONE, Tag } from "@/components/ui/Tag";
import { api, ApiError } from "@/lib/api";
import { hhmm, nextAction } from "@/lib/format";
import { usePolling } from "@/lib/hooks";
import { prefersReducedMotion, useFlip } from "@/lib/motion";
import { track } from "@/lib/analytics";
import { LANGS, WORDS, useLang, type Words } from "@/lib/i18n";
import { DateNav } from "@/components/ui/DateNav";
import {
  companyName,
  formatPhone,
  isCompanyName,
  isPersonName,
  isPhone,
  isStaffCode,
  personName,
  phoneDigits,
  staffCode,
} from "@/lib/inputRules";
import type { Housekeeper, HousekeeperContact, Turnover } from "@/lib/types";
import styles from "./housekeeper.module.css";

export default function HousekeeperPage() {
  const { role } = useShell();
  return role === "HOUSEKEEPER" ? <MyWork /> : <StaffOverview />;
}

const LEAVE_MS = 240;
function since(d: Date, w: Words) {
  const minutes = Math.floor((Date.now() - d.getTime()) / 60_000);
  return minutes < 1 ? w.updatedNow : w.updatedAgo(minutes);
}

function span(minutes: number | null, w: Words) {
  if (minutes === null) return "-";
  const sign = minutes < 0 ? "-" : "";
  return `${sign}${w.minutes(Math.abs(Math.round(minutes)))}`;
}

function MyWork() {
  const { propertyId, actor, actorName, openTurnover } = useShell();
  const [lang, setLang] = useLang();
  const w = WORDS[lang];
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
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
  const [first] = todo;
  const listRef = useFlip<HTMLOListElement>([todo.map((t) => t.id).join(",")]);
  const open = new Set(todo.map((t) => t.id));
  const chosen = [...picked].filter((id) => open.has(id));
  const allOn = todo.length > 0 && chosen.length === todo.length;
  const flip = (id: number, on: boolean) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  async function bulk(action: "START_CLEANING" | "FINISH_CLEANING") {
    setBulkBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await api.bulkTransition(chosen, action);
      track("bulk_cleaning_record", {
        action,
        lang,
        count: result.done.length,
        failed: result.failed.length,
      });
      setNotice(
        w.bulkDone(
          result.done.length,
          result.failed.map((f) => w.room(f.roomNumber ?? String(f.id))),
        ),
      );
      setPicked(new Set(result.failed.map((f) => f.id)));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      await tasks.refresh();
      setBulkBusy(false);
    }
  }

  async function reopen(t: Turnover) {
    setBusyId(t.id);
    setError(null);
    try {
      await api.transition(t.id, "REOPEN", t.version, "완료 오기록");
      track("reopen_cleaning", { lang });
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
      track("manual_record", { action: next.action, lang });
      if (next.action === "FINISH_CLEANING" && !prefersReducedMotion()) {
        setLeavingId(t.id);
        await new Promise((r) => setTimeout(r, LEAVE_MS));
      }
    } catch (e) {
      setError(
        e instanceof ApiError && e.status === 409
          ? w.conflict
          : String((e as Error).message ?? e),
      );
    } finally {
      await tasks.refresh();
      setLeavingId(null);
      setBusyId(null);
    }
  }

  return (
    <div className={styles.main} data-tour="tasks" lang={lang}>
      <div className={styles.langRow}>
        <Select
          label="Language"
          value={lang}
          options={LANGS}
          onChange={(l) => {
            track("language_change", { lang: l });
            setLang(l);
          }}
          align="right"
        />
      </div>
      <div className={styles.helloRow}>
        <p className={styles.hello}>
          <span>{w.hello(actorName, done.length)}</span>
          {tasks.loading && tasks.data && <Spinner size={12} />}
        </p>
        {tasks.updatedAt && (
          <span className={styles.synced}>
            {tasks.error ? w.offline : ""}
            {since(tasks.updatedAt, w)}
          </span>
        )}
      </div>

      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className={styles.notice} role="status">
          {notice}
        </p>
      )}

      <section aria-label={w.next} className={styles.section}>
        <h2 className={styles.label}>{w.next}</h2>
        {!tasks.data ? (
          <ListSkeleton rows={1} />
        ) : first ? (
          <NextCard
            key={first.id}
            t={first}
            w={w}
            busy={busyId === first.id}
            leaving={leavingId === first.id}
            onManual={() => manual(first)}
          />
        ) : (
          <p className={styles.empty}>{w.noWaiting}</p>
        )}
      </section>

      {todo.length > 0 && (
        <section
          aria-label={w.remaining(todo.length)}
          className={styles.section}
        >
          <div className={styles.pickHead}>
            <label className={styles.pickAll}>
              <input
                type="checkbox"
                className={styles.check}
                checked={allOn}
                aria-label={w.selectAll}
                onChange={(e) =>
                  setPicked(
                    e.target.checked
                      ? new Set(todo.map((t) => t.id))
                      : new Set(),
                  )
                }
              />
              <span className={styles.label}>{w.remaining(todo.length)}</span>
            </label>
            <span className={styles.muted}>{w.pickHint}</span>
          </div>
          <ol ref={listRef} className={styles.queue}>
            {todo.map((t) => (
              <li key={t.id} data-flip-key={t.id} className={styles.pickRow}>
                <input
                  type="checkbox"
                  className={styles.check}
                  aria-label={w.room(t.room.number)}
                  checked={picked.has(t.id)}
                  onChange={(e) => flip(t.id, e.target.checked)}
                />
                <button
                  className={styles.queueButton}
                  onClick={() => openTurnover(t.id)}
                >
                  <span className={styles.order}>{t.priority ?? "-"}</span>
                  <strong>{t.room.number}</strong>
                  <span className={styles.muted}>{w.status[t.status]}</span>
                  <span className={styles.deadline}>
                    {t.risk.deadline ? w.until(hhmm(t.risk.deadline)) : ""}
                  </span>
                  <Tag tone={RISK_TONE[t.risk.level]}>
                    {w.risk[t.risk.level]}
                  </Tag>
                </button>
              </li>
            ))}
          </ol>
          {chosen.length > 0 && (
            <div className={styles.pickBar}>
              <strong>{w.selected(chosen.length)}</strong>
              <Button busy={bulkBusy} onClick={() => bulk("START_CLEANING")}>
                {w.action.START_CLEANING}
              </Button>
              <Button
                variant="primary"
                busy={bulkBusy}
                onClick={() => bulk("FINISH_CLEANING")}
              >
                {w.action.FINISH_CLEANING}
              </Button>
            </div>
          )}
        </section>
      )}

      {done.length > 0 && (
        <section
          aria-label={w.doneRooms(done.length)}
          className={styles.section}
        >
          <h2 className={styles.label}>{w.doneRooms(done.length)}</h2>
          <p className={styles.doneNote}>{w.reopenNote}</p>
          <ol className={styles.queue}>
            {done.map((t) => (
              <li key={t.id} className={styles.assignRow}>
                <button
                  className={`${styles.queueButton} ${styles.doneButton}`}
                  onClick={() => openTurnover(t.id)}
                >
                  <strong>{t.room.number}</strong>
                  <span className={styles.muted}>
                    {w.roomType[t.room.type] ?? t.room.typeLabel}
                  </span>
                  <span className={styles.deadline}>
                    {w.doneAt(hhmm(t.readyAt))}
                    {t.reopenable && t.reopenUntil
                      ? `, ${w.until(hhmm(t.reopenUntil))}`
                      : ""}
                  </span>
                </button>
                <Button
                  size="sm"
                  disabled={!t.reopenable || busyId !== null}
                  busy={busyId === t.id}
                  title={t.reopenable ? undefined : w.reopenExpired}
                  onClick={() => reopen(t)}
                >
                  {w.reopen}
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
  w,
  busy,
  leaving,
  onManual,
}: {
  t: Turnover;
  w: Words;
  busy: boolean;
  leaving: boolean;
  onManual: () => void;
}) {
  const next = nextAction(t);
  return (
    <article className={`${styles.card} ${leaving ? styles.leaving : ""}`}>
      <div className={styles.cardTop}>
        <div>
          <div className={styles.room}>{t.room.number}</div>
          <div className={styles.muted}>
            {w.roomType[t.room.type] ?? t.room.typeLabel}
          </div>
        </div>
        <div className={styles.tags}>
          <Tag tone={STATUS_TONE[t.status]}>{w.status[t.status]}</Tag>
          <Tag tone={RISK_TONE[t.risk.level]}>{w.risk[t.risk.level]}</Tag>
        </div>
      </div>

      <dl className={styles.facts}>
        <div>
          <dt>{w.deadline}</dt>
          <dd>{hhmm(t.risk.deadline)}</dd>
        </div>
        <div>
          <dt>{w.projected}</dt>
          <dd>{hhmm(t.risk.projectedReadyAt)}</dd>
        </div>
        <div>
          <dt>{w.slack}</dt>
          <dd>{t.risk.deadline ? span(t.risk.slackMinutes, w) : "-"}</dd>
        </div>
      </dl>

      {t.status === "WAITING_CHECKOUT" && (
        <p className={styles.hint}>
          {w.checkoutAt(hhmm(t.checkOutAt))}
          {t.risk.checkoutOverdue ? w.checkoutOverdue : ""}
        </p>
      )}

      {t.earlyRequest && (
        <p className={styles.hint}>
          {w.early(
            hhmm(t.earlyRequest.requestedAt),
            hhmm(t.earlyRequest.offeredAt),
          )}
        </p>
      )}

      <p className={styles.door}>
        <span className={styles.doorDot} aria-hidden />
        {w.door[t.status]}
      </p>

      {next && (
        <Button block busy={busy} onClick={onManual} className={styles.manual}>
          {w.record(w.action[next.action])}
        </Button>
      )}
    </article>
  );
}

function StaffOverview() {
  const {
    board,
    propertyId,
    openTurnover,
    refreshBoard,
    refreshStaff,
    date,
    today,
  } = useShell();
  const past = !!date && !!today && date < today;
  const [repeating, setRepeating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [staff, setStaff] = useState<Housekeeper[] | null>(null);
  const [contacts, setContacts] = useState<HousekeeperContact[]>([]);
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
  useEffect(() => {
    if (propertyId)
      api
        .contacts(propertyId)
        .then(setContacts)
        .catch(() => setContacts([]));
  }, [propertyId, version]);
  const contactOf = new Map(contacts.map((c) => [c.id, c]));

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
  const active = new Set(staff.map((h) => h.code));
  const repeatable = unassigned.filter(
    (t) => t.previousAssigneeCode && active.has(t.previousAssigneeCode),
  ).length;

  async function repeat() {
    if (!propertyId || !board) return;
    setRepeating(true);
    setError(null);
    try {
      const r = await api.repeatAssignments(propertyId, board.date);
      track("repeat_assignment", { count: r.assigned, skipped: r.skipped });
      setNotice(
        `${r.assigned}실 전날 담당으로 배정${r.skipped ? `, ${r.skipped}실은 직접 지정` : ""}`,
      );
      refreshBoard();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRepeating(false);
    }
  }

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
      <div className={styles.dateRow}>
        <DateNav />
        {past && <Tag tone="gray">지난 날짜 기록</Tag>}
        {!past && propertyId && (
          <Button
            variant="primary"
            className={styles.addButton}
            onClick={() => setAdding(true)}
          >
            하우스키퍼 등록
          </Button>
        )}
      </div>
      {propertyId && (
        <RegisterDialog
          open={adding}
          propertyId={propertyId}
          onClose={() => setAdding(false)}
          onDone={(name) => {
            setAdding(false);
            setNotice(`${name} 등록`);
            changed();
          }}
        />
      )}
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
      {notice && (
        <p className={styles.notice} role="status">
          {notice}
        </p>
      )}

      {!past && unassigned.length > 0 && (
        <section className={styles.section}>
          <div className={styles.pickHead}>
            <h2 className={styles.label}>미배정 {unassigned.length}실</h2>
            {repeatable > 0 && (
              <Button size="sm" busy={repeating} onClick={repeat}>
                {`전날 담당으로 배정 ${repeatable}실`}
              </Button>
            )}
          </div>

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
                  placeholder={
                    busy === t.id
                      ? "배정 중"
                      : t.previousAssignee
                        ? `전날 ${t.previousAssignee}`
                        : "담당 지정"
                  }
                  disabled={busy !== null}
                  options={staff.map((h) => ({
                    value: h.code,
                    label: h.name,
                    hint: [
                      h.code,
                      `남은 ${load[h.code]}실`,
                      h.code === t.previousAssigneeCode && "전날 담당",
                      h.code === lightest && "추천",
                    ]
                      .filter(Boolean)
                      .join(", "),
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
                  <div className={styles.staffName}>
                    <strong>
                      {h.name} <span className={styles.code}>{h.code}</span>
                    </strong>
                    {contactOf.get(h.id)?.phone && (
                      <CallButton
                        name={h.name}
                        phone={contactOf.get(h.id)!.phone!}
                      />
                    )}
                  </div>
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

      {!past && (
        <StaffManager
          propertyId={propertyId}
          staff={staff}
          contactOf={contactOf}
          load={load}
          onChanged={changed}
        />
      )}
    </div>
  );
}

function StaffManager({
  propertyId,
  staff,
  contactOf,
  load,
  onChanged,
}: {
  propertyId: number | null;
  staff: Housekeeper[];
  contactOf: Map<number, HousekeeperContact>;
  load: Record<string, number>;
  onChanged: () => void;
}) {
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
        <ul className={styles.staffChips}>
          {staff.map((h) => (
            <li key={h.id}>
              <span>{h.name}</span>
              <span className={styles.code}>{h.code}</span>
              {contactOf.get(h.id)?.phone && (
                <a
                  className={styles.phoneLink}
                  href={`tel:${contactOf.get(h.id)!.phone}`}
                >
                  {formatPhone(contactOf.get(h.id)!.phone!)}
                </a>
              )}
              {contactOf.get(h.id)?.company && (
                <span className={styles.code}>
                  {contactOf.get(h.id)!.company}
                </span>
              )}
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
          사번이 사람을 구분하고 도어락 출입 코드가 됩니다. 같은 이름도 사번이
          다르면 등록되고, 같은 휴대폰 번호는 한 사람만 등록됩니다. 외주 인력은
          소속에 업체명을 적습니다. 배정이 남은 직원은 제외할 수 없습니다.
          전화번호는 매니저에게만 보입니다.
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

function RegisterDialog({
  open,
  propertyId,
  onClose,
  onDone,
}: {
  open: boolean;
  propertyId: number;
  onClose: () => void;
  onDone: (name: string) => void;
}) {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [phone, setPhone] = useState("");
  const [company, setCompany] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ready =
    isPersonName(name) &&
    isPhone(phone) &&
    isStaffCode(code) &&
    isCompanyName(company);

  function reset() {
    setName("");
    setCode("");
    setPhone("");
    setCompany("");
    setError(null);
  }

  async function save() {
    if (!ready) return;
    setBusy(true);
    setError(null);
    try {
      await api.registerHousekeeper(propertyId, {
        name: name.trim(),
        phone,
        code,
        company: company.trim(),
      });
      track("housekeeper_register", { has_company: !!company.trim() });
      const saved = name.trim();
      reset();
      onDone(saved);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      title="하우스키퍼 등록"
      onClose={() => {
        if (busy) return;
        reset();
        onClose();
      }}
      footer={
        <>
          <Button
            disabled={busy}
            onClick={() => {
              reset();
              onClose();
            }}
          >
            취소
          </Button>
          <Button
            variant="primary"
            busy={busy}
            disabled={!ready}
            onClick={save}
          >
            등록
          </Button>
        </>
      }
    >
      <form
        className={styles.registerForm}
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <label className={styles.field}>
          <span>이름</span>
          <input
            className={styles.input}
            value={name}
            maxLength={20}
            placeholder="한글, 영문"
            autoComplete="off"
            onChange={(e) => setName(personName(e.target.value))}
          />
        </label>
        <label className={styles.field}>
          <span>휴대폰 번호</span>
          <input
            className={styles.input}
            value={formatPhone(phone)}
            inputMode="numeric"
            placeholder="010-0000-0000"
            autoComplete="off"
            onChange={(e) => setPhone(phoneDigits(e.target.value))}
          />
        </label>
        <label className={styles.field}>
          <span>소속</span>
          <input
            className={styles.input}
            value={company}
            maxLength={40}
            placeholder="외주 업체명, 직고용이면 비움"
            autoComplete="off"
            onChange={(e) => setCompany(companyName(e.target.value))}
          />
        </label>
        <label className={styles.field}>
          <span>사번</span>
          <input
            className={styles.input}
            value={code}
            maxLength={20}
            placeholder="비우면 자동 (HK0009)"
            autoComplete="off"
            onChange={(e) => setCode(staffCode(e.target.value))}
          />
        </label>
        <button type="submit" hidden />
      </form>
      <p className={styles.managerNote}>
        사번은 도어락 출입 코드가 됩니다. 같은 휴대폰 번호는 한 사람만
        등록됩니다.
      </p>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
    </Modal>
  );
}
