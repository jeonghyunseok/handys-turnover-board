package com.handys.turnover.turnover.domain

import com.handys.turnover.common.DomainRuleViolation
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.EnumSource
import java.time.Instant
import java.time.LocalDate
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertNull
import kotlin.test.assertTrue

class TurnoverStateMachineTest {
    private val t0 = Instant.parse("2026-12-14T02:00:00Z")
    private fun turnover() = Turnover(propertyId = 1, roomId = 1, outboundReservationId = 1, businessDate = LocalDate.of(2026, 12, 14))
    private fun Turnover.run(vararg actions: TurnoverAction): Turnover = apply {
        actions.forEachIndexed { i, a -> apply(a, t0.plusSeconds(60L * (i + 1)), "김하늘") }
    }

    @Test
    fun `정상 흐름 - 퇴실부터 입실 가능까지 시각과 담당자가 남는다`() {
        val t = turnover()
        val deadline = t0.plusSeconds(3600)
        t.apply(TurnoverAction.CHECK_OUT, t0.plusSeconds(60), "도어락")
        assertNull(t.assigneeCode, "퇴실 확인은 담당자를 정하지 않는다")
        t.apply(TurnoverAction.START_CLEANING, t0.plusSeconds(120), "김하늘")
        val result = t.apply(TurnoverAction.FINISH_CLEANING, t0.plusSeconds(180), "김하늘", deadline)

        assertEquals(TurnoverStatus.CLEANING, result.from)
        assertEquals(TurnoverStatus.READY, t.status)
        assertEquals("김하늘", t.assigneeCode)
        assertEquals(t0.plusSeconds(60), t.checkedOutAt)
        assertEquals(t0.plusSeconds(120), t.cleaningStartedAt)
        assertEquals(t0.plusSeconds(180), t.readyAt)
        assertEquals(deadline, t.deadlineAtReady)
    }

    @Test
    fun `청소 시작 없이 입실 가능으로 갈 수 없다`() {
        val t = turnover().run(TurnoverAction.CHECK_OUT)
        val e = assertFailsWith<DomainRuleViolation> { t.apply(TurnoverAction.FINISH_CLEANING, t0, "김하늘") }
        assertTrue(e.message!!.contains("청소 시작"), "가능한 작업을 안내해야 한다: ${e.message}")
        assertEquals(TurnoverStatus.DIRTY, t.status)
    }

    @Test
    fun `퇴실 확인 전에는 청소를 시작할 수 없다`() {
        assertFailsWith<DomainRuleViolation> { turnover().apply(TurnoverAction.START_CLEANING, t0, "김하늘") }
    }

    @ParameterizedTest
    @EnumSource(TurnoverAction::class, names = ["REOPEN"], mode = EnumSource.Mode.EXCLUDE)
    fun `입실 가능 이후에는 청소 재개 말고 어떤 전이도 허용하지 않는다`(action: TurnoverAction) {
        val t = turnover().run(TurnoverAction.CHECK_OUT, TurnoverAction.START_CLEANING, TurnoverAction.FINISH_CLEANING)
        assertFailsWith<DomainRuleViolation> { t.apply(action, t0, "김하늘") }
    }

    @Test
    fun `상태별 가능한 작업은 하나씩이다`() {
        assertEquals(listOf(TurnoverAction.CHECK_OUT), TurnoverAction.availableFor(TurnoverStatus.WAITING_CHECKOUT))
        assertEquals(listOf(TurnoverAction.START_CLEANING), TurnoverAction.availableFor(TurnoverStatus.DIRTY))
        assertEquals(listOf(TurnoverAction.FINISH_CLEANING), TurnoverAction.availableFor(TurnoverStatus.CLEANING))
        assertEquals(listOf(TurnoverAction.REOPEN), TurnoverAction.availableFor(TurnoverStatus.READY))
    }

    @Test
    fun `청소 재개는 입실 가능 시각을 지우고 청소 중으로 돌린다`() {
        val t = turnover().run(TurnoverAction.CHECK_OUT, TurnoverAction.START_CLEANING, TurnoverAction.FINISH_CLEANING)
        t.apply(TurnoverAction.REOPEN, t0, "김하늘")
        assertEquals(TurnoverStatus.CLEANING, t.status)
        assertEquals(null, t.readyAt)
    }

    @Test
    fun `매니저는 순서와 상관없이 상태를 바꾸고 시각이 맞춰진다`() {
        val t = turnover()
        val at = t0.plusSeconds(600)
        val deadline = t0.plusSeconds(3600)
        t.overrideStatus(TurnoverStatus.READY, at, "HK0001", deadline)
        assertEquals(TurnoverStatus.READY, t.status)
        assertEquals(at, t.checkedOutAt)
        assertEquals(at, t.cleaningStartedAt)
        assertEquals(at, t.readyAt)
        assertEquals(deadline, t.deadlineAtReady)
        assertEquals("HK0001", t.assigneeCode)

        t.overrideStatus(TurnoverStatus.DIRTY, at.plusSeconds(60), null)
        assertEquals(TurnoverStatus.DIRTY, t.status)
        assertNull(t.cleaningStartedAt)
        assertNull(t.readyAt)
        assertNull(t.deadlineAtReady)
        assertEquals("HK0001", t.assigneeCode)

        t.overrideStatus(TurnoverStatus.WAITING_CHECKOUT, at.plusSeconds(120), null)
        assertNull(t.checkedOutAt)
    }

    @Test
    fun `같은 상태로 바꾸거나 담당 없이 청소 중으로 바꿀 수 없다`() {
        val t = turnover()
        assertFailsWith<DomainRuleViolation> { t.overrideStatus(TurnoverStatus.WAITING_CHECKOUT, t0, null) }
        assertFailsWith<DomainRuleViolation> { t.overrideStatus(TurnoverStatus.CLEANING, t0, null) }
        t.overrideStatus(TurnoverStatus.CLEANING, t0, "HK0002")
        assertEquals(t0, t.cleaningStartedAt)
    }
}
