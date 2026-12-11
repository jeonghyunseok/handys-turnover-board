package com.handys.turnover.turnover.domain

import com.handys.turnover.property.domain.RoomType
import java.time.Duration
import java.time.Instant

/**
 * 위험도 등급. [rank] 가 낮을수록 보드 상단(먼저 봐야 하는 방).
 */
enum class RiskLevel(val rank: Int, val label: String) {
    BREACHED(0, "SLA 위반"),
    CRITICAL(1, "개입 필요"),
    AT_RISK(2, "주의"),
    ON_TRACK(3, "정상"),
    NO_DEADLINE(4, "후속 예약 없음"),
    READY(5, "입실 가능"),
    ;

    val needsAttention: Boolean get() = this == BREACHED || this == CRITICAL || this == AT_RISK
}

/** 위험도 계산에 필요한 최소 입력. 엔티티·DB와 분리해 순수 함수로 테스트한다. */
data class RiskInput(
    val status: TurnoverStatus,
    val roomType: RoomType,
    /** 나가는 예약의 예정 체크아웃 시각 */
    val scheduledCheckoutAt: Instant,
    /** 실제 퇴실 확인 시각 (없으면 아직 퇴실 전) */
    val checkedOutAt: Instant?,
    val cleaningStartedAt: Instant?,
    val readyAt: Instant?,
    /** 들어오는 예약의 체크인 시각. 후속 예약이 없으면 null */
    val inboundCheckInAt: Instant?,
)

data class RiskAssessment(
    val level: RiskLevel,
    /** READY 여야 하는 마감 시각 = inbound 체크인 − 안전 마진 */
    val deadline: Instant?,
    /** 남은 작업을 시작할 수 있는 가장 이른 시각 */
    val workableFrom: Instant,
    /** 남은 예상 작업 시간 */
    val remainingWork: Duration,
    /** 지금 페이스로 끝났을 때의 예상 READY 시각 */
    val projectedReadyAt: Instant,
    /** deadline − projectedReadyAt. 음수면 늦는다 */
    val slack: Duration?,
    /** 예정 체크아웃 시각이 지났는데 퇴실 확인이 안 됨 */
    val checkoutOverdue: Boolean,
    /** READY 상태지만 deadline 을 넘겨서 준비됨 */
    val readyLate: Boolean,
)

/**
 * 턴오버 위험도 계산기.
 *
 * ```
 * workableFrom      = max(now, 퇴실 가능 시각)
 * remainingWork     = 상태별 남은 청소 + 점검 시간
 * projectedReadyAt  = workableFrom + remainingWork
 * deadline          = inbound 체크인 − 안전 마진
 * slack             = deadline − projectedReadyAt
 * ```
 *
 * deadline 은 저장하지 않고 **현재 예약 데이터에서 매번 파생**한다.
 * 얼리 체크인·레이트 체크아웃·당일 예약이 생기면 별도 동기화 없이 다음 계산부터 반영된다.
 */
class RiskCalculator(private val policy: SlaPolicy) {

    fun assess(input: RiskInput, now: Instant): RiskAssessment {
        val deadline = input.inboundCheckInAt?.minus(policy.safetyMargin)

        if (input.status == TurnoverStatus.READY) {
            val readyAt = input.readyAt ?: now
            return RiskAssessment(
                level = RiskLevel.READY,
                deadline = deadline,
                workableFrom = readyAt,
                remainingWork = Duration.ZERO,
                projectedReadyAt = readyAt,
                slack = deadline?.let { Duration.between(readyAt, it) },
                checkoutOverdue = false,
                readyLate = deadline != null && readyAt.isAfter(deadline),
            )
        }

        val checkoutOverdue = input.status == TurnoverStatus.WAITING_CHECKOUT && now.isAfter(input.scheduledCheckoutAt)
        val availableFrom = input.checkedOutAt ?: input.scheduledCheckoutAt
        val workableFrom = maxOf(now, availableFrom)
        val remainingWork = remainingWork(input, now)
        val projectedReadyAt = workableFrom.plus(remainingWork)
        val slack = deadline?.let { Duration.between(projectedReadyAt, it) }

        val level = when {
            deadline == null -> RiskLevel.NO_DEADLINE
            !now.isBefore(deadline) -> RiskLevel.BREACHED
            input.status == TurnoverStatus.BLOCKED -> RiskLevel.CRITICAL
            slack!!.isNegative -> RiskLevel.CRITICAL
            slack <= policy.atRiskThreshold -> RiskLevel.AT_RISK
            else -> RiskLevel.ON_TRACK
        }

        return RiskAssessment(
            level = level,
            deadline = deadline,
            workableFrom = workableFrom,
            remainingWork = remainingWork,
            projectedReadyAt = projectedReadyAt,
            slack = slack,
            checkoutOverdue = checkoutOverdue,
            readyLate = false,
        )
    }

    /**
     * 상태별 남은 작업량. 보수적으로(= 늦게) 잡는다: 경보가 늦는 것보다 일찍 울리는 편이 운영상 싸다.
     * - 청소 전(퇴실 대기·청소 대기·이슈 해결 후 재청소·점검 반려): 청소 전체 + 점검
     * - 청소 중: max(표준 − 경과, 최소 잔여) + 점검
     * - 점검 중: 점검
     */
    private fun remainingWork(input: RiskInput, now: Instant): Duration {
        val clean = policy.cleanDuration(input.roomType)
        return when (input.status) {
            TurnoverStatus.WAITING_CHECKOUT,
            TurnoverStatus.DIRTY,
            TurnoverStatus.BLOCKED,
            -> clean + policy.inspection

            TurnoverStatus.CLEANING -> {
                val elapsed = input.cleaningStartedAt?.let { Duration.between(it, now) } ?: Duration.ZERO
                maxOf(clean - elapsed, policy.minRemainingClean) + policy.inspection
            }

            TurnoverStatus.INSPECTING -> policy.inspection
            TurnoverStatus.READY -> Duration.ZERO
        }
    }

    companion object {
        /** 보드 정렬: 위험 등급 → slack 오름차순 → deadline 오름차순 */
        val BOARD_ORDER: Comparator<RiskAssessment> = compareBy<RiskAssessment> { it.level.rank }
            .thenBy { it.slack ?: Duration.ofDays(365) }
            .thenBy { it.deadline ?: Instant.MAX }
    }
}
