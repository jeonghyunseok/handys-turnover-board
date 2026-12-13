package com.handys.turnover.checkin.application

import com.handys.turnover.checkin.domain.EarlyCheckInAnswer
import com.handys.turnover.checkin.domain.EarlyCheckInInquiry
import com.handys.turnover.checkin.domain.EarlyCheckInInquiryRepository
import com.handys.turnover.checkin.domain.HandledBy
import com.handys.turnover.common.BadRequest
import com.handys.turnover.common.NotFound
import com.handys.turnover.property.domain.PropertyRepository
import com.handys.turnover.reservation.domain.Reservation
import com.handys.turnover.reservation.domain.ReservationRepository
import com.handys.turnover.turnover.application.TurnoverPlanningService
import com.handys.turnover.turnover.domain.DayPlan
import com.handys.turnover.turnover.domain.TurnoverStatus
import com.handys.turnover.turnover.domain.isProjectedLate
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.temporal.ChronoUnit

data class EarlyCheckInQuote(
    val answer: EarlyCheckInAnswer,
    val roomNumber: String,
    val requestedAt: Instant,

    val offeredAt: Instant,
    val regularCheckInAt: Instant,

    val predictedReadyAt: Instant?,
)

@Service
class EarlyCheckInService(
    private val reservations: ReservationRepository,
    private val properties: PropertyRepository,
    private val planning: TurnoverPlanningService,
    private val inquiries: EarlyCheckInInquiryRepository,
    private val clock: Clock,
) {
    @Transactional
    fun quote(reservationCode: String, requested: LocalTime): EarlyCheckInQuote {
        val r = findReservation(reservationCode)
        val zone = properties.findById(r.propertyId).orElseThrow { NotFound("지점 없음") }.zoneId
        val date = LocalDate.ofInstant(r.checkInAt, zone)
        val requestedAt = date.atTime(requested).atZone(zone).toInstant()
        val now = clock.instant()
        val quote = decide(r, date, requestedAt, now)
        inquiries.save(
            EarlyCheckInInquiry(
                r.id, r.propertyId, now, requestedAt, quote.answer, quote.offeredAt, quote.predictedReadyAt, HandledBy.BOT,
            ),
        )
        return quote
    }

    @Transactional
    fun handOff(reservationCode: String) {
        val r = findReservation(reservationCode)
        val now = clock.instant()
        inquiries.save(EarlyCheckInInquiry(r.id, r.propertyId, now, now, EarlyCheckInAnswer.HANDOFF, null, null, HandledBy.STAFF))
    }

    fun findReservation(code: String): Reservation {
        val r = reservations.findByExternalId(code.trim()) ?: throw NotFound("예약번호를 찾을 수 없습니다")
        if (!r.isActive) throw BadRequest("취소된 예약입니다")
        return r
    }

    private fun decide(r: Reservation, date: LocalDate, requestedAt: Instant, now: Instant): EarlyCheckInQuote {
        val day = planning.planDay(r.propertyId, date, now)
        val ctx = day.contexts.firstOrNull { it.inbound?.id == r.id }
        val room = ctx?.room?.number ?: "-"
        fun result(answer: EarlyCheckInAnswer, at: Instant, ready: Instant? = ctx?.risk?.projectedReadyAt) =
            EarlyCheckInQuote(answer, room, requestedAt, at, r.checkInAt, ready)

        if (!requestedAt.isBefore(r.checkInAt)) return result(EarlyCheckInAnswer.AVAILABLE, requestedAt)

        if (ctx == null || ctx.turnover.status == TurnoverStatus.READY) return result(EarlyCheckInAnswer.AVAILABLE, requestedAt)

        val id = ctx.turnover.id
        val othersLateNow = othersLate(day.plan, id)
        for (t in candidates(requestedAt, r.checkInAt)) {
            val plan = planning.planWithInboundAt(day, id, t, now)
            val mine = plan.plans.getValue(id).assessment
            if (!mine.level.isProjectedLate && othersLate(plan, id) <= othersLateNow) {
                return result(if (t == requestedAt) EarlyCheckInAnswer.AVAILABLE else EarlyCheckInAnswer.LATER, t, mine.projectedReadyAt)
            }
        }
        return result(EarlyCheckInAnswer.REGULAR, r.checkInAt)
    }

    private fun othersLate(plan: DayPlan, exceptId: Long) =
        plan.plans.count { (k, v) -> k != exceptId && v.assessment.level.isProjectedLate }

    private fun candidates(requestedAt: Instant, regular: Instant): List<Instant> {
        val out = mutableListOf(requestedAt)
        var t = requestedAt.truncatedTo(ChronoUnit.HOURS)
        while (true) {
            t = t.plus(Duration.ofMinutes(30))
            if (!t.isBefore(regular)) break
            if (t.isAfter(requestedAt)) out += t
        }
        return out
    }
}
