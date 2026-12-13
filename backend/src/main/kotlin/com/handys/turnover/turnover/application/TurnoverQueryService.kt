package com.handys.turnover.turnover.application

import com.handys.turnover.checkin.domain.EarlyCheckInAnswer
import com.handys.turnover.checkin.domain.EarlyCheckInInquiryRepository
import com.handys.turnover.checkin.domain.HandledBy
import com.handys.turnover.common.NotFound
import com.handys.turnover.property.domain.PropertyRepository
import com.handys.turnover.turnover.domain.RiskLevel
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.LocalDate

data class BoardSummary(
    val total: Int,
    val ready: Int,

    val attention: Int,

    val projectedLate: Int,
    val staff: Int,

    val decided: Int,
    val onTime: Int,

    val predictionErrorMinutes: Int?,
    val predictionSamples: Int,

    val inquiries: Int,
    val inquiriesByBot: Int,

    val inquiriesHandoff: Int,
)

data class BoardView(
    val propertyId: Long,
    val propertyName: String,
    val date: LocalDate,
    val now: Instant,
    val summary: BoardSummary,

    val turnovers: List<TurnoverView>,
)

@Service
@Transactional(readOnly = true)
class TurnoverQueryService(
    private val propertyRepository: PropertyRepository,
    private val planning: TurnoverPlanningService,
    private val clock: Clock,
    private val inquiries: EarlyCheckInInquiryRepository,
) {
    fun board(propertyId: Long, date: LocalDate?): BoardView {
        val property = propertyRepository.findById(propertyId).orElseThrow { NotFound("지점 $propertyId 없음") }
        val now = clock.instant()
        val day = date ?: LocalDate.ofInstant(now, property.zoneId)
        val planned = planning.planDay(propertyId, day, now)
        val contexts = planned.byRisk()

        val judged = contexts.mapNotNull { ctx ->
            val t = ctx.turnover
            when {
                t.readyAt != null -> (t.deadlineAtReady ?: ctx.risk.deadline)?.let { !t.readyAt!!.isAfter(it) }
                ctx.risk.level == RiskLevel.BREACHED -> false
                else -> null
            }
        }

        val errors = contexts.mapNotNull { ctx ->
            val t = ctx.turnover
            val predicted = t.predictedReadyAtCheckout ?: return@mapNotNull null
            t.readyAt?.let { Math.abs(Duration.between(predicted, it).toMinutes()).toInt() }
        }
        val asked = inquiries.findByPropertyIdAndAskedAtBetween(
            propertyId,
            day.atStartOfDay(property.zoneId).toInstant(),
            day.plusDays(1).atStartOfDay(property.zoneId).toInstant(),
        )
        val latestByReservation = inquiries.findByPropertyIdAndAskedAtBetween(
            propertyId,
            day.minusDays(7).atStartOfDay(property.zoneId).toInstant(),
            day.plusDays(1).atStartOfDay(property.zoneId).toInstant(),
        ).groupBy { it.reservationId }.mapValues { (_, list) -> list.maxBy { it.askedAt } }

        return BoardView(
            propertyId = property.id,
            propertyName = property.name,
            date = day,
            now = now,
            summary = BoardSummary(
                total = contexts.size,
                ready = contexts.count { it.risk.level == RiskLevel.READY },
                attention = contexts.count { it.risk.level.needsAttention },
                projectedLate = planned.plan.projectedLate,
                staff = planned.plan.staff,
                decided = judged.size,
                onTime = judged.count { it },
                predictionErrorMinutes = median(errors),
                predictionSamples = errors.size,
                inquiries = asked.size,
                inquiriesByBot = asked.count { it.handledBy == HandledBy.BOT },
                inquiriesHandoff = asked.count { it.handledBy == HandledBy.STAFF },
            ),
            turnovers = contexts.map { ctx ->
                val view = ctx.toView()
                val q = ctx.inbound?.let { latestByReservation[it.id] } ?: return@map view
                view.copy(earlyRequest = EarlyRequestView(q.requestedAt, q.answer.name, ANSWER_LABEL.getValue(q.answer), q.offeredAt, q.handledBy.name))
            },
        )
    }

    fun tasksFor(propertyId: Long, housekeeper: String, date: LocalDate?): List<TurnoverView> {
        val property = propertyRepository.findById(propertyId).orElseThrow { NotFound("지점 $propertyId 없음") }
        val now = clock.instant()
        val day = date ?: LocalDate.ofInstant(now, property.zoneId)
        return planning.planDay(propertyId, day, now).byPriority()
            .filter { it.turnover.assignee == null || it.turnover.assignee == housekeeper }
            .sortedBy {
                when {
                    it.turnover.assignee == housekeeper && it.risk.level != RiskLevel.READY -> 0
                    it.risk.level == RiskLevel.READY -> 2
                    else -> 1
                }
            }
            .map { it.toView() }
    }
}

private fun median(values: List<Int>): Int? = values.sorted().let { if (it.isEmpty()) null else it[it.size / 2] }

private val ANSWER_LABEL = mapOf(
    EarlyCheckInAnswer.AVAILABLE to "가능 안내",
    EarlyCheckInAnswer.LATER to "늦은 시각 안내",
    EarlyCheckInAnswer.REGULAR to "정규 입실 안내",
    EarlyCheckInAnswer.HANDOFF to "직원 확인 필요",
)
