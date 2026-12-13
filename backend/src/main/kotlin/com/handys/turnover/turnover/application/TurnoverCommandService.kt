package com.handys.turnover.turnover.application

import com.handys.turnover.common.BadRequest
import com.handys.turnover.common.NotFound
import com.handys.turnover.property.domain.HousekeeperRepository
import com.handys.turnover.property.domain.PropertyRepository
import com.handys.turnover.reservation.domain.Reservation
import com.handys.turnover.reservation.domain.ReservationRepository
import com.handys.turnover.turnover.domain.Turnover
import com.handys.turnover.turnover.domain.TurnoverAction
import com.handys.turnover.turnover.domain.TurnoverEvent
import com.handys.turnover.turnover.domain.TurnoverEventType
import com.handys.turnover.turnover.domain.EventSource
import com.handys.turnover.turnover.domain.TurnoverEventRepository
import com.handys.turnover.turnover.domain.TurnoverRepository
import com.handys.turnover.turnover.domain.TurnoverStatus
import org.springframework.orm.ObjectOptimisticLockingFailureException
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.time.LocalDate

@Service
class TurnoverCommandService(
    private val turnoverRepository: TurnoverRepository,
    private val eventRepository: TurnoverEventRepository,
    private val reservationRepository: ReservationRepository,
    private val propertyRepository: PropertyRepository,
    private val housekeeperRepository: HousekeeperRepository,
    private val planning: TurnoverPlanningService,
    private val clock: Clock,
) {
    @Transactional
    fun transition(
        turnoverId: Long,
        action: TurnoverAction,
        actor: String,
        expectedVersion: Long?,
        source: EventSource = EventSource.MANUAL,
        note: String? = null,
    ): TurnoverView {
        val turnover = turnoverRepository.findById(turnoverId).orElseThrow { NotFound("턴오버 $turnoverId 없음") }
        if (expectedVersion != null && expectedVersion != turnover.version) {
            throw ObjectOptimisticLockingFailureException(Turnover::class.java, turnoverId)
        }
        if (action == TurnoverAction.START_CLEANING &&
            housekeeperRepository.findByPropertyIdAndActiveTrueOrderByName(turnover.propertyId).none { it.name == actor }
        ) {
            throw BadRequest("이 지점의 하우스키퍼만 청소를 시작할 수 있습니다: $actor")
        }
        val now = clock.instant()
        val deadline = if (action == TurnoverAction.FINISH_CLEANING) planning.planFor(turnover, now).risk.deadline else null

        val result = turnover.apply(action, now, actor, deadline)
        eventRepository.save(TurnoverEvent(turnover.id, TurnoverEventType.of(action), result.from, result.to, actor, now, source, note))
        turnoverRepository.saveAndFlush(turnover)
        val planned = planning.planFor(turnover, now)
        if (action == TurnoverAction.CHECK_OUT) {
            turnover.predictedReadyAtCheckout = planned.risk.projectedReadyAt
            turnoverRepository.saveAndFlush(turnover)
        }
        return planned.toView()
    }

    @Transactional
    fun assign(turnoverId: Long, next: String?, reason: String?, actor: String, expectedVersion: Long?): TurnoverView {
        val turnover = turnoverRepository.findById(turnoverId).orElseThrow { NotFound("객실 준비 $turnoverId 없음") }
        if (expectedVersion != null && expectedVersion != turnover.version) {
            throw ObjectOptimisticLockingFailureException(Turnover::class.java, turnoverId)
        }
        if (next != null && housekeeperRepository.findByPropertyIdAndActiveTrueOrderByName(turnover.propertyId).none { it.name == next }) {
            throw BadRequest("이 지점 하우스키퍼가 아닙니다: $next")
        }
        val prev = turnover.assign(next)
        if (prev == next) return planning.planFor(turnover, clock.instant()).toView()
        val now = clock.instant()
        val change = "${prev ?: "미지정"} → ${next ?: "미지정"}" + (reason?.takeIf { it.isNotBlank() }?.let { " ($it)" } ?: "")
        eventRepository.save(
            TurnoverEvent(turnover.id, TurnoverEventType.ASSIGN, turnover.status, turnover.status, actor, now, EventSource.MANUAL, change.take(200)),
        )
        turnoverRepository.saveAndFlush(turnover)
        return planning.planFor(turnover, now).toView()
    }

    @Transactional
    fun syncForOutbound(reservation: Reservation) {
        val existing = turnoverRepository.findByOutboundReservationId(reservation.id)
        val zone = propertyRepository.findById(reservation.propertyId).orElseThrow { NotFound("지점 ${reservation.propertyId} 없음") }.zoneId
        val businessDate = LocalDate.ofInstant(reservation.checkOutAt, zone)

        if (!reservation.isActive) {
            if (existing != null && existing.status == TurnoverStatus.WAITING_CHECKOUT) {
                turnoverRepository.delete(existing)
            }
            return
        }
        if (existing == null) {
            turnoverRepository.save(Turnover(reservation.propertyId, reservation.roomId, reservation.id, businessDate))
            return
        }
        if (existing.status == TurnoverStatus.WAITING_CHECKOUT) {
            existing.businessDate = businessDate
            existing.roomId = reservation.roomId
        }
    }

    @Transactional
    fun generate(propertyId: Long, date: LocalDate): Int {
        val zone = propertyRepository.findById(propertyId).orElseThrow { NotFound("지점 $propertyId 없음") }.zoneId
        val from = date.atStartOfDay(zone).toInstant()
        val to = date.plusDays(1).atStartOfDay(zone).toInstant()
        val checkouts = reservationRepository.findActiveCheckingOutBetween(propertyId, from, to)
        checkouts.forEach { syncForOutbound(it) }
        return checkouts.size
    }
}
