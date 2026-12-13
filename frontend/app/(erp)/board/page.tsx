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
          {board ? `${longDate(board.date)} ${hhmm(board.now)} 기준, 하우스키퍼 ${s?.staff}명, 객실 ${s?.total}실` : boardError ? "현황 조회 실패" : "불러오는 중"}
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
              note={s.decided ? `정시 ${s.onTime}실, 판정 ${s.decided}실` : "판정 대상 없음"}
            />
            <Stat
              label="지연 예상"
              value={s.projectedLate}
              unit="실"
              tone={s.projectedLate > 0 ? "danger" : "success"}
              note={s.projectedLate > 0 ? "객실 변경, 게스트 안내 검토" : "전 객실 마감 내 완료"}
            />
            <Stat
              label="예측 오차 (중앙값)"
              value={s.predictionErrorMinutes}
              unit="분"
              tone="info"
              note={s.predictionSamples ? `완료 ${s.predictionSamples}실 기준` : "측정 대기"}
            />
            <Stat
              label="자동 응답률"
              value={s.inquiries}
              unit="건"
              tone={s.inquiriesHandoff ? "warn" : "gray"}
              note={s.inquiries ? `자동 ${s.inquiriesByBot}건, 직원 ${s.inquiriesHandoff}건` : "문의 없음"}
            />
          </section>

          <RoomTable turnovers={board.turnovers} now={board.now} />
        </>
      )}
    </>
  );
}
