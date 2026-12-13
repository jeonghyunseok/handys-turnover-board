"use client";

import { useMemo, useState } from "react";
import { useShell } from "@/components/shell/AppShell";
import { Select } from "@/components/ui/Select";
import { JudgeTag, STATUS_TONE, Tag } from "@/components/ui/Tag";
import { duration, hhmm, reason } from "@/lib/format";
import { useChanged, useFlip } from "@/lib/motion";
import type { Turnover, TurnoverStatus } from "@/lib/types";
import styles from "./RoomTable.module.css";

type Filter = "ALL" | "ACT" | "TIGHT" | "OK" | "DONE";
type SortKey = "risk" | "room" | "nextCheckIn" | "projected" | "slack" | "priority";

const FILTERS: { value: Filter; label: string; match: (t: Turnover) => boolean }[] = [
  { value: "ALL", label: "전체", match: () => true },
  { value: "ACT", label: "조치 필요", match: (t) => t.risk.level === "CRITICAL" || t.risk.level === "BREACHED" },
  { value: "TIGHT", label: "빠듯함", match: (t) => t.risk.level === "AT_RISK" },
  { value: "OK", label: "여유", match: (t) => t.risk.level === "ON_TRACK" || t.risk.level === "NO_DEADLINE" },
  { value: "DONE", label: "준비 완료", match: (t) => t.status === "READY" },
];

const STATUSES: { value: TurnoverStatus | "ALL"; label: string }[] = [
  { value: "ALL", label: "전체" },
  { value: "WAITING_CHECKOUT", label: "퇴실 대기" },
  { value: "DIRTY", label: "청소 대기" },
  { value: "CLEANING", label: "청소 중" },
  { value: "READY", label: "입실 가능" },
];

const time = (iso: string | null) => (iso ? new Date(iso).getTime() : Number.POSITIVE_INFINITY);

const SORTERS: Record<Exclude<SortKey, "risk">, (t: Turnover) => number | string> = {
  room: (t) => t.room.number.padStart(6, "0"),
  nextCheckIn: (t) => time(t.nextCheckInAt),
  projected: (t) => (t.status === "READY" ? time(t.readyAt) : time(t.risk.projectedReadyAt)),
  slack: (t) => t.risk.slackMinutes ?? Number.POSITIVE_INFINITY,
  priority: (t) => t.priority ?? Number.POSITIVE_INFINITY,
};

function matchOwner(t: Turnover, owner: string) {
  if (owner === "ALL") return true;
  if (owner === "NONE") return !t.assignee;
  return t.assignee === owner;
}

