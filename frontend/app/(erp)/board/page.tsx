"use client";

import { RoomTable } from "@/components/RoomTable";
import { useShell } from "@/components/shell/AppShell";
import { BoardSkeleton, Spinner } from "@/components/ui/Loading";
import { Stat } from "@/components/ui/Stat";
import { hhmm, longDate } from "@/lib/format";
import styles from "./board.module.css";

export default function BoardPage() {
  const { board, boardError, boardLoading } = useShell();
  const s = board?.summary;

  return (
    <>
      <div className={styles.head}>
        <p>
          {board ? `${longDate(board.date)} ${hhmm(board.now)} 기준, 하우스키퍼 ${s?.staff}명, 객실 ${s?.total}실, 행을 누르면 상세와 이력` : boardError ? "현황을 불러오지 못했습니다." : "불러오는 중"}
          {boardLoading && board && <Spinner size={12} />}
        </p>
      </div>

      {!board && !boardError && <BoardSkeleton />}
      {board && s && (
        <>
          <section className={styles.stats} aria-label="요약">
            <Stat
              label="정시 준비율"
              value={s.decided ? (s.onTime / s.decided) * 100 : null}
              unit="%"
              digits={1}
              tone={s.decided && s.onTime < s.decided ? "warn" : "success"}
              note={s.decided ? `판정 끝난 ${s.decided}실 중 ${s.onTime}실 정시` : "판정 끝난 방이 아직 없습니다"}
            />
            <Stat
              label="지연 예상"
              value={s.projectedLate}
              unit="실"
              tone={s.projectedLate > 0 ? "danger" : "success"}
              note={s.projectedLate > 0 ? "객실 변경이나 게스트 안내를 먼저 검토" : "모두 마감 안에 끝납니다"}
            />
            <Stat
              label="예측 오차 (중앙값)"
              value={s.predictionErrorMinutes}
              unit="분"
              tone="info"
              note={s.predictionSamples ? `준비 끝난 ${s.predictionSamples}실 기준` : "준비 끝난 방이 생기면 잽니다"}
            />
            <Stat
              label="자동 응답률"
              value={s.inquiries}
              unit="건"
              tone={s.inquiriesHandoff ? "warn" : "gray"}
              note={s.inquiries ? `${s.inquiriesByBot}건 자동, 직원 응대 ${s.inquiriesHandoff}건` : "오늘 문의가 아직 없습니다"}
            />
          </section>

          <RoomTable turnovers={board.turnovers} now={board.now} />
        </>
      )}
    </>
  );
}
