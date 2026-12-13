"use client";

import { useMemo, useState } from "react";
import { useShell } from "@/components/shell/AppShell";
import { DateNav } from "@/components/ui/DateNav";
import { ListSkeleton, Spinner } from "@/components/ui/Loading";
import { Pagination, usePage } from "@/components/ui/Pagination";
import { Select } from "@/components/ui/Select";
import { Tag } from "@/components/ui/Tag";
import { api } from "@/lib/api";
import { hhmm } from "@/lib/format";
import { usePolling } from "@/lib/hooks";
import type { EventItem } from "@/lib/types";
import styles from "./history.module.css";

const ALL = "ALL";

function optionsOf(values: string[]) {
  return [
    { value: ALL, label: "전체" },
    ...[...new Set(values)].sort().map((v) => ({ value: v, label: v })),
  ];
}

export default function HistoryPage() {
  const { propertyId, openTurnover, date } = useShell();
  const [query, setQuery] = useState("");
  const [label, setLabel] = useState(ALL);
  const [actor, setActor] = useState(ALL);
  const [source, setSource] = useState(ALL);
  const events = usePolling(
    async () => (propertyId ? api.events(propertyId, date ?? undefined) : []),
    [propertyId, date],
    15_000,
  );
  const list = events.data ?? [];
  const manual = list.filter((e) => e.source === "MANUAL").length;

  const labels = useMemo(() => optionsOf(list.map((e) => e.label)), [list]);
  const actors = useMemo(() => optionsOf(list.map((e) => e.actor)), [list]);
  const sources = useMemo(
    () => optionsOf(list.map((e) => e.sourceLabel)),
    [list],
  );
  const q = query.trim();
  const rows = list.filter(
    (e) =>
      (!q || e.roomNumber.includes(q)) &&
      (label === ALL || e.label === label) &&
      (actor === ALL || e.actor === actor) &&
      (source === ALL || e.sourceLabel === source),
  );

  const paged = usePage(rows, 15, `${query}|${label}|${actor}|${source}`);

  const search = (
    <input
      className={styles.input}
      value={query}
      onChange={(e) => setQuery(e.target.value)}
      placeholder="객실 번호"
      aria-label="객실 번호 검색"
      inputMode="numeric"
    />
  );

  return (
    <div className={styles.page}>
      <div className={styles.head}>
        <DateNav />
        <p className={styles.lead}>
          기록 {list.length}건, 도어락 {list.length - manual}건, 수동 변경{" "}
          {manual}건{events.loading && events.data && <Spinner size={12} />}
        </p>
      </div>
      <section className={styles.card} data-tour="history">
        <div className={styles.mobileFilters}>
          {search}
          <Select
            label="변경"
            value={label}
            options={labels}
            onChange={setLabel}
          />
          <Select
            label="출처"
            value={source}
            options={sources}
            onChange={setSource}
            align="right"
          />
        </div>
        {!events.data ? (
          <div className={styles.pad}>
            <ListSkeleton rows={3} />
          </div>
        ) : (
          <table className={styles.table}>
            <colgroup>
              {[10, 14, 16, 18, 14, 28].map((w, i) => (
                <col key={i} style={{ width: `${w}%` }} />
              ))}
            </colgroup>
            <thead>
              <tr>
                <th>시각</th>
                <th>객실</th>
                <th>변경</th>
                <th>수정자</th>
                <th>출처</th>
                <th>비고</th>
              </tr>
              <tr className={styles.filterRow}>
                <th />
                <th>{search}</th>
                <th>
                  <Select
                    variant="cell"
                    label="변경"
                    value={label}
                    options={labels}
                    onChange={setLabel}
                  />
                </th>
                <th>
                  <Select
                    variant="cell"
                    label="수정자"
                    value={actor}
                    options={actors}
                    onChange={setActor}
                  />
                </th>
                <th>
                  <Select
                    variant="cell"
                    label="출처"
                    value={source}
                    options={sources}
                    onChange={setSource}
                  />
                </th>
                <th />
              </tr>
            </thead>
            <tbody>
              {paged.slice.map((e) => (
                <Row
                  key={e.id}
                  e={e}
                  onOpen={() => openTurnover(e.turnoverId)}
                />
              ))}
            </tbody>
          </table>
        )}
        {events.data && rows.length === 0 && (
          <p className={styles.empty}>검색 결과 없음</p>
        )}
        <Pagination
          page={paged.page}
          pages={paged.pages}
          total={paged.total}
          size={paged.size}
          onChange={paged.setPage}
        />
      </section>
    </div>
  );
}

function Row({ e, onOpen }: { e: EventItem; onOpen: () => void }) {
  return (
    <tr>
      <td className={styles.time}>{hhmm(e.at)}</td>
      <td>
        <button
          className={styles.room}
          onClick={onOpen}
          aria-label={`${e.roomNumber}호 상세 보기`}
        >
          {e.roomNumber}
        </button>
      </td>
      <td>{e.label}</td>
      <td>{e.actor}</td>
      <td>
        <Tag tone={e.source === "DOORLOCK" ? "gray" : "info"}>
          {e.sourceLabel}
        </Tag>
      </td>
      <td className={styles.note}>{e.note ?? ""}</td>
    </tr>
  );
}
