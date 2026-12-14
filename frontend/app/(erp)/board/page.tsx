"use client";

import { useState } from "react";
import { BulkStatusBar, failureText } from "@/components/BulkBar";
import { RoomTable } from "@/components/RoomTable";
import { useShell } from "@/components/shell/AppShell";
import { DateNav } from "@/components/ui/DateNav";
import { BoardSkeleton, Spinner } from "@/components/ui/Loading";
import { Stat } from "@/components/ui/Stat";
import { judge } from "@/components/ui/Tag";
import { track } from "@/lib/analytics";
import { api } from "@/lib/api";
import { hhmm } from "@/lib/format";
import type { Turnover } from "@/lib/types";
import styles from "./board.module.css";

type Focus = "decided" | "late" | "unassigned" | "early";

const ONLY: Record<Focus, (t: Turnover) => boolean> = {
  decided: (t) =>
    ["정시 완료", "늦게 완료", "마감 지남"].includes(judge(t).label),
  late: (t) => ["늦음", "마감 지남", "늦게 완료"].includes(judge(t).label),
  unassigned: (t) => t.status !== "READY" && !t.assigneeCode,
  early: (t) => !!t.earlyRequest,
};

export default function BoardPage() {
  const { board, boardError, boardLoading, date, today, staff, refreshBoard } =
    useShell();
  const [focus, setFocus] = useState<Focus | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [bulkNote, setBulkNote] = useState<string | null>(null);
  const select = (ids: number[], on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
      return next;
    });
  const visible = new Set(board?.turnovers.map((t) => t.id) ?? []);
  const picked = [...selected].filter((id) => visible.has(id));
  const past = !!date && !!today && date < today;
  const toggle = (k: Focus) => {
    if (focus !== k) track("board_focus", { focus: k, past_date: past });
    setFocus((f) => (f === k ? null : k));
  };
  const s = board?.summary;
  const unassigned = board?.turnovers.filter(ONLY.unassigned).length ?? 0;
  const tight =
    board?.turnovers.filter((t) => judge(t).label === "빠듯함").length ?? 0;
  const requests = board?.turnovers.filter((t) => t.earlyRequest) ?? [];
  const staffCheck = requests.filter(
    (t) => t.earlyRequest?.handledBy === "STAFF",
  ).length;

  const late = (t: Turnover) => ONLY.late(t);
  const cards: {
    key: Focus;
    count: number;
    stat: Parameters<typeof Stat>[0];
  }[] =
    !board || !s
      ? []
      : [
          {
            key: "decided",
            count: board.turnovers.filter(ONLY.decided).length,
            stat: {
              label: "정시 준비율",
              value: s.decided ? (s.onTime / s.decided) * 100 : null,
              unit: "%",
              digits: 1,
              tone: s.decided && s.onTime < s.decided ? "warn" : "success",
              note: s.decided
                ? `정시 ${s.onTime}실, 판정 ${s.decided}실`
                : "판정 대상 없음",
              info: [
                "준비 마감 전에 입실 가능이 된 객실 비율",
                "판정: 준비가 끝났거나 마감이 지난 객실",
              ],
            },
          },
          {
            key: "late",
            count: board.turnovers.filter(late).length,
            stat: {
              label: past ? "늦게 끝난 객실" : "지연 예상",
              value: board.turnovers.filter(late).length,
              unit: "실",
              tone: board.turnovers.some(late) ? "danger" : "success",
              note: past
                ? "마감 뒤 입실 가능"
                : board.turnovers.some(late)
                  ? "객실 변경, 게스트 안내 검토"
                  : "전 객실 마감 내 완료",
              info: [
                "예상 완료가 준비 마감보다 늦거나 이미 마감이 지난 객실",
                "지금 인원과 작업 순번으로 계산",
              ],
            },
          },
          {
            key: "unassigned",
            count: unassigned,
            stat: {
              label: "미배정",
              value: unassigned,
              unit: "실",
              tone: unassigned > 0 ? "warn" : "success",
              note: past
                ? "담당 없이 남은 객실"
                : unassigned > 0
                  ? `빠듯함 ${tight}실, 청소 배정에서 지정`
                  : `모두 배정, 빠듯함 ${tight}실`,
              info: [
                "아직 입실 가능이 아닌데 담당 하우스키퍼가 없는 객실",
                "배정이 늦으면 순번과 예상 완료가 뒤로 밀림",
              ],
            },
          },
          {
            key: "early",
            count: requests.length,
            stat: {
              label: "이른 입실 요청",
              value: requests.length,
              unit: "건",
              tone: staffCheck > 0 ? "warn" : "info",
              note:
                staffCheck > 0 ? `직원 확인 ${staffCheck}건` : "모두 자동 안내",
              info: [
                "게스트가 입실 시각보다 일찍 들어올 수 있는지 물은 객실",
                "같은 예측으로 가능한 시각을 자동 안내",
              ],
            },
          },
        ];

  return (
    <>
      <div className={styles.head}>
        <div data-tour="date">
          <DateNav />
        </div>
        <p>
          {board
            ? past
              ? `마감된 날, 하우스키퍼 ${s?.staff}명, 객실 ${s?.total}실`
              : `${hhmm(board.now)} 기준, 하우스키퍼 ${s?.staff}명, 객실 ${s?.total}실`
            : boardError
              ? "현황 조회 실패"
              : "불러오는 중"}
          {boardLoading && board && <Spinner size={12} />}
        </p>
      </div>

      {!board && !boardError && <BoardSkeleton />}
      {board && s && (
        <>
          <section className={styles.stats} aria-label="요약" data-tour="stats">
            {cards.map((c) => (
              <div
                key={c.key}
                role="button"
                tabIndex={0}
                className={`${styles.statButton} ${focus === c.key ? styles.statOn : ""}`}
                onClick={() => toggle(c.key)}
                onKeyDown={(e) =>
                  (e.key === "Enter" || e.key === " ") &&
                  (e.preventDefault(), toggle(c.key))
                }
                aria-pressed={focus === c.key}
              >
                <Stat
                  {...c.stat}
                  footer={
                    <>
                      {`${c.count}실 보기`}
                      <svg width="7" height="11" viewBox="0 0 8 12" aria-hidden>
                        <path
                          d="M2 1l4.5 5L2 11"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.6"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </>
                  }
                />
              </div>
            ))}
          </section>

          <div data-tour="table">
            <RoomTable
              turnovers={board.turnovers}
              now={board.now}
              only={focus ? ONLY[focus] : undefined}
              onlyKey={focus ?? ""}
              selected={past ? undefined : selected}
              onSelect={past ? undefined : select}
            />
          </div>

          {bulkNote && picked.length === 0 && (
            <p className={styles.bulkNote} role="status">
              {bulkNote}
            </p>
          )}
          {!past && picked.length > 0 && (
            <BulkStatusBar
              count={picked.length}
              staff={staff}
              onClear={() => setSelected(new Set())}
              onApply={async (status, reason, code) => {
                const result = await api.bulkStatus(picked, status, reason, code);
                track("bulk_status_change", {
                  status,
                  count: result.done.length,
                  failed: result.failed.length,
                });
                setSelected(new Set(result.failed.map((f) => f.id)));
                setBulkNote(failureText(result));
                refreshBoard();
                return result;
              }}
            />
          )}
        </>
      )}
    </>
  );
}
