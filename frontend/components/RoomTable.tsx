"use client";

import { useMemo, useState } from "react";
import { useShell } from "@/components/shell/AppShell";
import { InfoTip } from "@/components/ui/InfoTip";
import { Pagination, usePage } from "@/components/ui/Pagination";
import { Select } from "@/components/ui/Select";
import {
  JUDGE_ORDER,
  JudgeTag,
  STATUS_TONE,
  Tag,
  judge,
} from "@/components/ui/Tag";
import { duration, hhmm, reason } from "@/lib/format";
import { useChanged, useFlip } from "@/lib/motion";
import type { Turnover, TurnoverStatus } from "@/lib/types";
import { roomQuery } from "@/lib/inputRules";
import styles from "./RoomTable.module.css";

type SortKey = "risk" | "room" | "nextCheckIn" | "projected" | "priority";

const JUDGE_TIP = [
  "늦음: 예상 완료가 준비 마감보다 늦음 (여유 음수)",
  "마감 지남: 준비 마감이 지났는데 아직 입실 불가",
  "빠듯함: 여유 60분 이하",
  "여유: 여유 60분 초과",
  "다음 예약 없음: 오늘 들어올 예약이 없어 마감 없음",
  "정시 완료, 늦게 완료: 준비 끝난 객실이 마감 전후 중 언제 끝났는지",
];

const STATUS_ORDER: TurnoverStatus[] = [
  "WAITING_CHECKOUT",
  "DIRTY",
  "CLEANING",
  "READY",
];

const time = (iso: string | null) =>
  iso ? new Date(iso).getTime() : Number.POSITIVE_INFINITY;

const SORTERS: Record<
  Exclude<SortKey, "risk">,
  (t: Turnover) => number | string
> = {
  room: (t) => t.room.number.padStart(6, "0"),
  nextCheckIn: (t) => time(t.nextCheckInAt),
  projected: (t) =>
    t.status === "READY" ? time(t.readyAt) : time(t.risk.projectedReadyAt),
  priority: (t) => t.priority ?? Number.POSITIVE_INFINITY,
};

function matchOwner(t: Turnover, owner: string) {
  if (owner === "ALL") return true;
  if (owner === "NONE") return !t.assigneeCode;
  return t.assigneeCode === owner;
}

