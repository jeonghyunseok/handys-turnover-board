package com.handys.turnover.api

import com.handys.turnover.checkin.domain.EarlyCheckInInquiryRepository
import com.handys.turnover.common.MutableClock
import com.handys.turnover.reservation.domain.ReservationRepository
import com.handys.turnover.turnover.application.TurnoverPlanningService
import com.handys.turnover.turnover.domain.TurnoverEventRepository
import com.handys.turnover.turnover.domain.TurnoverRepository
import com.handys.turnover.access.Allow
import com.handys.turnover.access.Role
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.transaction.annotation.Transactional
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.time.Instant
import java.time.LocalDate

data class ClockRequest(val now: Instant)
data class ClockView(val now: Instant)

@RestController
@RequestMapping("/api/demo")
@ConditionalOnProperty(name = ["app.clock.mode"], havingValue = "demo")
class DemoController(
    private val clock: MutableClock,
    private val turnovers: TurnoverRepository,
    private val events: TurnoverEventRepository,
    private val reservations: ReservationRepository,
    private val inquiries: EarlyCheckInInquiryRepository,
    private val planning: TurnoverPlanningService,
) {
    @Allow(Role.ADMIN, Role.SYSTEM)
    @GetMapping("/clock")
    fun now() = ClockView(clock.instant())

    @Allow(Role.ADMIN, Role.SYSTEM)
    @PutMapping("/clock")
    fun set(@RequestBody req: ClockRequest): ClockView {
        clock.set(req.now)
        return ClockView(clock.instant())
    }

    @Allow(Role.ADMIN, Role.SYSTEM)
    @PostMapping("/properties/{propertyId}/reset")
    @Transactional
    fun reset(@PathVariable propertyId: Long): Map<String, Any> {
        val ids = turnovers.findByPropertyId(propertyId).map { it.id }
        events.deleteByTurnoverIdIn(ids)
        turnovers.deleteByPropertyId(propertyId)
        inquiries.deleteAll(inquiries.findAll().filter { it.propertyId == propertyId })
        val reservationIds = reservations.findAll().filter { it.propertyId == propertyId }
        reservations.deleteAll(reservationIds)
        return mapOf("turnovers" to ids.size, "reservations" to reservationIds.size)
    }

    @Allow(Role.ADMIN, Role.MANAGER, Role.GUEST, Role.SYSTEM)
    @GetMapping("/properties/{propertyId}/arrivals")
    fun arrivals(@PathVariable propertyId: Long, @RequestParam(required = false) date: LocalDate?): List<ArrivalView> {
        val zone = java.time.ZoneId.of("Asia/Seoul")
        val day = date ?: LocalDate.ofInstant(clock.instant(), zone)
        return planning.planDay(propertyId, day, clock.instant()).byRisk().mapNotNull { ctx ->
            ctx.inbound?.let { ArrivalView(it.externalId, ctx.room.number, ctx.room.roomType.label, it.checkInAt, ctx.outbound.checkOutAt) }
        }.filter { !it.checkInAt.isAfter(day.plusDays(1).atStartOfDay(zone).toInstant()) }
    }
}

data class ArrivalView(
    val reservationCode: String,
    val roomNumber: String,
    val roomType: String,
    val checkInAt: Instant,

    val previousCheckOutAt: Instant,
)