export function RoomTable({ turnovers, now }: { turnovers: Turnover[]; now: string }) {
  const [filter, setFilter] = useState<Filter>("ALL");
  const [status, setStatus] = useState<TurnoverStatus | "ALL">("ALL");
  const [query, setQuery] = useState("");
  const [owner, setOwner] = useState<string>("ALL");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "risk", dir: 1 });

  const rows = useMemo(() => {
    const f = FILTERS.find((x) => x.value === filter)!;
    const q = query.trim();
    const list = turnovers.filter((t) => f.match(t) && (status === "ALL" || t.status === status) && matchOwner(t, owner) && (!q || t.room.number.includes(q)));
    if (sort.key === "risk") return sort.dir === 1 ? list : [...list].reverse();
    const get = SORTERS[sort.key];
    return [...list].sort((a, b) => {
      const x = get(a);
      const y = get(b);
      return (x < y ? -1 : x > y ? 1 : 0) * sort.dir;
    });
  }, [turnovers, filter, status, owner, query, sort]);

  const judgeOptions = FILTERS.map((f) => ({ value: f.value, label: f.value === "ALL" ? "전체" : f.label, hint: `${turnovers.filter(f.match).length}` }));
  const owners = [...new Set(turnovers.map((t) => t.assignee).filter((a): a is string => !!a))].sort();
  const ownerOptions = [{ value: "ALL", label: "전체" }, { value: "NONE", label: "미배정" }, ...owners.map((o) => ({ value: o, label: o }))];
  const search = <input className={styles.input} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="객실 번호" aria-label="객실 번호 검색" inputMode="numeric" />;

  const ref = useFlip<HTMLTableElement>([rows.map((t) => t.id).join(",")]);
  const cardsRef = useFlip<HTMLUListElement>([rows.map((t) => t.id).join(",")]);
  const { openTurnover } = useShell();

  function toggle(key: SortKey) {
    setSort((s) => (s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: 1 }));
  }

  const Th = ({ k, children, num }: { k?: SortKey; children: string; num?: boolean }) => {
    const active = k && sort.key === k;
    return (
      <th className={num ? styles.num : undefined} aria-sort={active ? (sort.dir === 1 ? "ascending" : "descending") : undefined}>
        {k ? (
          <button className={`${styles.sort} ${active ? styles.sortActive : ""}`} onClick={() => toggle(k)}>
            {children}
            <svg width="8" height="12" viewBox="0 0 8 12" aria-hidden>
              <path d="M4 1 7 4.5H1z" className={active && sort.dir === 1 ? styles.on : undefined} />
              <path d="M4 11 1 7.5h6z" className={active && sort.dir === -1 ? styles.on : undefined} />
            </svg>
          </button>
        ) : (
          children
        )}
      </th>
    );
  };

  return (
    <section className={styles.card}>
      <div className={styles.mobileFilters}>
        {search}
        <Select label="판단" value={filter} options={judgeOptions} onChange={setFilter} />
        <Select label="현장 상태" value={status} options={STATUSES} onChange={setStatus} align="right" />
      </div>

      <div className={styles.scroll}>
        <table ref={ref} className={styles.table}>
          <colgroup>
            {[15, 12, 12, 10, 14, 10, 8, 19].map((w, i) => (
              <col key={i} style={{ width: `${w}%` }} />
            ))}
          </colgroup>
          <thead>
            <tr>
              <Th k="room">객실</Th>
              <Th k="risk">판단</Th>
              <th>현장 상태</th>
              <Th k="nextCheckIn" num>
                다음 입실
              </Th>
              <Th k="projected" num>
                입실 가능 (예상)
              </Th>
              <Th k="slack" num>
                여유
              </Th>
              <Th k="priority" num>
                순번
              </Th>
              <th>담당</th>
            </tr>
            <tr className={styles.filterRow}>
              <th>{search}</th>
              <th>
                <Select variant="cell" label="판단" value={filter} options={judgeOptions} onChange={setFilter} />
              </th>
              <th>
                <Select variant="cell" label="현장 상태" value={status} options={STATUSES} onChange={setStatus} />
              </th>
              <th colSpan={4} />
              <th>
                <Select variant="cell" label="담당" value={owner} options={ownerOptions} onChange={setOwner} align="right" />
              </th>
            </tr>
          </thead>
          {rows.map((t) => (
            <Row key={t.id} t={t} now={now} onOpen={() => openTurnover(t.id)} />
          ))}
        </table>
      </div>
      <ul ref={cardsRef} className={styles.cards}>
        {rows.map((t) => (
          <li key={t.id} data-flip-key={t.id}>
            <button className={styles.cardRow} onClick={() => openTurnover(t.id)}>
              <span className={styles.cardTop}>
                <span className={styles.room}>
                  <strong>{t.room.number}</strong>
                  <span>{t.room.typeLabel}</span>
                </span>
                <span className={styles.cardTags}>
                  <JudgeTag t={t} />
                  <Tag tone={STATUS_TONE[t.status]}>{t.statusLabel}</Tag>
                </span>
              </span>
              <span className={styles.cardFacts}>
                <span>입실 {hhmm(t.nextCheckInAt)}</span>
                <span>
                  예상 <b>{t.status === "READY" ? hhmm(t.readyAt) : hhmm(t.risk.projectedReadyAt)}</b>
                </span>
                <span>여유 {t.status === "READY" ? "-" : duration(t.risk.slackMinutes)}</span>
                <span>{t.assignee ?? (t.priority ? `순번 ${t.priority}` : "")}</span>
              </span>
              {reason(t, now) && <span className={styles.cardReason}>{reason(t, now)}</span>}
            </button>
          </li>
        ))}
      </ul>
      {rows.length === 0 && <p className={styles.empty}>검색 결과 없음</p>}
    </section>
  );
}

function Row({ t, now, onOpen }: { t: Turnover; now: string; onOpen: () => void }) {
  const changed = useChanged(`${t.status}|${t.risk.level}`);
  const why = reason(t, now);
  const ready = t.status === "READY";
  return (
    <tbody
      data-flip-key={t.id}
      className={`${styles.body} ${changed ? styles.changed : ""}`}
      onClick={onOpen}
      onKeyDown={(e) => e.key === "Enter" && onOpen()}
      tabIndex={0}
      aria-label={`${t.room.number}호 상세 보기`}
    >
      <tr>
        <td>
          <span className={styles.room}>
            <strong>{t.room.number}</strong>
            <span>{t.room.typeLabel}</span>
          </span>
        </td>
        <td>
          <JudgeTag t={t} />
        </td>
        <td>
          <Tag tone={STATUS_TONE[t.status]}>{t.statusLabel}</Tag>
        </td>
        <td className={styles.num}>{hhmm(t.nextCheckInAt)}</td>
        <td className={`${styles.num} ${styles.strong}`}>{ready ? hhmm(t.readyAt) : hhmm(t.risk.projectedReadyAt)}</td>
        <td className={styles.num}>{ready ? "-" : duration(t.risk.slackMinutes)}</td>
        <td className={styles.num}>{t.priority ?? "-"}</td>
        <td className={styles.muted}>{t.assignee ?? "-"}</td>
      </tr>
      {why && (
        <tr className={styles.reasonRow}>
          <td colSpan={8}>{why}</td>
        </tr>
      )}
    </tbody>
  );
}
