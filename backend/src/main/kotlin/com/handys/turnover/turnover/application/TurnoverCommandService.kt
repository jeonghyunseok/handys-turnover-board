package com.handys.turnover.turnover.application

import org.springframework.orm.ObjectOptimisticLockingFailureException
import com.handys.turnover.common.BadRequest
import com.handys.turnover.property.domain.HousekeeperRepository
import com.handys.turnover.common.NotFound
import com.handys.turnover.property.domain.PropertyRepository
import com.handys.turnover.reservation.domain.Reservation
import com.handys.turnover.reservation.domain.ReservationRepository
import com.handys.turnover.turnover.domain.Turnover
import com.handys.turnover.turnover.domain.TurnoverAction
import com.handys.turnover.turnover.domain.TurnoverEvent
import com.handys.turnover.turnover.domain.TurnoverEventRepository
import com.handys.turnover.turnover.domain.TurnoverEventType
import com.handys.turnover.turnover.domain.TurnoverRepository
import com.handys.turnover.turnover.domain.TurnoverStatus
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
    /**
     * 현장 상태 전이. [expectedVersion] 을 주면 낙관적 잠금으로 동시 변경(매니저·하우스키퍼 동시 조작)을 막는다.
     */
    @Transactional
    fun transition(turnoverId: Long, action: TurnoverAction, actor: String, note: String?, expectedVersion: Long?): TurnoverView {
        val turnover = load(turnoverId)
        if (expectedVersion != null && expectedVersion != turnover.version) {
            throw ObjectOptimisticLockingFailureException(Turnover::class.java, turnoverId)
        }
        val now = clock.instant()
        val deadline = if (action == TurnoverAction.PASS_INSPECTION) planning.planFor(turnover, now).risk.deadline else null

        val result = turnover.apply(action, now, note, deadline)
        eventRepository.save(
            TurnoverEvent(
                turnoverId = turnover.id,
                type = TurnoverEventType.TRANSITION,
                action = action,
                fromStatus = result.from,
                toStatus = result.to,
                actor = actor,
                message = listOfNotNull(action.label, note?.takeIf { it.isNotBlank() }).joinToString(" · "),
                occurredAt = now,
            ),
        )
        turnoverRepository.saveAndFlush(turnover)
        return planning.planFor(turnover, now).toView()
    }

    @Transactional
    fun assign(turnoverId: Long, assignee: String?, actor: String): TurnoverView {
        val turnover = load(turnoverId)
        val before = turnover.assignee
        val name = assignee?.takeIf { it.isNotBlank() }
        // 그 지점 소속 하우스키퍼만 배정할 수 있다 (임의 문자열이 담당자로 저장되지 않게)
        if (name != null && housekeeperRepository.findByPropertyIdOrderByName(turnover.propertyId).none { it.name == name }) {
            throw BadRequest("이 지점의 하우스키퍼가 아닙니다: $name")
        }
        turnover.assignee = name
        if (before != turnover.assignee) {
            note(turnover.id, actor, "담당자 ${before ?: "미배정"} → ${turnover.assignee ?: "미배정"}")
        }
        turnoverRepository.saveAndFlush(turnover)
        return planning.planFor(turnover, clock.instant()).toView()
    }

    /**
     * 예약 변화에 맞춰 outbound 턴오버를 맞춘다. 멱등.
     * - 확정 예약: 체크아웃일에 턴오버가 없으면 만들고, 아직 퇴실 전이면 영업일·객실을 따라 옮긴다.
     * - 취소: 아직 퇴실 전이면 턴오버를 지운다. 이미 현장 작업이 시작됐다면 기록 보존을 위해 남긴다.
     */
    @Transactional
    fun syncForOutbound(reservation: Reservation) {
        val existing = turnoverRepository.findByOutboundReservationId(reservation.id)
        val zone = propertyRepository.findById(reservation.propertyId).orElseThrow { NotFound("지점 ${reservation.propertyId} 없음") }.zoneId
        val businessDate = LocalDate.ofInstant(reservation.checkOutAt, zone)

        if (!reservation.isActive) {
            if (existing != null && existing.status == TurnoverStatus.WAITING_CHECKOUT) {
                eventRepository.deleteByTurnoverIdIn(listOf(existing.id))
                turnoverRepository.delete(existing)
            }
            return
        }
        if (existing == null) {
            turnoverRepository.save(
                Turnover(
                    propertyId = reservation.propertyId,
                    roomId = reservation.roomId,
                    outboundReservationId = reservation.id,
                    businessDate = businessDate,
                ),
            )
            return
        }
        if (existing.status == TurnoverStatus.WAITING_CHECKOUT) {
            existing.businessDate = businessDate
            existing.roomId = reservation.roomId
        }
    }

    /** 특정 영업일의 체크아웃 예약 전부에 대해 턴오버를 보장한다. */
    @Transactional
    fun generate(propertyId: Long, date: LocalDate): Int {
        val zone = propertyRepository.findById(propertyId).orElseThrow { NotFound("지점 $propertyId 없음") }.zoneId
        val from = date.atStartOfDay(zone).toInstant()
        val to = date.plusDays(1).atStartOfDay(zone).toInstant()
        val checkouts = reservationRepository.findActiveCheckingOutBetween(propertyId, from, to)
        checkouts.forEach { syncForOutbound(it) }
        return checkouts.size
    }

    @Transactional
    fun note(turnoverId: Long, actor: String, message: String) {
        eventRepository.save(
            TurnoverEvent(
                turnoverId = turnoverId,
                type = TurnoverEventType.NOTE,
                actor = actor,
                message = message,
                occurredAt = clock.instant(),
            ),
        )
    }

    private fun load(id: Long) = turnoverRepository.findById(id).orElseThrow { NotFound("턴오버 $id 없음") }
}
