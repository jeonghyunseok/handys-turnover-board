package com.handys.turnover.turnover.domain

import java.time.Duration
import java.time.Instant

data class PlanItem(
    val id: Long,

    val tieBreaker: String,
    val input: RiskInput,
)

data class Plan(
    val assessment: RiskAssessment,

    val priority: Int?,

    val queueDelay: Duration,

    val deferred: Boolean,
)

data class DayPlan(
    val plans: Map<Long, Plan>,
    val staff: Int,

    val projectedLate: Int,
)

class CapacityPlanner(private val policy: SlaPolicy, private val calculator: RiskCalculator = RiskCalculator(policy)) {
    fun plan(items: List<PlanItem>, staff: Int, now: Instant): DayPlan {
        val plans = planWith(items, staff, now)
        return DayPlan(plans, staff, plans.values.count { it.assessment.level.isProjectedLate })
    }

    private fun planWith(items: List<PlanItem>, staff: Int, now: Instant): Map<Long, Plan> {
        val standalone = items.associate { it.id to calculator.assess(it.input, now) }
        val result = mutableMapOf<Long, Plan>()

        val queue = mutableListOf<PlanItem>()
        val slots = mutableListOf<Instant>()
        for (item in items) {
            val a = standalone.getValue(item.id)
            when (item.input.status) {
                TurnoverStatus.READY -> result[item.id] = Plan(a, null, Duration.ZERO, false)
                TurnoverStatus.CLEANING -> {
                    slots += a.projectedReadyAt
                    result[item.id] = Plan(a, null, Duration.ZERO, false)
                }
                TurnoverStatus.WAITING_CHECKOUT, TurnoverStatus.DIRTY -> queue += item
            }
        }
        repeat((staff - slots.size).coerceAtLeast(0)) { slots += now }
        if (slots.isEmpty()) slots += now

        fun a(item: PlanItem) = standalone.getValue(item.id)
        val withDeadline = queue.filter { a(it).deadline != null }
            .sortedWith(compareBy({ a(it).deadline }, { a(it).remainingWork }, { it.tieBreaker }))
            .toMutableList()
        val noDeadline = queue.filter { a(it).deadline == null }
            .sortedWith(compareBy({ a(it).workableFrom }, { it.tieBreaker }))
        val deferred = mutableListOf<PlanItem>()

        while (true) {
            val schedule = simulate(withDeadline, slots, now, standalone)
            val firstLate = withDeadline.indexOfFirst { schedule.getValue(it.id).readyAt.isAfter(a(it).deadline) }
            if (firstLate < 0) break
            val longest = withDeadline.subList(0, firstLate + 1).maxWith(compareBy({ a(it).remainingWork }, { it.tieBreaker }))
            withDeadline.remove(longest)
            deferred += longest
        }
        val order = withDeadline + deferred.sortedWith(compareBy({ a(it).deadline }, { it.tieBreaker })) + noDeadline
        val schedule = simulate(order, slots, now, standalone)
        val deferredIds = deferred.map { it.id }.toSet()

        order.forEachIndexed { index, item ->
            val base = a(item)
            val s = schedule.getValue(item.id)
            val slack = base.deadline?.let { Duration.between(s.readyAt, it) }
            result[item.id] = Plan(
                assessment = base.copy(
                    projectedReadyAt = s.readyAt,
                    slack = slack,
                    level = RiskCalculator.levelOf(base.deadline, slack, now, policy),
                ),
                priority = index + 1,
                queueDelay = Duration.between(base.workableFrom, s.startAt).coerceAtLeast(Duration.ZERO),
                deferred = item.id in deferredIds,
            )
        }
        return result
    }

    private data class Slot(val startAt: Instant, val readyAt: Instant)

    private fun simulate(order: List<PlanItem>, initialSlots: List<Instant>, now: Instant, standalone: Map<Long, RiskAssessment>): Map<Long, Slot> {
        val slots = initialSlots.toMutableList()
        return order.associate { item ->
            val a = standalone.getValue(item.id)
            val i = slots.indices.minBy { slots[it] }
            val start = maxOf(slots[i], a.workableFrom, now)
            val end = start.plus(a.remainingWork)
            slots[i] = end
            item.id to Slot(start, end)
        }
    }

    private fun Duration.coerceAtLeast(min: Duration) = if (this < min) min else this
}
