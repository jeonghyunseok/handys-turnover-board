package com.handys.turnover.turnover.domain

import com.handys.turnover.property.domain.RoomType
import org.junit.jupiter.api.Test
import java.time.Duration
import java.time.Instant
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * 스튜디오 = 청소 40 + 점검 10, 펜트하우스 = 청소 120 + 점검 10, 안전 마진 15분.
 */
class CapacityPlannerTest {
    private val planner = CapacityPlanner(SlaPolicy())
    /** 한글 테스트 메서드 안에서 인라인 람다를 쓰면 비 UTF-8 로케일에서 클래스 파일명이 깨지므로 헬퍼로 분리 */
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
        // 1명이 스튜디오 3개: 11:00-11:40, 11:40-12:20, 12:20-13:00 (+점검 10)
        val items = listOf(item(1, "301", "14:00"), item(2, "302", "14:00"), item(3, "303", "14:00"))
        val plan = planner.plan(items, staff = 1, now = at("11:00"))

        val third = plan.plans.getValue(3)
        assertEquals(at("13:10"), third.assessment.projectedReadyAt)
        assertEquals(Duration.ofMinutes(80), third.queueDelay)
        assertEquals(RiskLevel.AT_RISK, third.assessment.level) // 마감 13:45 까지 35분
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
        // 1명. 펜트하우스(마감 13:15)를 먼저 하면 13:10 완료 → 스튜디오 둘(마감 13:30, 13:45)이 모두 늦는다.
        // 펜트하우스를 미루면 스튜디오 둘은 제시간, 펜트하우스 하나만 늦는다.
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
    fun `예상 지각을 없애려면 몇 명이 더 필요한지 알려준다`() {
        val items = listOf(
            item(1, "801", "13:30", type = RoomType.PENTHOUSE),
            item(2, "301", "13:45"),
            item(3, "302", "14:00"),
        )
        assertEquals(1, planner.plan(items, staff = 1, now = at("11:00")).extraStaffNeeded)
        assertEquals(0, planner.plan(items, staff = 2, now = at("11:00")).extraStaffNeeded)
    }

    @Test
    fun `지금 시작해도 늦는 방은 인력으로 못 구하는 방으로 따로 센다`() {
        // 11:30 현재: 301 은 마감 11:45 인데 50분 남음 → 단독으로도 늦음. 302·303 은 1명이면 대기열 때문에 늦고, 1명 더 있으면 해결
        val items = listOf(
            item(1, "301", "12:00"),
            item(2, "302", "13:30"),
            item(3, "303", "13:30"),
            item(4, "304", "13:30"),
        )
        val plan = planner.plan(items, staff = 1, now = at("11:30"))
        assertTrue(plan.plans.getValue(1).unsalvageable)
        assertEquals(1, plan.unsalvageable)
        assertTrue(plan.projectedLate > 1)
        assertEquals(1, plan.extraStaffNeeded, "못 구하는 방 때문에 '해결 불가'로 뭉개지면 안 된다")
    }

    @Test
    fun `청소 중인 방은 담당자를 남은 시간만큼 점유한다`() {
        // 1명이 11:00 부터 펜트하우스 청소 중(13:00 끝) → 대기 중인 스튜디오는 13:00 시작
        val items = listOf(
            item(1, "801", null, type = RoomType.PENTHOUSE, status = TurnoverStatus.CLEANING, cleaningStartedAt = "11:00"),
            item(2, "301", "15:00"),
        )
        val plan = planner.plan(items, staff = 1, now = at("11:30"))
        assertNull(plan.plans.getValue(1).priority)
        assertEquals(at("13:50"), plan.plans.getValue(2).assessment.projectedReadyAt)
        assertEquals(Duration.ofMinutes(90), plan.plans.getValue(2).queueDelay) // 지금(11:30)부터 담당자가 비는 13:00 까지 대기
    }

    @Test
    fun `퇴실 전인 방은 퇴실 시각 전에는 시작하지 않는다`() {
        val items = listOf(item(1, "301", "15:00", status = TurnoverStatus.WAITING_CHECKOUT))
        val plan = planner.plan(items, staff = 2, now = at("09:00"))
        assertEquals(at("11:50"), plan.plans.getValue(1).assessment.projectedReadyAt)
        assertEquals(Duration.ZERO, plan.plans.getValue(1).queueDelay)
    }

    @Test
    fun `이슈로 막힌 방은 계획에서 빠지고 인력 추가로 해결되는 지각으로 세지 않는다`() {
        val items = listOf(item(1, "301", "12:00", status = TurnoverStatus.BLOCKED))
        val plan = planner.plan(items, staff = 1, now = at("11:30"))
        assertNull(plan.plans.getValue(1).priority)
        assertEquals(RiskLevel.CRITICAL, plan.plans.getValue(1).assessment.level)
        assertEquals(0, plan.extraStaffNeeded)
    }

    @Test
    fun `동률이면 객실 번호 순으로 결정적이다`() {
        val items = listOf(item(1, "303", "15:00"), item(2, "301", "15:00"), item(3, "302", "15:00"))
        val order = orderOf(planner.plan(items, staff = 1, now = at("11:00")))
        assertEquals(listOf(2L, 3L, 1L), order)
    }
}
