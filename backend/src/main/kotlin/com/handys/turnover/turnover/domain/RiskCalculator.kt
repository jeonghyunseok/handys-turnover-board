package com.handys.turnover.turnover.domain

import com.handys.turnover.property.domain.RoomType
import java.time.Duration
import java.time.Instant

enum class RiskLevel(val rank: Int, val label: String) {
    BREACHED(0, "마감 지남"),
    CRITICAL(1, "늦음"),
    AT_RISK(2, "빠듯함"),
    ON_TRACK(3, "여유"),
    NO_DEADLINE(4, "다음 예약 없음"),
    READY(5, "입실 가능"),
    ;

    val needsAttention: Boolean get() = this == BREACHED || this == CRITICAL || this == AT_RISK
}

val RiskLevel.isProjectedLate: Boolean get() = this == RiskLevel.CRITICAL || this == RiskLevel.BREACHED

data class RiskInput(
    val status: TurnoverStatus,
    val roomType: RoomType,

    val scheduledCheckoutAt: Instant,

    val checkedOutAt: Instant?,
    val cleaningStartedAt: Instant?,
    val readyAt: Instant?,

    val inboundCheckInAt: Instant?,
)

data class RiskAssessment(
    val level: RiskLevel,

    val deadline: Instant?,

    val workableFrom: Instant,

    val remainingWork: Duration,

    val projectedReadyAt: Instant,

    val slack: Duration?,

    val checkoutOverdue: Boolean,
)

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
            )
        }

        val availableFrom = input.checkedOutAt ?: input.scheduledCheckoutAt
        val workableFrom = maxOf(now, availableFrom)
        val remainingWork = remainingWork(input, now)
        val projectedReadyAt = workableFrom.plus(remainingWork)
        val slack = deadline?.let { Duration.between(projectedReadyAt, it) }

        return RiskAssessment(
            level = levelOf(deadline, slack, now, policy),
            deadline = deadline,
            workableFrom = workableFrom,
            remainingWork = remainingWork,
            projectedReadyAt = projectedReadyAt,
            slack = slack,
            checkoutOverdue = input.status == TurnoverStatus.WAITING_CHECKOUT && now.isAfter(input.scheduledCheckoutAt),
        )
    }

    private fun remainingWork(input: RiskInput, now: Instant): Duration {
        val clean = policy.cleanDuration(input.roomType)
        return when (input.status) {
            TurnoverStatus.WAITING_CHECKOUT, TurnoverStatus.DIRTY -> clean
            TurnoverStatus.CLEANING -> {
                val elapsed = input.cleaningStartedAt?.let { Duration.between(it, now) } ?: Duration.ZERO
                maxOf(clean - elapsed, policy.minRemainingClean)
            }
            TurnoverStatus.READY -> Duration.ZERO
        }
    }

    companion object {
        fun levelOf(deadline: Instant?, slack: Duration?, now: Instant, policy: SlaPolicy): RiskLevel = when {
            deadline == null -> RiskLevel.NO_DEADLINE
            !now.isBefore(deadline) -> RiskLevel.BREACHED
            slack!!.isNegative -> RiskLevel.CRITICAL
            slack <= policy.atRiskThreshold -> RiskLevel.AT_RISK
            else -> RiskLevel.ON_TRACK
        }

        val BOARD_ORDER: Comparator<RiskAssessment> = compareBy<RiskAssessment> { it.level.rank }
            .thenBy { it.slack ?: Duration.ofDays(365) }
            .thenBy { it.deadline ?: Instant.MAX }
    }
}
