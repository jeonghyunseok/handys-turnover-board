package com.handys.turnover.turnover.application

import com.handys.turnover.property.domain.Room
import com.handys.turnover.reservation.domain.Reservation
import com.handys.turnover.turnover.domain.RiskAssessment
import com.handys.turnover.turnover.domain.Turnover
import com.handys.turnover.turnover.domain.TurnoverAction
import java.time.Instant

data class RoomView(val id: Long, val number: String, val type: String, val typeLabel: String, val floor: Int, val cleanMinutes: Long) {
    companion object {
        fun of(room: Room) = RoomView(room.id, room.number, room.roomType.name, room.roomType.label, room.floor, room.roomType.defaultCleanMinutes)
    }
}

data class RiskView(
    val level: String,
    val label: String,

    val deadline: Instant?,

    val projectedReadyAt: Instant,

    val slackMinutes: Long?,
    val checkoutOverdue: Boolean,
) {
    companion object {
        fun of(a: RiskAssessment) = RiskView(
            level = a.level.name,
            label = a.level.label,
            deadline = a.deadline,
            projectedReadyAt = a.projectedReadyAt,
            slackMinutes = a.slack?.toMinutes(),
            checkoutOverdue = a.checkoutOverdue,
        )
    }
}

data class ActionView(val action: String, val label: String)

data class EarlyRequestView(
    val requestedAt: Instant,
    val answer: String,
    val answerLabel: String,
    val offeredAt: Instant?,
    val handledBy: String,
)

data class TurnoverView(
    val id: Long,
    val room: RoomView,
    val status: String,
    val statusLabel: String,
    val assignee: String?,
    val assigneeCode: String?,
    val checkOutAt: Instant,
    val nextCheckInAt: Instant?,
    val risk: RiskView,
    val readyAt: Instant?,
    val reopenUntil: Instant?,
    val reopenable: Boolean,
    val cleaningStartedAt: Instant?,
    val availableActions: List<ActionView>,

    val priority: Int?,

    val queueDelayMinutes: Long,

    val deferred: Boolean,
    val version: Long,
    val earlyRequest: EarlyRequestView? = null,
    val previousAssignee: String? = null,
    val previousAssigneeCode: String? = null,
    val businessDate: java.time.LocalDate? = null,
) {
    companion object {
        fun of(t: Turnover, room: Room, outbound: Reservation, inbound: Reservation?, risk: RiskAssessment, plan: PlanMeta, assigneeName: String?, reopenable: Boolean) = TurnoverView(
            id = t.id,
            room = RoomView.of(room),
            status = t.status.name,
            statusLabel = t.status.label,
            assignee = assigneeName,
            assigneeCode = t.assigneeCode,
            checkOutAt = t.checkedOutAt ?: outbound.checkOutAt,
            nextCheckInAt = inbound?.checkInAt,
            risk = RiskView.of(risk),
            readyAt = t.readyAt,
            reopenUntil = t.reopenUntil(),
            reopenable = reopenable,
            cleaningStartedAt = t.cleaningStartedAt,
            availableActions = TurnoverAction.availableFor(t.status).map { ActionView(it.name, it.label) },
            priority = plan.priority,
            queueDelayMinutes = plan.queueDelay.toMinutes(),
            deferred = plan.deferred,
            version = t.version,
            businessDate = t.businessDate,
        )
    }
}
