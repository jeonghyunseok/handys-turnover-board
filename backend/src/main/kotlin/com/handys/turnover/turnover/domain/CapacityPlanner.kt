package com.handys.turnover.turnover.domain

import java.time.Duration
import java.time.Instant

/** 계획 대상 1건 */
data class PlanItem(
    val id: Long,
    /** 동률일 때 결정적 순서를 위한 키 (객실 번호) */
    val tieBreaker: String,
    val input: RiskInput,
)

data class Plan(
    /** 인력 경합을 반영한 위험도 */
    val assessment: RiskAssessment,
    /** 현장 작업 순번(1부터). 아직 청소를 시작하지 않은 방만 갖는다 */
    val priority: Int?,
    /** 퇴실 후에도 인력이 없어 기다리는 시간 */
    val queueDelay: Duration,
    /** 더 많은 방을 제시간에 끝내기 위해 뒤로 미룬 방 → 인력 추가·객실 변경 등 사람의 판단 필요 */
    val deferred: Boolean,
    /** 지금 당장 단독으로 시작해도 늦는 방 (이슈·이미 마감 경과 포함) → 인력으로는 못 구한다. 객실 변경·게스트 안내 대상 */
    val unsalvageable: Boolean = false,
)

data class DayPlan(
    val plans: Map<Long, Plan>,
    val staff: Int,
    /** 현재 인력으로 마감을 넘길 것으로 예상되는 방 수 */
    val projectedLate: Int,
    /** 그중 인력을 늘려도 못 구하는 방 수 */
    val unsalvageable: Int,
    /** 예상 지각을 0으로 만들기 위해 필요한 추가 인력 (최대 [MAX_EXTRA_STAFF] 까지 탐색, 그래도 안 되면 null) */
    val extraStaffNeeded: Int?,
) {
    companion object {
        const val MAX_EXTRA_STAFF = 5
    }
}

/**
 * 인력 경합을 반영한 하루 턴오버 계획.
 *
 * [RiskCalculator] 는 "이 방 하나만 지금 시작하면"을 가정한다. 11시에 체크아웃이 몰리고 인력이 4명뿐이면
 * 대부분의 방은 줄을 서야 하므로 개별 slack 은 낙관적이다. 여기서는 하우스키퍼 N명이 우선순위대로 처리한다고
 * 보고(list scheduling) 방마다 실제 시작·완료 예상 시각을 구한다.
 *
 * 작업 순서: 마감이 이른 방부터(EDF). 그래도 늦는 방이 생기면, 그 지점까지 중 가장 오래 걸리는 방을 뒤로 미룬다
 * (Moore-Hodgson 휴리스틱). 긴 방 하나 때문에 짧은 방 여러 개가 함께 늦는 것을 막는다.
 * 미룬 방은 숨기지 않고 [Plan.deferred] 로 드러내 매니저가 인력 추가·객실 변경을 결정하게 한다.
 *
 * 가정: 점검은 하우스키퍼가 아닌 점검 담당이 하므로 인력을 점유하지 않는다. 이슈로 막힌 방은 해결 전까지 계획에서 뺀다.
 */
class CapacityPlanner(private val policy: SlaPolicy, private val calculator: RiskCalculator = RiskCalculator(policy)) {

    fun plan(items: List<PlanItem>, staff: Int, now: Instant): DayPlan {
        val base = planWith(items, staff, now)
        val late = base.values.count { it.assessment.level.isProjectedLate }
        // 인력으로 해결 가능한 지각 = 단독으로는 제시간에 끝낼 수 있는데 대기열 때문에 늦는 방
        fun fixableLate(plans: Map<Long, Plan>) = plans.values.count { it.assessment.level.isProjectedLate && !it.unsalvageable }
        val extra = if (fixableLate(base) == 0) 0 else (1..DayPlan.MAX_EXTRA_STAFF).firstOrNull { add ->
            fixableLate(planWith(items, staff + add, now)) == 0
        }
        return DayPlan(base, staff, late, base.values.count { it.unsalvageable }, extra)
    }