export function RoomTable({
  turnovers,
  now,
  only,
  onlyKey = "",
  selected,
  onSelect,
}: {
  turnovers: Turnover[];
  now: string;
  only?: (t: Turnover) => boolean;
  onlyKey?: string;
  selected?: Set<number>;
  onSelect?: (ids: number[], on: boolean) => void;
}) {
  const [filter, setFilter] = useState<string>("ALL");
  const [status, setStatus] = useState<TurnoverStatus | "ALL">("ALL");
  const [query, setQuery] = useState("");
  const [owner, setOwner] = useState<string>("ALL");
  const [early, setEarly] = useState<string>("ALL");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({
    key: "risk",
    dir: 1,
  });

  const rows = useMemo(() => {
    const q = query.trim();
    const list = turnovers.filter(
      (t) =>
        (!only || only(t)) &&
        (early === "ALL" || (early === "YES") === !!t.earlyRequest) &&
        (filter === "ALL" || judge(t).label === filter) &&
        (status === "ALL" || t.status === status) &&
        matchOwner(t, owner) &&
        (!q || t.room.number.includes(q)),
    );
    if (sort.key === "risk") return sort.dir === 1 ? list : [...list].reverse();
    const get = SORTERS[sort.key];
    return [...list].sort((a, b) => {
      const x = get(a);
      const y = get(b);
      return (x < y ? -1 : x > y ? 1 : 0) * sort.dir;
    });
  }, [turnovers, filter, status, owner, query, sort, only, early]);

  const judgeCounts = new Map<string, number>();
  turnovers.forEach((t) =>
    judgeCounts.set(judge(t).label, (judgeCounts.get(judge(t).label) ?? 0) + 1),
  );
  const judgeOptions = [
    { value: "ALL", label: "전체", hint: `${turnovers.length}` },
    ...[...judgeCounts.keys()]
      .sort((a, b) => JUDGE_ORDER.indexOf(a) - JUDGE_ORDER.indexOf(b))
      .map((l) => ({ value: l, label: l, hint: `${judgeCounts.get(l)}` })),
  ];
  const statusOptions: { value: TurnoverStatus | "ALL"; label: string }[] = [
    { value: "ALL", label: "전체" },
    ...STATUS_ORDER.filter((st) => turnovers.some((t) => t.status === st)).map(
      (st) => ({
        value: st,
        label: turnovers.find((t) => t.status === st)!.statusLabel,
      }),
    ),
  ];
  const owners = new Map<string, string>();
  for (const t of turnovers)
    if (t.assigneeCode)
      owners.set(t.assigneeCode, t.assignee ?? t.assigneeCode);
  const ownerOptions = [
    { value: "ALL", label: "전체" },
    { value: "NONE", label: "미배정" },
    ...[...owners]
      .sort((a, b) => a[1].localeCompare(b[1], "ko"))
      .map(([code, name]) => ({ value: code, label: name, hint: code })),
  ];
  const earlyCount = turnovers.filter((t) => t.earlyRequest).length;
  const earlyOptions = [
    { value: "ALL", label: "전체" },
    { value: "YES", label: "요청 있음", hint: String(earlyCount) },
    { value: "NO", label: "요청 없음" },
  ];
  const search = (
    <input
      className={styles.input}
      value={query}
      onChange={(e) => setQuery(roomQuery(e.target.value))}
      placeholder="객실 번호"
      aria-label="객실 번호 검색"
      inputMode="numeric"
      maxLength={4}
    />
  );

  const paged = usePage(
    rows,
    10,
    `${onlyKey}|${early}|${filter}|${status}|${owner}|${query}|${sort.key}|${sort.dir}`,
  );
  const ref = useFlip<HTMLTableElement>([
    paged.slice.map((t) => t.id).join(","),
  ]);
  const cardsRef = useFlip<HTMLUListElement>([
    paged.slice.map((t) => t.id).join(","),
  ]);
  const { openTurnover } = useShell();
  const pageIds = paged.slice.map((t) => t.id);
  const pageOn =
    !!selected && pageIds.length > 0 && pageIds.every((id) => selected.has(id));
  const pageSome = !!selected && pageIds.some((id) => selected.has(id));
  const pick = onSelect
    ? (t: Turnover) => (on: boolean) => onSelect([t.id], on)
    : undefined;

  function toggle(key: SortKey) {
    setSort((s) =>
      s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: 1 },
    );
  }

  const Th = ({
    k,
    children,
    num,
    tip,
  }: {
    k?: SortKey;
    children: string;
    num?: boolean;
    tip?: string[];
  }) => {
    const active = k && sort.key === k;
    return (
      <th
        className={num ? styles.num : undefined}
        aria-sort={
          active ? (sort.dir === 1 ? "ascending" : "descending") : undefined
        }
      >
        {k ? (
          <button
            className={`${styles.sort} ${active ? styles.sortActive : ""}`}
            onClick={() => toggle(k)}
          >
            {children}
            <svg width="8" height="12" viewBox="0 0 8 12" aria-hidden>
              <path
                d="M4 1 7 4.5H1z"
                className={active && sort.dir === 1 ? styles.on : undefined}
              />
              <path
                d="M4 11 1 7.5h6z"
                className={active && sort.dir === -1 ? styles.on : undefined}
              />
            </svg>
          </button>
        ) : (
          children
        )}
        {tip && <InfoTip label={`${children} 기준`} lines={tip} />}
      </th>
    );
  };

  return (
    <section className={styles.card}>
      <div className={styles.mobileFilters}>
        {search}
        <Select
          label="판단"
          value={filter}
          options={judgeOptions}
          onChange={setFilter}
        />
        <Select
          label="현장 상태"
          value={status}
          options={statusOptions}
          onChange={setStatus}
          align="right"
        />
      </div>

      <div className={styles.scroll}>
        <table ref={ref} className={styles.table}>
          <colgroup>
            {(onSelect
              ? [4, 11, 11, 11, 8, 14, 12, 8, 7, 14]
              : [13, 11, 11, 9, 14, 12, 8, 7, 15]
            ).map((w, i) => (
              <col key={i} style={{ width: `${w}%` }} />
            ))}
          </colgroup>
          <thead>
            <tr>
              {onSelect && (
                <th rowSpan={2} className={styles.checkCell}>
                  <input
                    type="checkbox"
                    className={styles.check}
                    aria-label="이 페이지 객실 모두 선택"
                    checked={pageOn}
                    ref={(el) => {
                      if (el) el.indeterminate = pageSome && !pageOn;
                    }}
                    onChange={(e) => onSelect(pageIds, e.target.checked)}
                  />
                </th>
              )}
              <Th k="room">객실</Th>
              <Th k="risk" tip={JUDGE_TIP}>
                판단
              </Th>
              <th>현장 상태</th>
              <Th k="nextCheckIn" num>
                다음 입실
              </Th>
              <th>이른 입실</th>
              <Th k="projected" num>
                입실 가능 (예상)
              </Th>
              <th className={styles.num}>여유</th>
              <Th k="priority" num>
                순번
              </Th>
              <th>담당</th>
            </tr>
            <tr className={styles.filterRow}>
              <th>{search}</th>
              <th>
                <Select
                  variant="cell"
                  label="판단"
                  value={filter}
                  options={judgeOptions}
                  onChange={setFilter}
                />
              </th>
              <th>
                <Select
                  variant="cell"
                  label="현장 상태"
                  value={status}
                  options={statusOptions}
                  onChange={setStatus}
                />
              </th>
              <th />
              <th>
                <Select
                  variant="cell"
                  label="이른 입실"
                  value={early}
                  options={earlyOptions}
                  onChange={setEarly}
                />
              </th>
              <th colSpan={3} />
              <th>
                <Select
                  variant="cell"
                  label="담당"
                  value={owner}
                  options={ownerOptions}
                  onChange={setOwner}
                  align="right"
                />
              </th>
            </tr>
          </thead>
          {paged.slice.map((t) => (
            <Row
              key={t.id}
              t={t}
              now={now}
              onOpen={() => openTurnover(t.id)}
              checked={selected?.has(t.id)}
              onCheck={pick?.(t)}
            />
          ))}
        </table>
      </div>
      <ul ref={cardsRef} className={styles.cards}>
        {paged.slice.map((t) => (
          <li
            key={t.id}
            data-flip-key={t.id}
            className={pick ? styles.cardPick : undefined}
          >
            {pick && (
              <input
                type="checkbox"
                className={styles.check}
                aria-label={`${t.room.number}호 선택`}
                checked={!!selected?.has(t.id)}
                onChange={(e) => pick(t)(e.target.checked)}
              />
            )}
            <button
              className={styles.cardRow}
              onClick={() => openTurnover(t.id)}
            >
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
                {t.earlyRequest && <EarlyNote r={t.earlyRequest} />}
                <span>
                  예상{" "}
                  <b>
                    {t.status === "READY"
                      ? hhmm(t.readyAt)
                      : hhmm(t.risk.projectedReadyAt)}
                  </b>
                </span>
                <span>
                  여유{" "}
                  {t.status === "READY" ? "-" : duration(t.risk.slackMinutes)}
                </span>
                <span>
                  {t.assignee ?? (t.priority ? `순번 ${t.priority}` : "")}
                </span>
              </span>
              {reason(t, now) && (
                <span className={styles.cardReason}>{reason(t, now)}</span>
              )}
            </button>
          </li>
        ))}
      </ul>
      {rows.length === 0 && <p className={styles.empty}>검색 결과 없음</p>}
      <Pagination
        page={paged.page}
        pages={paged.pages}
        total={paged.total}
        size={paged.size}
        onChange={paged.setPage}
      />
    </section>
  );
}

