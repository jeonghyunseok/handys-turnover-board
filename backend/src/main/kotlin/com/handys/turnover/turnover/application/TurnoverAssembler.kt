package com.handys.turnover.turnover.application

import com.handys.turnover.common.NotFound
import com.handys.turnover.property.domain.HousekeeperRepository
import com.handys.turnover.property.domain.Room
import com.handys.turnover.property.domain.RoomRepository
import com.handys.turnover.reservation.domain.Reservation
import com.handys.turnover.reservation.domain.ReservationRepository
import com.handys.turnover.turnover.domain.RiskAssessment
import com.handys.turnover.turnover.domain.RiskCalculator
import com.handys.turnover.turnover.domain.RiskInput
import com.handys.turnover.turnover.domain.Turnover
import com.handys.turnover.turnover.domain.TurnoverRepository
import org.springframework.stereotype.Component
import java.time.Duration
import java.time.Instant

data class PlanMeta(val priority: Int?, val queueDelay: Duration, val deferred: Boolean) {
    companion object {
        val NONE = PlanMeta(null, Duration.ZERO, false)
    }
}

data class TurnoverContext(
    val turnover: Turnover,
    val room: Room,
    val outbound: Reservation,
    val inbound: Reservation?,
    val riskInput: RiskInput,
    val risk: RiskAssessment,
    val plan: PlanMeta = PlanMeta.NONE,
    val assigneeName: String? = null,
    val reopenable: Boolean = false,
    val previousAssigneeCode: String? = null,
    val previousAssigneeName: String? = null,
) {
    fun toView() = TurnoverView.of(turnover, room, outbound, inbound, risk, plan, assigneeName, reopenable)
        .copy(previousAssigneeCode = previousAssigneeCode, previousAssignee = previousAssigneeName)
}

@Component
class TurnoverAssembler(
    private val roomRepository: RoomRepository,
    private val housekeeperRepository: HousekeeperRepository,
    private val reservationRepository: ReservationRepository,
    private val turnoverRepository: TurnoverRepository,
    private val riskCalculator: RiskCalculator,
) {
    fun assemble(
        propertyId: Long,
        turnovers: List<Turnover>,
        now: Instant,
    ): List<TurnoverContext> {
        if (turnovers.isEmpty()) return emptyList()

        val rooms = roomRepository.findByPropertyId(propertyId).associateBy { it.id }
        val names = housekeeperRepository.findByPropertyId(propertyId).associate { it.code to it.name }
        val previousDays = turnovers.map { it.businessDate.minusDays(1) }.toSet()
        val previous = turnoverRepository.findByPropertyIdAndBusinessDateIn(propertyId, previousDays)
            .filter { it.assigneeCode != null }
            .associateBy({ it.roomId to it.businessDate }, { it.assigneeCode!! })
        val outbounds = reservationRepository.findAllById(turnovers.map { it.outboundReservationId }).associateBy { it.id }

        val earliestCheckout = outbounds.values.minOf { it.checkOutAt }
        val latestCheckout = outbounds.values.maxOf { it.checkOutAt }
        val candidatesByRoom = reservationRepository
            .findActiveOverlapping(propertyId, earliestCheckout, latestCheckout.plus(INBOUND_LOOKAHEAD))
            .groupBy { it.roomId }

        return turnovers.map { t ->
            val room = rooms[t.roomId] ?: throw NotFound("객실 ${t.roomId} 없음")
            val outbound = outbounds[t.outboundReservationId] ?: throw NotFound("예약 ${t.outboundReservationId} 없음")
            val inbound = findInbound(outbound, candidatesByRoom[t.roomId].orEmpty())
            val input = t.toRiskInput(room.roomType, outbound.checkOutAt, inbound?.checkInAt)
            val before = previous[t.roomId to t.businessDate.minusDays(1)]
            TurnoverContext(
                t, room, outbound, inbound, input, riskCalculator.assess(input, now),
                assigneeName = t.assigneeCode?.let { names[it] ?: it },
                reopenable = t.canReopenAt(now),
                previousAssigneeCode = before,
                previousAssigneeName = before?.let { names[it] ?: it },
            )
        }
    }

    private fun findInbound(outbound: Reservation, candidates: List<Reservation>): Reservation? =
        candidates
            .filter { it.id != outbound.id && it.isActive && !it.checkInAt.isBefore(outbound.checkOutAt) }
            .minByOrNull { it.checkInAt }

    companion object {
        val INBOUND_LOOKAHEAD: Duration = Duration.ofDays(14)
    }
}
