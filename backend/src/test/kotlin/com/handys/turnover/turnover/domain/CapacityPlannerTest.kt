package com.handys.turnover.turnover.domain

import com.handys.turnover.property.domain.RoomType
import org.junit.jupiter.api.Test
import java.time.Duration
import java.time.Instant
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class CapacityPlannerTest {
    private val planner = CapacityPlanner(SlaPolicy())

    private fun orderOf(plan: DayPlan): List<Long> = plan.plans.entries.sortedBy { it.value.priority }.map { it.key }

    private fun at(hhmm: String): Instant = Instant.parse("2026-12-14T${hhmm}:00Z")

    private fun item(
        id: Long,
        room: String,
        inboundCheckIn: String?,
        type: RoomType = RoomType.STUDIO,
        status: TurnoverStatus = TurnoverStatus.DIRTY,
        cleaningStartedAt: String? = null,
    ) = PlanItem(
        id = id,
        tieBreaker = room,
        input = RiskInput(
            status = status,
            roomType = type,
            scheduledCheckoutAt = at("11:00"),
            checkedOutAt = if (status == TurnoverStatus.WAITING_CHECKOUT) null else at("11:00"),
            cleaningStartedAt = cleaningStartedAt?.let(::at),
            readyAt = null,
            inboundCheckInAt = inboundCheckIn?.let(::at),
        ),
    )

    @Test
    fun `인력이 부족하면 개별로는 정상인 방도 대기열 때문에 위험해진다`() {
        val items = listOf(item(1, "301", "14:00"), item(2, "302", "14:00"), item(3, "303", "14:00"))
        val plan = planner.plan(items, staff = 1, now = at("11:00"))

        val third = plan.plans.getValue(3)
        assertEquals(at("13:00"), third.assessment.projectedReadyAt)
        assertEquals(Duration.ofMinutes(80), third.queueDelay)
        assertEquals(RiskLevel.AT_RISK, third.assessment.level)
        assertEquals(RiskLevel.ON_TRACK, plan.plans.getValue(1).assessment.level)
    }

    @Test
    fun `마감이 이른 방부터 순번을 매긴다`() {
        val items = listOf(item(1, "301", "16:00"), item(2, "302", "13:00"), item(3, "303", "14:00"))
        val plan = planner.plan(items, staff = 1, now = at("11:00"))
        assertEquals(listOf(2L, 3L, 1L), orderOf(plan))
    }

    @Test
    fun `긴 방 하나 때문에 짧은 방 여럿이 늦으면 긴 방을 뒤로 미룬다`() {
        val items = listOf(
            item(1, "801", "13:30", type = RoomType.PENTHOUSE),
            item(2, "301", "13:45"),
            item(3, "302", "14:00"),
        )
        val plan = planner.plan(items, staff = 1, now = at("11:00"))

        val penthouse = plan.plans.getValue(1)
        assertTrue(penthouse.deferred)
        assertEquals(3, penthouse.priority)
        assertEquals(RiskLevel.CRITICAL, penthouse.assessment.level)
        assertEquals(1, plan.projectedLate)
        assertFalse(plan.plans.getValue(2).deferred)
        assertTrue(plan.plans.getValue(2).assessment.level != RiskLevel.CRITICAL)
        assertTrue(plan.plans.getValue(3).assessment.level != RiskLevel.CRITICAL)
    }

    @Test
    fun `청소 중인 방은 담당자를 남은 시간만큼 점유한다`() {
        val items = listOf(
            item(1, "801", null, type = RoomType.PENTHOUSE, status = TurnoverStatus.CLEANING, cleaningStartedAt = "11:00"),
            item(2, "301", "15:00"),
        )
        val plan = planner.plan(items, staff = 1, now = at("11:30"))
        assertNull(plan.plans.getValue(1).priority)
        assertEquals(at("13:40"), plan.plans.getValue(2).assessment.projectedReadyAt)
        assertEquals(Duration.ofMinutes(90), plan.plans.getValue(2).queueDelay)
    }

    @Test
    fun `퇴실 전인 방은 퇴실 시각 전에는 시작하지 않는다`() {
        val items = listOf(item(1, "301", "15:00", status = TurnoverStatus.WAITING_CHECKOUT))
        val plan = planner.plan(items, staff = 2, now = at("09:00"))
        assertEquals(at("11:40"), plan.plans.getValue(1).assessment.projectedReadyAt)
        assertEquals(Duration.ZERO, plan.plans.getValue(1).queueDelay)
    }

    @Test
    fun `동률이면 객실 번호 순으로 결정적이다`() {
        val items = listOf(item(1, "303", "15:00"), item(2, "301", "15:00"), item(3, "302", "15:00"))
        val order = orderOf(planner.plan(items, staff = 1, now = at("11:00")))
        assertEquals(listOf(2L, 3L, 1L), order)
    }
}
