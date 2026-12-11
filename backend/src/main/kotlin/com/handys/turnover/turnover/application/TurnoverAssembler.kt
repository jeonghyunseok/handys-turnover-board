package com.handys.turnover.turnover.application

import com.handys.turnover.common.NotFound
import com.handys.turnover.property.domain.Room
import com.handys.turnover.property.domain.RoomRepository
import com.handys.turnover.reservation.domain.Reservation
import com.handys.turnover.reservation.domain.ReservationRepository
import com.handys.turnover.turnover.domain.RiskAssessment
import com.handys.turnover.turnover.domain.RiskCalculator
import com.handys.turnover.turnover.domain.RiskInput
import com.handys.turnover.turnover.domain.Turnover
import org.springframework.stereotype.Component
import java.time.Duration
import java.time.Instant

/** 계획 메타: 인력 경합 반영 결과 */
data class PlanMeta(val priority: Int?, val queueDelay: Duration, val deferred: Boolean, val unsalvageable: Boolean = false) {
    companion object {
        val NONE = PlanMeta(null, Duration.ZERO, false)
    }
}

/**
 * 턴오버 + 객실 + outbound/inbound 예약 + 위험도를 묶은 계산 단위.
 * [riskInput] 은 위험도 계산에 실제 쓰인 입력(미리보기 override 반영)이다.
 */
data class TurnoverContext(
    val turnover: Turnover,
    val room: Room,
    val outbound: Reservation,
    val inbound: Reservation?,
    val riskInput: RiskInput,
    val risk: RiskAssessment,
    val plan: PlanMeta = PlanMeta.NONE,
) {
    fun toView() = TurnoverView.of(turnover, room, outbound, inbound, risk, plan)
}

/** 미리보기용 가정: 특정 턴오버의 inbound 체크인 / outbound 체크아웃 시각을 바꿔서 계산 */
data class ScheduleOverride(val inboundCheckInAt: Instant? = null, val outboundCheckOutAt: Instant? = null)

/**
 * 턴오버 목록을 한 번에 조립한다. 객실·예약을 묶음 조회해 N+1 을 피한다.
 *
 * inbound(다음 게스트)는 저장된 연결이 아니라 "같은 객실에서 outbound 체크아웃 이후 가장 먼저 들어오는 확정 예약"으로
 * 매번 찾는다. 당일 예약이 새로 잡히거나 다음 예약이 취소되면 다음 조회부터 자동 반영된다.
 */
@Component
class TurnoverAssembler(
    private val roomRepository: RoomRepository,
    private val reservationRepository: ReservationRepository,
    private val riskCalculator: RiskCalculator,
) {
    fun assemble(
        propertyId: Long,
        turnovers: List<Turnover>,
        now: Instant,
        overrides: Map<Long, ScheduleOverride> = emptyMap(),
    ): List<TurnoverContext> {
        if (turnovers.isEmpty()) return emptyList()

        val rooms = roomRepository.findByPropertyId(propertyId).associateBy { it.id }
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
            val o = overrides[t.id]
            val input = t.toRiskInput(
                room.roomType,
                o?.outboundCheckOutAt ?: outbound.checkOutAt,
                o?.inboundCheckInAt ?: inbound?.checkInAt,
            )
            TurnoverContext(t, room, outbound, inbound, input, riskCalculator.assess(input, now))
        }
    }

    fun findInboundFor(outbound: Reservation): Reservation? =
        findInbound(
            outbound,
            reservationRepository.findActiveInRoomOverlapping(outbound.roomId, outbound.checkOutAt, outbound.checkOutAt.plus(INBOUND_LOOKAHEAD)),
        )

    private fun findInbound(outbound: Reservation, candidates: List<Reservation>): Reservation? =
        candidates
            .filter { it.id != outbound.id && it.isActive && !it.checkInAt.isBefore(outbound.checkOutAt) }
            .minByOrNull { it.checkInAt }

    companion object {
        /** 이 기간 안에 다음 예약이 없으면 "후속 예약 없음"으로 본다 */
        val INBOUND_LOOKAHEAD: Duration = Duration.ofDays(14)
    }
}