function Row({
  t,
  now,
  onOpen,
  checked,
  onCheck,
}: {
  t: Turnover;
  now: string;
  onOpen: () => void;
  checked?: boolean;
  onCheck?: (on: boolean) => void;
}) {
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
        {onCheck && (
          <td
            className={styles.checkCell}
            rowSpan={why ? 2 : 1}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
          >
            <input
              type="checkbox"
              className={styles.check}
              aria-label={`${t.room.number}호 선택`}
              checked={!!checked}
              onChange={(e) => onCheck(e.target.checked)}
            />
          </td>
        )}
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
        <td>
          {t.earlyRequest ? (
            <EarlyNote r={t.earlyRequest} />
          ) : (
            <span className={styles.muted}>-</span>
          )}
        </td>
        <td className={`${styles.num} ${styles.strong}`}>
          {ready ? hhmm(t.readyAt) : hhmm(t.risk.projectedReadyAt)}
        </td>
        <td className={styles.num}>
          {ready ? "-" : duration(t.risk.slackMinutes)}
        </td>
        <td className={styles.num}>{t.priority ?? "-"}</td>
        <td className={styles.muted}>{t.assignee ?? "-"}</td>
      </tr>
      {why && (
        <tr className={styles.reasonRow}>
          <td colSpan={9}>{why}</td>
        </tr>
      )}
    </tbody>
  );
}

function EarlyNote({ r }: { r: NonNullable<Turnover["earlyRequest"]> }) {
  const ok = r.answer === "AVAILABLE" || r.answer === "REGULAR";
  return (
    <span className={styles.early} title={r.answerLabel}>
      <Tag tone={ok ? "success" : "warn"}>
        {ok ? `${hhmm(r.requestedAt)} 가능` : `${hhmm(r.offeredAt)} 안내`}
      </Tag>
      {!ok && <small>요청 {hhmm(r.requestedAt)}</small>}
    </span>
  );
}
