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
              info={["준비 마감 전에 입실 가능이 된 객실 비율", "판정: 준비가 끝났거나 마감이 지난 객실"]}
            />
            <Stat
              label="지연 예상"
              value={s.projectedLate}
              unit="실"
              tone={s.projectedLate > 0 ? "danger" : "success"}
              note={s.projectedLate > 0 ? "객실 변경, 게스트 안내 검토" : "전 객실 마감 내 완료"}
              info={["지금 인원과 작업 순번으로 계산한 예상 완료가 준비 마감보다 늦는 객실 수"]}
            />
            <Stat
              label="완료 시각 예측 오차"
              value={s.predictionErrorMinutes}
              prefix="±"
              unit="분"
              tone="info"
              note={s.predictionSamples ? `완료 ${s.predictionSamples}실 중앙값` : "측정 대기"}
              info={["퇴실 시점에 예측한 완료 시각과 실제 완료 시각의 차이", "작을수록 예측을 믿고 게스트에게 안내 가능", "완료된 객실의 중앙값"]}
            />
            <Stat
              label="이른 입실 자동 답변"
              value={s.inquiries ? (s.inquiriesByBot / s.inquiries) * 100 : null}
              unit="%"
              tone={s.inquiriesHandoff ? "warn" : "gray"}
              note={s.inquiries ? `문의 ${s.inquiries}건 중 ${s.inquiriesByBot}건 자동, 직원 ${s.inquiriesHandoff}건` : "문의 없음"}
              info={["게스트 이른 입실 문의 중 직원 없이 바로 답한 비율", "직원 건수는 알림으로 표시"]}
            />
          </section>

          <RoomTable turnovers={board.turnovers} now={board.now} />
        </>
      )}
    </>
  );
}
