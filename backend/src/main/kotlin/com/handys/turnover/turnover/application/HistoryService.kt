package com.handys.turnover.turnover.application

import com.handys.turnover.common.NotFound
import com.handys.turnover.property.domain.PropertyRepository
import com.handys.turnover.property.domain.RoomRepository
import com.handys.turnover.turnover.domain.TurnoverEvent
import com.handys.turnover.turnover.domain.TurnoverEventRepository
import com.handys.turnover.turnover.domain.TurnoverEventType
import com.handys.turnover.turnover.domain.TurnoverRepository
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.time.Instant
import java.time.LocalDate

data class EventView(
    val id: Long,
    val turnoverId: Long,
    val roomNumber: String,
    val type: String,
    val label: String,
    val fromStatus: String,
    val toStatus: String,
    val actor: String,

    val source: String,
    val sourceLabel: String,
    val note: String?,
    val at: Instant,
) {
    companion object {
        private fun labelOf(e: TurnoverEvent) =
            if (e.action == TurnoverEventType.STATUS_CHANGE) e.toStatus.changedLabel else e.action.label

        fun of(e: TurnoverEvent, roomNumber: String) = EventView(
            e.id, e.turnoverId, roomNumber, e.action.name, labelOf(e), e.fromStatus.name, e.toStatus.name,
            e.actor, e.source.name, e.source.label, e.note, e.occurredAt,
        )
    }
}

data class ReservationBrief(val code: String, val channel: String, val guestName: String, val checkInAt: Instant, val checkOutAt: Instant)

data class TurnoverDetail(
    val turnover: TurnoverView,
    val outbound: ReservationBrief,
    val inbound: ReservationBrief?,
    val predictedReadyAtCheckout: Instant?,
    val events: List<EventView>,

    val now: Instant,
)

@Service
@Transactional(readOnly = true)
class HistoryService(
    private val turnovers: TurnoverRepository,
    private val events: TurnoverEventRepository,
    private val rooms: RoomRepository,
    private val properties: PropertyRepository,
    private val planning: TurnoverPlanningService,
    private val clock: Clock,
) {
    fun detail(turnoverId: Long): TurnoverDetail {
        val t = turnovers.findById(turnoverId).orElseThrow { NotFound("객실 준비 $turnoverId 없음") }
        val now = clock.instant()
        val ctx = planning.planFor(t, now)
        return TurnoverDetail(
            turnover = ctx.toView(),
            outbound = ctx.outbound.brief(),
            inbound = ctx.inbound?.brief(),
            predictedReadyAtCheckout = t.predictedReadyAtCheckout,
            events = events.findByTurnoverIdOrderByOccurredAtAscIdAsc(t.id).map { EventView.of(it, ctx.room.number) },
            now = now,
        )
    }

    fun daily(propertyId: Long, date: LocalDate?): List<EventView> {
        val property = properties.findById(propertyId).orElseThrow { NotFound("지점 $propertyId 없음") }
        val day = date ?: LocalDate.ofInstant(clock.instant(), property.zoneId)
        val list = turnovers.findByPropertyIdAndBusinessDate(propertyId, day)
        if (list.isEmpty()) return emptyList()
        val roomNumber = rooms.findAllById(list.map { it.roomId }.toSet()).associate { it.id to it.number }
        val roomOf = list.associate { it.id to (roomNumber[it.roomId] ?: "-") }
        return events.findByTurnoverIdInOrderByOccurredAtDescIdDesc(roomOf.keys).map { EventView.of(it, roomOf.getValue(it.turnoverId)) }
    }

    private fun com.handys.turnover.reservation.domain.Reservation.brief() =
        ReservationBrief(externalId, channel.label, maskName(guestName), checkInAt, checkOutAt)
}

fun maskName(name: String): String = when {
    name.length <= 1 -> name
    name.length == 2 -> name.first() + "*"
    else -> name.first() + "*".repeat(name.length - 2) + name.last()
}
