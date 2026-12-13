"use client";

import { useMemo, useState } from "react";
import { useShell } from "@/components/shell/AppShell";
import { ChipGroup } from "@/components/ui/Chip";
import { ListSkeleton, Spinner } from "@/components/ui/Loading";
import { Select } from "@/components/ui/Select";
import { Tag } from "@/components/ui/Tag";
import { api } from "@/lib/api";
import { hhmm } from "@/lib/format";
import { usePolling } from "@/lib/hooks";
import type { EventItem } from "@/lib/types";
import styles from "./history.module.css";

type Scope = "ALL" | "MANUAL" | "ASSIGN";

export default function HistoryPage() {
  const { propertyId, openTurnover } = useShell();
  const [scope, setScope] = useState<Scope>("ALL");
  const [room, setRoom] = useState<string>("ALL");
  const events = usePolling(async () => (propertyId ? api.events(propertyId) : []), [propertyId], 15_000);
  const list = events.data ?? [];

  const counts = {
    ALL: list.length,
    MANUAL: list.filter((e) => e.source === "MANUAL").length,
    ASSIGN: list.filter((e) => e.type === "ASSIGN").length,
  };
  const rooms = useMemo(() => [...new Set(list.map((e) => e.roomNumber))].sort(), [list]);
  const rows = list.filter(
    (e) =>
      (scope === "ALL" || (scope === "MANUAL" ? e.source === "MANUAL" : e.type === "ASSIGN")) &&
      (room === "ALL" || e.roomNumber === room),
  );

  return (
    <div className={styles.page}>
      <p className={styles.lead}>
        오늘 기록 {list.length}건, 도어락 {list.length - counts.MANUAL}건, 수동 변경 {counts.MANUAL}건
        {events.loading && events.data && <Spinner size={12} />}
      </p>
      <section className={styles.card}>
        <div className={styles.toolbar}>
          <ChipGroup<Scope>
            label="기록 종류"
            value={scope}
            onChange={setScope}
            options={[
              { value: "ALL", label: "전체", count: counts.ALL },
              { value: "MANUAL", label: "수동 변경", count: counts.MANUAL },
              { value: "ASSIGN", label: "담당 변경", count: counts.ASSIGN },
            ]}
          />
          <Select
            label="객실"
            value={room}
            options={[{ value: "ALL", label: "객실 전체" }, ...rooms.map((r) => ({ value: r, label: `${r}호` }))]}
            onChange={setRoom}
            align="right"
          />
        </div>
        {!events.data ? (
          <div className={styles.pad}>
            <ListSkeleton rows={3} />
          </div>
        ) : rows.length === 0 ? (
          <p className={styles.empty}>조건에 맞는 기록이 없습니다.</p>
        ) : (
          <table className={styles.table}>
            <thead>
              <tr>
                <th>시각</th>
                <th>객실</th>
                <th>변경</th>
                <th>수정자</th>
                <th>출처</th>
                <th>비고</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((e) => (
                <Row key={e.id} e={e} onOpen={() => openTurnover(e.turnoverId)} />
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}

function Row({ e, onOpen }: { e: EventItem; onOpen: () => void }) {
  return (
    <tr>
      <td className={styles.time}>{hhmm(e.at)}</td>
      <td>
        <button className={styles.room} onClick={onOpen} aria-label={`${e.roomNumber}호 상세 보기`}>
          {e.roomNumber}
        </button>
      </td>
      <td>{e.label}</td>
      <td>{e.actor}</td>
      <td>
        <Tag tone={e.source === "DOORLOCK" ? "gray" : "info"}>{e.sourceLabel}</Tag>
      </td>
      <td className={styles.note}>{e.note ?? ""}</td>
    </tr>
  );
}
