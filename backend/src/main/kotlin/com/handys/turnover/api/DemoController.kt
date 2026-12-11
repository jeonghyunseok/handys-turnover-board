package com.handys.turnover.api

import com.handys.turnover.common.MutableClock
import com.handys.turnover.reservation.domain.ReservationRepository
import com.handys.turnover.turnover.application.RiskMonitor
import com.handys.turnover.turnover.domain.TurnoverEventRepository
import com.handys.turnover.turnover.domain.TurnoverRepository
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.transaction.annotation.Transactional
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.time.Instant

data class ClockRequest(val now: Instant)
data class ClockView(val now: Instant, val alertsRaised: Int = 0)

/**
 * 데모 전용(app.clock.mode=demo). 시뮬레이터가 하루를 빠르게 재생하도록 시계를 옮긴다.
 * 운영 프로필에서는 빈 자체가 생성되지 않는다.
 */
@RestController
@RequestMapping("/api/demo")
@ConditionalOnProperty(name = ["app.clock.mode"], havingValue = "demo")
class DemoController(
    private val clock: MutableClock,
    private val monitor: RiskMonitor,
    private val turnovers: TurnoverRepository,
    private val events: TurnoverEventRepository,
    private val reservations: ReservationRepository,
) {
    @GetMapping("/clock")
    fun now() = ClockView(clock.instant())

    /** 시계를 옮기고 위험 감시를 즉시 1회 돌린다 */
    @PutMapping("/clock")
    fun set(@RequestBody req: ClockRequest): ClockView {
        clock.set(req.now)
        return ClockView(clock.instant(), monitor.evaluate())
    }

    /** 지점의 예약·턴오버·이력 초기화 (객실·인력은 유지) */
    @PostMapping("/properties/{propertyId}/reset")
    @Transactional
    fun reset(@PathVariable propertyId: Long): Map<String, Any> {
        val ids = turnovers.findAll().filter { it.propertyId == propertyId }.map { it.id }
        events.deleteByTurnoverIdIn(ids)
        turnovers.deleteByPropertyId(propertyId)
        val reservationIds = reservations.findAll().filter { it.propertyId == propertyId }
        reservations.deleteAll(reservationIds)
        return mapOf("turnovers" to ids.size, "reservations" to reservationIds.size)
    }
}
