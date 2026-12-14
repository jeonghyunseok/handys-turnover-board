package com.handys.turnover.turnover.application

import com.handys.turnover.common.BadRequest
import com.handys.turnover.common.DomainRuleViolation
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

data class RepeatResult(val assigned: Int, val skipped: Int)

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
        val turnover = editable(turnoverId)
        if (expectedVersion != null && expectedVersion != turnover.version) {
            throw ObjectOptimisticLockingFailureException(Turnover::class.java, turnoverId)
        }
        val staff = housekeeperRepository.findByPropertyIdAndCodeAndActiveTrue(turnover.propertyId, actor.uppercase())
        if (action == TurnoverAction.START_CLEANING && staff == null) {
            throw BadRequest("이 지점 하우스키퍼의 사번이 아닙니다: $actor")
        }
        val now = clock.instant()
        if (action == TurnoverAction.REOPEN && !turnover.canReopenAt(now)) {
            throw DomainRuleViolation("완료 후 ${Turnover.REOPEN_WINDOW.toMinutes()}분이 지나 되돌릴 수 없습니다. 매니저에게 요청하세요")
        }
        val deadline = if (action == TurnoverAction.FINISH_CLEANING) planning.planFor(turnover, now).risk.deadline else null

        val result = turnover.apply(action, now, staff?.code, deadline)
        val shownActor = staff?.name ?: actor
        eventRepository.save(TurnoverEvent(turnover.id, TurnoverEventType.of(action), result.from, result.to, shownActor, now, source, note))
        turnoverRepository.saveAndFlush(turnover)
        val planned = planning.planFor(turnover, now)
        if (action == TurnoverAction.CHECK_OUT) {
            turnover.predictedReadyAtCheckout = planned.risk.projectedReadyAt
            turnoverRepository.saveAndFlush(turnover)
        }
        return planned.toView()
    }

    @Transactional
    fun setStatus(
        turnoverId: Long,
        target: TurnoverStatus,
        staffCode: String?,
        reason: String,
        actor: String,
        expectedVersion: Long?,
    ): TurnoverView {
        val turnover = editable(turnoverId)
        if (expectedVersion != null && expectedVersion != turnover.version) {
            throw ObjectOptimisticLockingFailureException(Turnover::class.java, turnoverId)
        }
        val staff = staffCode?.let {
            housekeeperRepository.findByPropertyIdAndCodeAndActiveTrue(turnover.propertyId, it)
                ?: throw BadRequest("이 지점 하우스키퍼의 사번이 아닙니다: $it")
        }
        val now = clock.instant()
        val deadline = if (target == TurnoverStatus.READY) planning.planFor(turnover, now).risk.deadline else null
        val result = turnover.overrideStatus(target, now, staff?.code, deadline)
        val who = turnover.assigneeCode?.let { code -> housekeeperRepository.findByCode(code)?.name ?: code }
        val note = listOfNotNull(reason, who?.takeIf { target == TurnoverStatus.CLEANING }?.let { "담당 $it" }).joinToString(", ")
        eventRepository.save(
            TurnoverEvent(turnover.id, TurnoverEventType.STATUS_CHANGE, result.from, result.to, actor, now, EventSource.MANUAL, note.take(200)),
        )
        turnoverRepository.saveAndFlush(turnover)
        if (result.from == TurnoverStatus.WAITING_CHECKOUT && target != TurnoverStatus.WAITING_CHECKOUT) {
            turnover.predictedReadyAtCheckout = planning.planFor(turnover, now).risk.projectedReadyAt
            turnoverRepository.saveAndFlush(turnover)
        }
        return planning.planFor(turnover, now).toView()
    }

    @Transactional
    fun assign(turnoverId: Long, next: String?, reason: String?, actor: String, expectedVersion: Long?): TurnoverView {
        val turnover = editable(turnoverId)
        if (expectedVersion != null && expectedVersion != turnover.version) {
            throw ObjectOptimisticLockingFailureException(Turnover::class.java, turnoverId)
        }
        val nextStaff = next?.let {
            housekeeperRepository.findByPropertyIdAndCodeAndActiveTrue(turnover.propertyId, it)
                ?: throw BadRequest("이 지점 하우스키퍼의 사번이 아닙니다: $it")
        }
        val prev = turnover.assign(next)
        if (prev == next) return planning.planFor(turnover, clock.instant()).toView()
        val now = clock.instant()
        val prevName = prev?.let { code -> housekeeperRepository.findByCode(code)?.name ?: code }
        val change = "${prevName ?: "미지정"} → ${nextStaff?.name ?: "미지정"}" + (reason?.takeIf { it.isNotBlank() }?.let { " ($it)" } ?: "")
        eventRepository.save(
            TurnoverEvent(turnover.id, TurnoverEventType.ASSIGN, turnover.status, turnover.status, actor, now, EventSource.MANUAL, change.take(200)),
        )
        turnoverRepository.saveAndFlush(turnover)
        return planning.planFor(turnover, now).toView()
    }

    @Transactional
    fun repeatPreviousAssignments(propertyId: Long, date: LocalDate, actor: String): RepeatResult {
        val contexts = planning.planDay(propertyId, date, clock.instant()).contexts
        val active = housekeeperRepository.findByPropertyIdAndActiveTrueOrderByName(propertyId).map { it.code }.toSet()
        val targets = contexts.filter { it.turnover.assigneeCode == null && it.turnover.status != TurnoverStatus.READY }
        var assigned = 0
        targets.forEach { ctx ->
            val code = ctx.previousAssigneeCode?.takeIf { it in active } ?: return@forEach
            assign(ctx.turnover.id, code, "전날 담당", actor, null)
            assigned++
        }
        return RepeatResult(assigned = assigned, skipped = targets.size - assigned)
    }

    private fun editable(turnoverId: Long): Turnover {
        val turnover = turnoverRepository.findById(turnoverId).orElseThrow { NotFound("객실 준비 $turnoverId 없음") }
        val today = planning.today(turnover.propertyId, clock.instant())
        if (turnover.status == TurnoverStatus.READY && turnover.businessDate.isBefore(today)) {
            throw DomainRuleViolation("지난 날짜 기록은 바꿀 수 없습니다")
        }
        return turnover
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
