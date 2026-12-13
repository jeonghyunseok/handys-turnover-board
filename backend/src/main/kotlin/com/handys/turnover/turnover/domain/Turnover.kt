package com.handys.turnover.turnover.domain

import com.handys.turnover.common.DomainRuleViolation
import com.handys.turnover.property.domain.RoomType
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

@Entity
@Table(name = "turnover")
class Turnover(
    @Column(name = "property_id", nullable = false)
    val propertyId: Long,
    @Column(name = "room_id", nullable = false)
    var roomId: Long,
    @Column(name = "outbound_reservation_id", nullable = false, unique = true)
    val outboundReservationId: Long,

    @Column(name = "business_date", nullable = false)
    var businessDate: LocalDate,
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    val id: Long = 0,
) {
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    var status: TurnoverStatus = TurnoverStatus.WAITING_CHECKOUT
        protected set

    @Column(name = "assignee_code", length = 20)
    var assigneeCode: String? = null
        protected set

    @Column(name = "checked_out_at")
    var checkedOutAt: Instant? = null
        protected set

    @Column(name = "cleaning_started_at")
    var cleaningStartedAt: Instant? = null
        protected set

    @Column(name = "ready_at")
    var readyAt: Instant? = null
        protected set

    @Column(name = "deadline_at_ready")
    var deadlineAtReady: Instant? = null
        protected set

    @Column(name = "predicted_ready_at_checkout")
    var predictedReadyAtCheckout: Instant? = null

    @Version
    var version: Long = 0

    fun apply(action: TurnoverAction, at: Instant, staffCode: String?, deadline: Instant? = null): TransitionResult {
        if (!action.canApplyTo(status)) {
            throw DomainRuleViolation(
                "'${status.label}' 상태에서는 '${action.label}'을(를) 할 수 없습니다. 가능한 작업: " +
                    TurnoverAction.availableFor(status).joinToString { it.label }.ifEmpty { "없음" },
            )
        }
        val from = status
        when (action) {
            TurnoverAction.CHECK_OUT -> checkedOutAt = at
            TurnoverAction.START_CLEANING -> {
                cleaningStartedAt = at
                assigneeCode = staffCode ?: assigneeCode
            }
            TurnoverAction.FINISH_CLEANING -> {
                readyAt = at
                deadlineAtReady = deadline
            }
            TurnoverAction.REOPEN -> {
                readyAt = null
                deadlineAtReady = null
                assigneeCode = staffCode ?: assigneeCode
            }
        }
        status = action.to
        return TransitionResult(from = from, to = status, action = action, at = at)
    }

    fun overrideStatus(target: TurnoverStatus, at: Instant, staffCode: String?, deadline: Instant? = null): TransitionResult {
        if (target == status) throw DomainRuleViolation("이미 '${status.label}' 상태입니다")
        val code = staffCode ?: assigneeCode
        if (target == TurnoverStatus.CLEANING && code == null) {
            throw DomainRuleViolation("청소 중으로 바꾸려면 담당 하우스키퍼가 필요합니다")
        }
        val from = status
        when (target) {
            TurnoverStatus.WAITING_CHECKOUT -> {
                checkedOutAt = null
                predictedReadyAtCheckout = null
                cleaningStartedAt = null
                readyAt = null
                deadlineAtReady = null
            }
            TurnoverStatus.DIRTY -> {
                checkedOutAt = checkedOutAt ?: at
                cleaningStartedAt = null
                readyAt = null
                deadlineAtReady = null
            }
            TurnoverStatus.CLEANING -> {
                checkedOutAt = checkedOutAt ?: at
                cleaningStartedAt = if (from == TurnoverStatus.READY) cleaningStartedAt ?: at else at
                readyAt = null
                deadlineAtReady = null
            }
            TurnoverStatus.READY -> {
                checkedOutAt = checkedOutAt ?: at
                cleaningStartedAt = cleaningStartedAt ?: at
                readyAt = at
                deadlineAtReady = deadline
            }
        }
        if (staffCode != null || target == TurnoverStatus.CLEANING) assigneeCode = code
        status = target
        return TransitionResult(from = from, to = target, action = null, at = at)
    }

    fun assign(next: String?): String? {
        if (status == TurnoverStatus.READY) throw DomainRuleViolation("준비 완료 객실은 담당 변경 불가")
        if (status == TurnoverStatus.CLEANING && next == null) throw DomainRuleViolation("청소 중 객실은 담당 해제 불가")
        val prev = assigneeCode
        assigneeCode = next
        return prev
    }

    fun reopenUntil(): Instant? = readyAt?.takeIf { status == TurnoverStatus.READY }?.plus(REOPEN_WINDOW)

    fun canReopenAt(now: Instant): Boolean = reopenUntil()?.let { !now.isAfter(it) } ?: false

    companion object {
        val REOPEN_WINDOW: java.time.Duration = java.time.Duration.ofMinutes(20)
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

data class TransitionResult(val from: TurnoverStatus, val to: TurnoverStatus, val action: TurnoverAction?, val at: Instant)
