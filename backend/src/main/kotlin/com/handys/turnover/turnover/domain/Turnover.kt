package com.handys.turnover.turnover.domain

import com.handys.turnover.property.domain.RoomType
import com.handys.turnover.common.DomainRuleViolation
import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.EnumType
import jakarta.persistence.Enumerated
import jakarta.persistence.GeneratedValue
import jakarta.persistence.GenerationType
import jakarta.persistence.Id
import jakarta.persistence.Table
import jakarta.persistence.Version
import java.time.Instant
import java.time.LocalDate

/**
 * 객실 턴오버: 한 객실에서 나가는 예약(outbound)의 퇴실부터 다음 입실 가능 상태까지의 준비 작업.
 *
 * 들어오는 예약(inbound)과 deadline 은 **저장하지 않는다**. 예약은 계속 바뀌므로(얼리 체크인, 당일 예약, 취소)
 * 조회 시점의 예약 데이터에서 파생한다. 대신 READY 순간의 deadline 은 지표 계산을 위해 스냅샷으로 남긴다.
 */
@Entity
@Table(name = "turnover")
class Turnover(
    @Column(name = "property_id", nullable = false)
    val propertyId: Long,
    @Column(name = "room_id", nullable = false)
    var roomId: Long,
    @Column(name = "outbound_reservation_id", nullable = false, unique = true)
    val outboundReservationId: Long,
    /** 영업일 = outbound 체크아웃 날짜(지점 로컬) */
    @Column(name = "business_date", nullable = false)
    var businessDate: LocalDate,
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    val id: Long = 0,
) {
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    var status: TurnoverStatus = TurnoverStatus.WAITING_CHECKOUT
        protected set

    @Column
    var assignee: String? = null

    @Column(name = "checked_out_at")
    var checkedOutAt: Instant? = null
        protected set

    @Column(name = "cleaning_started_at")
    var cleaningStartedAt: Instant? = null
        protected set

    @Column(name = "cleaning_finished_at")
    var cleaningFinishedAt: Instant? = null
        protected set

    @Column(name = "ready_at")
    var readyAt: Instant? = null
        protected set

    @Column(name = "blocked_reason")
    var blockedReason: String? = null
        protected set

    @Column(name = "inspection_reject_count", nullable = false)
    var inspectionRejectCount: Int = 0
        protected set

    /** 최초로 AT_RISK 이상이 된 시각 → 조기 경보 리드타임 지표 */
    @Column(name = "first_at_risk_at")
    var firstAtRiskAt: Instant? = null
        protected set

    @Column(name = "first_critical_at")
    var firstCriticalAt: Instant? = null
        protected set

    /** READY 순간의 deadline 스냅샷 → 정시 준비율 지표 */
    @Column(name = "deadline_at_ready")
    var deadlineAtReady: Instant? = null
        protected set

    @Version
    var version: Long = 0

    /**
     * 상태 전이. 허용되지 않은 전이는 [DomainRuleViolation] 으로 거부한다.
     * "청소 안 하고 READY" 같은 현장 데이터 오염을 시스템이 막는다.
     */
    fun apply(action: TurnoverAction, at: Instant, note: String? = null, deadline: Instant? = null): TransitionResult {
        if (!action.canApplyTo(status)) {
            throw DomainRuleViolation(
                "'${status.label}' 상태에서는 '${action.label}'을(를) 할 수 없습니다. 가능한 작업: " +
                    TurnoverAction.availableFor(status).joinToString { it.label }.ifEmpty { "없음" },
            )
        }
        if (action == TurnoverAction.REPORT_ISSUE && note.isNullOrBlank()) {
            throw DomainRuleViolation("이슈 보고에는 사유가 필요합니다.")
        }

        val from = status
        when (action) {
            TurnoverAction.CHECK_OUT -> checkedOutAt = at
            TurnoverAction.START_CLEANING -> cleaningStartedAt = at
            TurnoverAction.FINISH_CLEANING -> cleaningFinishedAt = at
            TurnoverAction.PASS_INSPECTION -> {
                readyAt = at
                deadlineAtReady = deadline
            }
            TurnoverAction.REJECT_INSPECTION -> {
                inspectionRejectCount += 1
                cleaningStartedAt = null
                cleaningFinishedAt = null
            }
            TurnoverAction.REPORT_ISSUE -> blockedReason = note
            TurnoverAction.RESOLVE_ISSUE -> {
                blockedReason = null
                cleaningStartedAt = null
                cleaningFinishedAt = null
            }
        }
        status = action.to
        return TransitionResult(from = from, to = status, action = action, at = at)
    }

    /** 위험 감시 결과를 기록한다. 최초 시각만 남긴다(멱등). 새로 기록됐으면 true. */
    fun recordRisk(level: RiskLevel, at: Instant): RiskTransition {
        var becameAtRisk = false
        var becameCritical = false
        if (level.needsAttention && firstAtRiskAt == null) {
            firstAtRiskAt = at
            becameAtRisk = true
        }
        if ((level == RiskLevel.CRITICAL || level == RiskLevel.BREACHED) && firstCriticalAt == null) {
            firstCriticalAt = at
            becameCritical = true
        }
        return RiskTransition(becameAtRisk, becameCritical)
    }

    fun toRiskInput(roomType: RoomType, scheduledCheckoutAt: Instant, inboundCheckInAt: Instant?) =
        RiskInput(
            status = status,
            roomType = roomType,
            scheduledCheckoutAt = scheduledCheckoutAt,
            checkedOutAt = checkedOutAt,
            cleaningStartedAt = cleaningStartedAt,
            readyAt = readyAt,
            inboundCheckInAt = inboundCheckInAt,
        )
}

data class TransitionResult(val from: TurnoverStatus, val to: TurnoverStatus, val action: TurnoverAction, val at: Instant)

data class RiskTransition(val becameAtRisk: Boolean, val becameCritical: Boolean)
