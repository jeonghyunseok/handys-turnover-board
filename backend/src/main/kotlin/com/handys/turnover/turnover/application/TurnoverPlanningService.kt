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

    /** 매니저 보드 순서: 위험 등급 → 여유시간 → 마감 → 객실 */
    fun byRisk(): List<TurnoverContext> =
        contexts.sortedWith(compareBy<TurnoverContext, _>(RiskCalculator.BOARD_ORDER) { it.risk }.thenBy { it.room.number })

    /** 현장 작업 순서: 작업 순번 → (진행 중·완료는 뒤) */
    fun byPriority(): List<TurnoverContext> =
        contexts.sortedWith(compareBy<TurnoverContext> { it.plan.priority ?: Int.MAX_VALUE }.thenBy { it.risk.level.rank }.thenBy { it.room.number })
}

/**
 * 같은 지점·같은 영업일의 턴오버는 같은 하우스키퍼 인력을 나눠 쓴다.
 * 그래서 위험도는 턴오버 하나가 아니라 **하루 단위로** 계산한다. 보드·상세·위험 감시·미리보기가 모두 이 계획을 공유한다.
 */
@Service
@Transactional(readOnly = true)
class TurnoverPlanningService(
    private val turnoverRepository: TurnoverRepository,
    private val housekeeperRepository: HousekeeperRepository,
    private val assembler: TurnoverAssembler,
    private val planner: CapacityPlanner,
) {
    fun planDay(propertyId: Long, date: LocalDate, now: Instant, overrides: Map<Long, ScheduleOverride> = emptyMap()): PlannedDay =
        plan(propertyId, turnoverRepository.findByPropertyIdAndBusinessDate(propertyId, date), now, overrides)

    fun planFor(turnover: Turnover, now: Instant, overrides: Map<Long, ScheduleOverride> = emptyMap()): TurnoverContext =
        planDay(turnover.propertyId, turnover.businessDate, now, overrides).find(turnover.id)

    fun plan(propertyId: Long, turnovers: List<Turnover>, now: Instant, overrides: Map<Long, ScheduleOverride> = emptyMap()): PlannedDay {
        val contexts = assembler.assemble(propertyId, turnovers, now, overrides)
        val staff = housekeeperRepository.findByPropertyIdOrderByName(propertyId).size
        val dayPlan = planner.plan(contexts.map { PlanItem(it.turnover.id, it.room.number, it.riskInput) }, staff, now)
        val planned = contexts.map { ctx ->
            val p = dayPlan.plans.getValue(ctx.turnover.id)
            ctx.copy(risk = p.assessment, plan = PlanMeta(p.priority, p.queueDelay, p.deferred, p.unsalvageable))
        }
        return PlannedDay(planned, dayPlan)
    }
}
