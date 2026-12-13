package com.handys.turnover.turnover.application

import com.handys.turnover.common.NotFound
import com.handys.turnover.property.domain.HousekeeperRepository
import com.handys.turnover.turnover.domain.CapacityPlanner
import com.handys.turnover.turnover.domain.DayPlan
import com.handys.turnover.turnover.domain.PlanItem
import com.handys.turnover.turnover.domain.RiskCalculator
import com.handys.turnover.turnover.domain.Turnover
import com.handys.turnover.turnover.domain.TurnoverRepository
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Instant
import java.time.LocalDate

data class PlannedDay(val contexts: List<TurnoverContext>, val plan: DayPlan) {
    fun find(turnoverId: Long): TurnoverContext =
        contexts.firstOrNull { it.turnover.id == turnoverId } ?: throw NotFound("턴오버 $turnoverId 없음")

    fun byRisk(): List<TurnoverContext> =
        contexts.sortedWith(compareBy<TurnoverContext, _>(RiskCalculator.BOARD_ORDER) { it.risk }.thenBy { it.room.number })

    fun byPriority(): List<TurnoverContext> =
        contexts.sortedWith(compareBy<TurnoverContext> { it.plan.priority ?: Int.MAX_VALUE }.thenBy { it.risk.level.rank }.thenBy { it.room.number })
}

@Service
@Transactional(readOnly = true)
class TurnoverPlanningService(
    private val turnoverRepository: TurnoverRepository,
    private val housekeeperRepository: HousekeeperRepository,
    private val assembler: TurnoverAssembler,
    private val planner: CapacityPlanner,
) {
    fun planDay(propertyId: Long, date: LocalDate, now: Instant): PlannedDay {
        val contexts = assembler.assemble(propertyId, turnoverRepository.findByPropertyIdAndBusinessDate(propertyId, date), now)
        val staff = housekeeperRepository.findByPropertyIdAndActiveTrueOrderByName(propertyId).size
        val dayPlan = planner.plan(contexts.map { PlanItem(it.turnover.id, it.room.number, it.riskInput) }, staff, now)
        val planned = contexts.map { ctx ->
            val p = dayPlan.plans.getValue(ctx.turnover.id)
            ctx.copy(risk = p.assessment, plan = PlanMeta(p.priority, p.queueDelay, p.deferred))
        }
        return PlannedDay(planned, dayPlan)
    }

    fun planWithInboundAt(day: PlannedDay, turnoverId: Long, inboundCheckInAt: Instant, now: Instant): DayPlan {
        val items = day.contexts.map {
            val input = if (it.turnover.id == turnoverId) it.riskInput.copy(inboundCheckInAt = inboundCheckInAt) else it.riskInput
            PlanItem(it.turnover.id, it.room.number, input)
        }
        return planner.plan(items, day.plan.staff, now)
    }

    fun planFor(turnover: Turnover, now: Instant): TurnoverContext =
        planDay(turnover.propertyId, turnover.businessDate, now).find(turnover.id)
}
