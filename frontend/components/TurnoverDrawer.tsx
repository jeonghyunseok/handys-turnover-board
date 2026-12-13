"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Loading";
import { Select } from "@/components/ui/Select";
import { JudgeTag, STATUS_TONE, Tag } from "@/components/ui/Tag";
import { api, ApiError } from "@/lib/api";
import { duration, hhmm, reason } from "@/lib/format";
import type { EventItem, Housekeeper, TurnoverDetail, TurnoverStatus } from "@/lib/types";
import styles from "./TurnoverDrawer.module.css";

const NONE = "__none__";
const REASONS = ["타 객실 우선", "인력 교대", "대형 객실 지원", "직접 입력"];

interface Props {
  id: number | null;
  onClose: () => void;

  canAssign: boolean;
  staff: Housekeeper[];
  onChanged: () => void;
}

export function TurnoverDrawer({ id, onClose, canAssign, staff, onChanged }: Props) {
  const [detail, setDetail] = useState<TurnoverDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const open = id !== null;

  async function load(target: number) {
    try {
      setDetail(await api.detail(target));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  useEffect(() => {
    setDetail(null);
    if (id !== null) load(id);
  }, [id]);

  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [open, onClose]);

  async function changed() {
    if (id !== null) await load(id);
    onChanged();
  }

  const t = detail?.turnover;
  return (
    <div className={`${styles.layer} ${open ? styles.open : ""}`} aria-hidden={!open}>
      <button className={styles.scrim} onClick={onClose} aria-label="닫기" tabIndex={open ? 0 : -1} />
      <aside className={styles.drawer} role="dialog" aria-label="객실 상세">
        <header className={styles.head}>
          {t ? (
            <div>
              <h2>
                {t.room.number}
                <span>{t.room.typeLabel}</span>
              </h2>
              <div className={styles.tags}>
                <JudgeTag t={t} />
                <Tag tone={STATUS_TONE[t.status]}>{t.statusLabel}</Tag>
              </div>
            </div>
          ) : (
            <div className={styles.stack}>
              <Skeleton width={120} height={24} />
              <Skeleton width={110} height={22} />
            </div>
          )}
          <button className={styles.close} onClick={onClose} aria-label="닫기" tabIndex={open ? 0 : -1}>
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
              <path d="M4 4l10 10M14 4 4 14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </header>

        <div className={styles.body}>
          {error && <p className={styles.error}>{error}</p>}
          {!detail && !error && (
            <div className={styles.stack}>
              {[0, 1, 2, 3, 4].map((i) => (
                <Skeleton key={i} height={16} width={`${90 - i * 10}%`} />
              ))}
            </div>
          )}
          {detail && t && (
            <>
              {reason(t, detail.now) && <p className={styles.reason}>{reason(t, detail.now)}</p>}

              <Section title="시각">
                <dl className={styles.facts}>
                  <Fact label="퇴실" value={`${hhmm(t.checkOutAt)}${t.status === "WAITING_CHECKOUT" ? " (예정)" : ""}`} />
                  <Fact label="준비 마감" value={hhmm(t.risk.deadline)} />
                  <Fact label={t.status === "READY" ? "입실 가능" : "예상 완료"} value={hhmm(t.status === "READY" ? t.readyAt : t.risk.projectedReadyAt)} strong />
                  <Fact label="여유" value={t.status === "READY" ? "-" : duration(t.risk.slackMinutes)} />
                  <Fact label="퇴실 시점 예측" value={hhmm(detail.predictedReadyAtCheckout)} />
                  <Fact
                    label="예측 오차"
                    value={detail.predictedReadyAtCheckout && t.readyAt ? duration(Math.abs(new Date(t.readyAt).getTime() - new Date(detail.predictedReadyAtCheckout).getTime()) / 60000) : "-"}
                  />
                </dl>
              </Section>

              <Section title="예약">
                <dl className={styles.rows}>
                  <Row label="퇴실 예약" value={`${detail.outbound.guestName}, ${detail.outbound.channel}, ${hhmm(detail.outbound.checkOutAt)} 퇴실`} />
                  <Row
                    label="입실 예약"
                    value={detail.inbound ? `${detail.inbound.guestName}, ${detail.inbound.channel}, ${hhmm(detail.inbound.checkInAt)} 입실` : "당일 입실 예약 없음"}
                  />
                </dl>
              </Section>

              <Section title="담당">
                <p className={styles.assignee}>
                  <strong>{t.assignee ?? "미지정"}</strong>
                  {t.assigneeCode && <span>사번 {t.assigneeCode}</span>}
                  {t.priority ? <span>작업 순번 {t.priority}번</span> : null}
                </p>
                {canAssign && t.status !== "READY" && <AssignForm key={`${t.id}-${t.version}`} detail={detail} staff={staff} onDone={changed} />}
              </Section>

              {canAssign && <StatusChange key={`s-${t.id}-${t.version}`} detail={detail} staff={staff} onDone={changed} />}

              <Section title={`이력 ${detail.events.length}건`}>
                <Timeline events={detail.events} />
              </Section>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className={styles.section}>
      <h3>{title}</h3>
      {children}
    </section>
  );
}

function Fact({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd className={strong ? styles.strong : undefined}>{value}</dd>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function AssignForm({ detail, staff, onDone }: { detail: TurnoverDetail; staff: Housekeeper[]; onDone: () => Promise<void> }) {
  const t = detail.turnover;
  const [who, setWho] = useState<string>(t.assigneeCode ?? NONE);
  const [why, setWhy] = useState<string>("타 객실 우선");
  const [custom, setCustom] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const changedWho = who !== (t.assigneeCode ?? NONE);
  const options = [
    ...(t.status === "CLEANING" ? [] : [{ value: NONE, label: "미지정" }]),
    ...staff.map((h) => ({ value: h.code, label: h.name, hint: h.code })),
  ];

  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      await api.assign(t.id, who === NONE ? null : who, why === "직접 입력" ? custom : why, t.version);
      await onDone();
    } catch (e) {
      setMsg(e instanceof ApiError && e.status === 409 ? "변경 충돌, 최신 정보로 갱신" : (e as Error).message);
      await onDone();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.form}>
      <div className={styles.formRow}>
        <Select label="담당" value={who} options={options} onChange={setWho} variant="field" />
        <Select label="사유" value={why} options={REASONS.map((r) => ({ value: r, label: r }))} onChange={setWhy} variant="field" />
      </div>
      {why === "직접 입력" && <label className={styles.field}>
          <span>사유</span>
          <input className={styles.input} value={custom} onChange={(e) => setCustom(e.target.value)} maxLength={100} />
        </label>}
      {msg && <p className={styles.error}>{msg}</p>}
      <Button variant="primary" size="md" block disabled={!changedWho} busy={busy} onClick={save}>
        {t.assignee ? "담당 변경" : "담당 지정"}
      </Button>
    </div>
  );
}

const STATUSES: { value: TurnoverStatus; label: string }[] = [
  { value: "WAITING_CHECKOUT", label: "퇴실 대기" },
  { value: "DIRTY", label: "청소 대기" },
  { value: "CLEANING", label: "청소 중" },
  { value: "READY", label: "입실 가능" },
];

function withRo(word: string) {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  const final = code >= 0 && code < 11172 ? code % 28 : 0;
  return `${word}${final === 0 || final === 8 ? "로" : "으로"}`;
}

function StatusChange({ detail, staff, onDone }: { detail: TurnoverDetail; staff: Housekeeper[]; onDone: () => Promise<void> }) {
  const t = detail.turnover;
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState<TurnoverStatus>(t.status === "READY" ? "CLEANING" : "READY");
  const [who, setWho] = useState(t.assigneeCode ?? "");
  const [why, setWhy] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const needsOwner = target === "CLEANING" || target === "READY";
  const missingOwner = target === "CLEANING" && !who;

  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      await api.setStatus(t.id, target, why.trim(), t.version, needsOwner && who !== (t.assigneeCode ?? "") ? who : null);
      await onDone();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={styles.section}>
      <button className={styles.toggle} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        상태 변경
        <svg width="10" height="6" viewBox="0 0 10 6" aria-hidden>
          <path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </button>
      <div className={`${styles.collapse} ${open ? styles.collapseOpen : ""}`}>
        <div>
          <div className={styles.form}>
            <div className={styles.choices} role="radiogroup" aria-label="바꿀 상태">
              {STATUSES.map((s) => (
                <button
                  key={s.value}
                  role="radio"
                  aria-checked={target === s.value}
                  disabled={s.value === t.status}
                  className={styles.choice}
                  onClick={() => setTarget(s.value)}
                >
                  {s.label}
                </button>
              ))}
            </div>
            {needsOwner && (
              <Select
                label="담당"
                value={who}
                options={[{ value: "", label: "미지정" }, ...staff.map((h) => ({ value: h.code, label: h.name, hint: h.code }))]}
                onChange={setWho}
                variant="field"
              />
            )}
            <label className={styles.field}>
              <span>사유</span>
              <input className={styles.input} value={why} onChange={(e) => setWhy(e.target.value)} maxLength={100} placeholder="예: 도어락 기록 누락, 현장 확인" />
            </label>
            <p className={styles.note}>도어락 기록과 다를 때만 씁니다. 사유와 함께 변경 기록에 남습니다.</p>
            {msg && <p className={styles.error}>{msg}</p>}
            <Button size="md" block busy={busy} disabled={!why.trim() || missingOwner || target === t.status} onClick={save}>
              {withRo(STATUSES.find((s) => s.value === target)?.label ?? "")} 변경
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}

export function Timeline({ events }: { events: EventItem[] }) {
  if (events.length === 0) return <p className={styles.empty}>기록 없음</p>;
  return (
    <ol className={styles.timeline}>
      {events.map((e) => (
        <li key={e.id}>
          <time>{hhmm(e.at)}</time>
          <div>
            <p>
              <strong>{e.label}</strong>
              <Tag tone={e.source === "DOORLOCK" ? "gray" : "info"}>{e.sourceLabel}</Tag>
            </p>
            <p className={styles.meta}>
              {e.actor}
              {e.note ? `, ${e.note}` : ""}
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}
