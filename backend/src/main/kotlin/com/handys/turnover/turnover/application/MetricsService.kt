package com.handys.turnover.turnover.application

import com.handys.turnover.common.requireRequest
import com.handys.turnover.property.domain.RoomType
import com.handys.turnover.turnover.domain.RiskLevel
import com.handys.turnover.turnover.domain.SlaPolicy
import com.handys.turnover.turnover.domain.TurnoverAction
import com.handys.turnover.turnover.domain.TurnoverEventRepository
import com.handys.turnover.turnover.domain.TurnoverEventType
import com.handys.turnover.turnover.domain.TurnoverRepository
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.time.Duration
import java.time.LocalDate

data class CleanTimeByType(
    val roomType: String,
    val label: String,
    val standardMinutes: Long,
    val actualAvgMinutes: Double?,
    val samples: Int,
)

data class DailyMetric(val date: LocalDate, val decided: Int, val onTime: Int, val onTimeRate: Double?)

data class SlaMetrics(
    val from: LocalDate,
    val to: LocalDate,
    val total: Int,
    /** SLA 판정이 끝난 턴오버 = READY 됐거나 deadline 이 지난 것 (후속 예약 있는 것만) */
    val decided: Int,
    val onTime: Int,
    val late: Int,
    /** 북극성 지표: 정시 준비율 = onTime / decided */
    val onTimeRate: Double?,
    /** 조기 경보 리드타임: 최초 경보 → deadline 평균(분). 클수록 개입할 시간이 많았다 */
    val avgEarlyWarningLeadMinutes: Double?,
    /** 퇴실 확인 → 입실 가능 평균(분) */
    val avgCheckoutToReadyMinutes: Double?,
    val inspectionRejects: Int,
    val issuesReported: Int,
    val cleanTimeByType: List<CleanTimeByType>,
    val daily: List<DailyMetric>,
)

/**
 * 전이 이력 기반 SLA 지표. 메신저에 흩어져 있던 기록이 구조화되면서 비로소 측정 가능해지는 숫자들.
 * 청소 실측 vs 표준 비교는 SLA 기준값 보정(이후 예측 모델 도입)의 근거가 된다.
 */
@Service
@Transactional(readOnly = true)
class MetricsService(
    private val turnoverRepository: TurnoverRepository,
    private val eventRepository: TurnoverEventRepository,
    private val assembler: TurnoverAssembler,
    private val policy: SlaPolicy,
    private val clock: Clock,
) {
    fun metrics(propertyId: Long, from: LocalDate, to: LocalDate): SlaMetrics {
        requireRequest(!to.isBefore(from)) { "기간이 올바르지 않습니다." }
        requireRequest(Duration.between(from.atStartOfDay(), to.atStartOfDay()).toDays() <= 92) { "최대 92일까지 조회할 수 있습니다." }

        val now = clock.instant()
        val turnovers = turnoverRepository.findByPropertyIdAndBusinessDateBetween(propertyId, from, to)
        val contexts = assembler.assemble(propertyId, turnovers, now)
        val events = eventRepository.findByTurnoverIdIn(turnovers.map { it.id })

        data class Judged(val date: LocalDate, val onTime: Boolean)

        val judged = contexts.mapNotNull { ctx ->
            val t = ctx.turnover
            when {
                t.readyAt != null -> {
                    val deadline = t.deadlineAtReady ?: ctx.risk.deadline ?: return@mapNotNull null
                    Judged(t.businessDate, !t.readyAt!!.isAfter(deadline))
                }
                ctx.risk.level == RiskLevel.BREACHED -> Judged(t.businessDate, false)
                else -> null
            }
        }
        val onTime = judged.count { it.onTime }

        val leadTimes = contexts.mapNotNull { ctx ->
            val first = ctx.turnover.firstAtRiskAt ?: return@mapNotNull null
            val deadline = ctx.turnover.deadlineAtReady ?: ctx.risk.deadline ?: return@mapNotNull null
            Duration.between(first, deadline).toMinutes().toDouble()
        }

        val checkoutToReady = contexts.mapNotNull { ctx ->
            val out = ctx.turnover.checkedOutAt ?: return@mapNotNull null
            val ready = ctx.turnover.readyAt ?: return@mapNotNull null
            Duration.between(out, ready).toMinutes().toDouble()
        }

        // 청소 실측: 이력에서 START_CLEANING → FINISH_CLEANING 쌍 (점검 반려로 재청소한 경우 각 회차를 따로 센다)
        val roomTypeByTurnover = contexts.associate { it.turnover.id to it.room.roomType }
        val cleanSamples = events
            .filter { it.type == TurnoverEventType.TRANSITION }
            .groupBy { it.turnoverId }
            .flatMap { (turnoverId, evs) ->
                val sorted = evs.sortedWith(compareBy({ it.occurredAt }, { it.id }))
                var startedAt: java.time.Instant? = null
                buildList {
                    for (e in sorted) {
                        when (e.action) {
                            TurnoverAction.START_CLEANING -> startedAt = e.occurredAt
                            TurnoverAction.FINISH_CLEANING -> startedAt?.let {
                                add(roomTypeByTurnover.getValue(turnoverId) to Duration.between(it, e.occurredAt).toMinutes())
                                startedAt = null
                            }
                            else -> Unit
                        }
                    }
                }
            }
            .groupBy({ it.first }, { it.second })

        val transitions = events.filter { it.type == TurnoverEventType.TRANSITION }

        return SlaMetrics(
            from = from,
            to = to,
            total = contexts.size,
            decided = judged.size,
            onTime = onTime,
            late = judged.size - onTime,
            onTimeRate = judged.takeIf { it.isNotEmpty() }?.let { onTime.toDouble() / it.size },
            avgEarlyWarningLeadMinutes = leadTimes.averageOrNull(),
            avgCheckoutToReadyMinutes = checkoutToReady.averageOrNull(),
            inspectionRejects = transitions.count { it.action == TurnoverAction.REJECT_INSPECTION },
            issuesReported = transitions.count { it.action == TurnoverAction.REPORT_ISSUE },
            cleanTimeByType = RoomType.entries.map { type ->
                val samples = cleanSamples[type].orEmpty()
                CleanTimeByType(type.name, type.label, policy.cleanDuration(type).toMinutes(), samples.map { it.toDouble() }.averageOrNull(), samples.size)
            },
            daily = generateSequence(from) { it.plusDays(1) }.takeWhile { !it.isAfter(to) }.map { date ->
                val day = judged.filter { it.date == date }
                val ok = day.count { it.onTime }
                DailyMetric(date, day.size, ok, day.takeIf { it.isNotEmpty() }?.let { ok.toDouble() / it.size })
            }.toList(),
        )
    }

    private fun List<Double>.averageOrNull(): Double? = takeIf { it.isNotEmpty() }?.average()
}
