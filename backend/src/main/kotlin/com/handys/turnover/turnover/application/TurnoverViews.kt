package com.handys.turnover.turnover.application

import com.handys.turnover.property.domain.Room
import com.handys.turnover.reservation.domain.Reservation
import com.handys.turnover.turnover.domain.RiskAssessment
import com.handys.turnover.turnover.domain.Turnover
import com.handys.turnover.turnover.domain.TurnoverAction
import java.time.Instant
import java.time.LocalDate

data class RoomView(val id: Long, val number: String, val type: String, val typeLabel: String, val floor: Int) {
    companion object {
        fun of(room: Room) = RoomView(room.id, room.number, room.roomType.name, room.roomType.label, room.floor)
    }
}

data class StayView(
    val reservationId: Long,
    val externalId: String,
    val guest: String,
    val channel: String,
    val channelLabel: String,
    val checkInAt: Instant,
    val checkOutAt: Instant,
) {
    companion object {
        fun of(r: Reservation) = StayView(
            reservationId = r.id,
            externalId = r.externalId,
            guest = r.maskedGuestName,
            channel = r.channel.name,
            channelLabel = r.channel.label,
            checkInAt = r.checkInAt,
            checkOutAt = r.checkOutAt,
        )
    }
}

data class RiskView(
    val level: String,
    val label: String,
    val rank: Int,
    val deadline: Instant?,
    val projectedReadyAt: Instant,
    val slackMinutes: Long?,
    val remainingWorkMinutes: Long,
    val checkoutOverdue: Boolean,
    val readyLate: Boolean,
) {
    companion object {
        fun of(a: RiskAssessment) = RiskView(
            level = a.level.name,
            label = a.level.label,
            rank = a.level.rank,
            deadline = a.deadline,
            projectedReadyAt = a.projectedReadyAt,
            slackMinutes = a.slack?.toMinutes(),
            remainingWorkMinutes = a.remainingWork.toMinutes(),
            checkoutOverdue = a.checkoutOverdue,
            readyLate = a.readyLate,
        )
    }
}

data class ActionView(val action: String, val label: String)

data class TurnoverView(
    val id: Long,
    val businessDate: LocalDate,
    val room: RoomView,
    val status: String,
    val statusLabel: String,
    val assignee: String?,
    val outbound: StayView,
    val inbound: StayView?,
    val risk: RiskView,
    val checkedOutAt: Instant?,
    val cleaningStartedAt: Instant?,
    val cleaningFinishedAt: Instant?,
    val readyAt: Instant?,
    val blockedReason: String?,
    val inspectionRejectCount: Int,
    val availableActions: List<ActionView>,
    val version: Long,
) {
    companion object {
        fun of(t: Turnover, room: Room, outbound: Reservation, inbound: Reservation?, risk: RiskAssessment) = TurnoverView(
            id = t.id,
            businessDate = t.businessDate,
            room = RoomView.of(room),
            status = t.status.name,
            statusLabel = t.status.label,
            assignee = t.assignee,
            outbound = StayView.of(outbound),
            inbound = inbound?.let { StayView.of(it) },
            risk = RiskView.of(risk),
            checkedOutAt = t.checkedOutAt,
            cleaningStartedAt = t.cleaningStartedAt,
            cleaningFinishedAt = t.cleaningFinishedAt,
            readyAt = t.readyAt,
            blockedReason = t.blockedReason,
            inspectionRejectCount = t.inspectionRejectCount,
            availableActions = TurnoverAction.availableFor(t.status).map { ActionView(it.name, it.label) },
            version = t.version,
        )
    }
}