    private fun planWith(items: List<PlanItem>, staff: Int, now: Instant): Map<Long, Plan> {
        val standalone = items.associate { it.id to calculator.assess(it.input, now) }
        val result = mutableMapOf<Long, Plan>()

        // 1) 인력을 점유하지 않거나 계획 밖인 방: 개별 계산 그대로
        val queue = mutableListOf<PlanItem>()
        val slots = mutableListOf<Instant>()
        for (item in items) {
            val a = standalone.getValue(item.id)
            when (item.input.status) {
                TurnoverStatus.READY, TurnoverStatus.INSPECTING, TurnoverStatus.BLOCKED ->
                    result[item.id] = Plan(a, priority = null, queueDelay = Duration.ZERO, deferred = false, unsalvageable = a.level.isProjectedLate)
                TurnoverStatus.CLEANING -> {
                    // 청소 중인 방은 담당자 1명을 (남은 청소 시간 동안) 점유
                    slots += a.projectedReadyAt.minus(policy.inspection)
                    result[item.id] = Plan(a, priority = null, queueDelay = Duration.ZERO, deferred = false, unsalvageable = a.level.isProjectedLate)
                }
                TurnoverStatus.WAITING_CHECKOUT, TurnoverStatus.DIRTY -> queue += item
            }
        }
        val freeStaff = (staff - slots.size).coerceAtLeast(0)
        repeat(freeStaff) { slots += now }
        if (slots.isEmpty()) slots += now // 인력 0명이어도 계산은 가능하게(1명분으로 가정)

        // 2) 대기열 순서: 마감 있는 방(EDF) → 마감 없는 방. 늦는 방이 생기면 가장 긴 방을 뒤로 미룬다.
        val withDeadline = queue.filter { standalone.getValue(it.id).deadline != null }
            .sortedWith(compareBy({ standalone.getValue(it.id).deadline }, { standalone.getValue(it.id).remainingWork }, { it.tieBreaker }))
            .toMutableList()
        val noDeadline = queue.filter { standalone.getValue(it.id).deadline == null }
            .sortedWith(compareBy({ standalone.getValue(it.id).workableFrom }, { it.tieBreaker }))
        val deferred = mutableListOf<PlanItem>()

        while (true) {
            val schedule = simulate(withDeadline, slots, now, standalone)
            val firstLate = withDeadline.indexOfFirst { schedule.getValue(it.id).readyAt.isAfter(standalone.getValue(it.id).deadline) }
            if (firstLate < 0) break
            val longest = withDeadline.subList(0, firstLate + 1).maxWith(compareBy({ standalone.getValue(it.id).remainingWork }, { it.tieBreaker }))
            withDeadline.remove(longest)
            deferred += longest
        }
        val order = withDeadline + deferred.sortedWith(compareBy({ standalone.getValue(it.id).deadline }, { it.tieBreaker })) + noDeadline
        val schedule = simulate(order, slots, now, standalone)
        val deferredIds = deferred.map { it.id }.toSet()

        order.forEachIndexed { index, item ->
            val a = standalone.getValue(item.id)
            val s = schedule.getValue(item.id)
            val slack = a.deadline?.let { Duration.between(s.readyAt, it) }
            result[item.id] = Plan(
                assessment = a.copy(
                    projectedReadyAt = s.readyAt,
                    slack = slack,
                    level = levelFor(a, slack, now),
                ),
                priority = index + 1,
                queueDelay = Duration.between(a.workableFrom, s.startAt).coerceAtLeast(Duration.ZERO),
                deferred = item.id in deferredIds,
                unsalvageable = a.level.isProjectedLate,
            )
        }
        return result
    }

    private data class Slot(val startAt: Instant, val readyAt: Instant)

    /** 순서대로, 가장 먼저 비는 하우스키퍼에게 배정 */
    private fun simulate(order: List<PlanItem>, initialSlots: List<Instant>, now: Instant, standalone: Map<Long, RiskAssessment>): Map<Long, Slot> {
        val slots = initialSlots.toMutableList()
        return order.associate { item ->
            val a = standalone.getValue(item.id)
            val i = slots.indices.minBy { slots[it] }
            val start = maxOf(slots[i], a.workableFrom, now)
            val cleanEnd = start.plus(a.remainingWork.minus(policy.inspection))
            slots[i] = cleanEnd
            item.id to Slot(start, cleanEnd.plus(policy.inspection))
        }
    }

    private fun levelFor(a: RiskAssessment, slack: Duration?, now: Instant): RiskLevel = when {
        a.deadline == null -> RiskLevel.NO_DEADLINE
        !now.isBefore(a.deadline) -> RiskLevel.BREACHED
        slack!!.isNegative -> RiskLevel.CRITICAL
        slack <= policy.atRiskThreshold -> RiskLevel.AT_RISK
        else -> RiskLevel.ON_TRACK
    }

    private fun Duration.coerceAtLeast(min: Duration) = if (this < min) min else this
}

/** 마감을 넘길 것으로 예상(또는 이미 넘김) */
val RiskLevel.isProjectedLate: Boolean get() = this == RiskLevel.CRITICAL || this == RiskLevel.BREACHED
