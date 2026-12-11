package com.handys.turnover.turnover.domain

import com.handys.turnover.common.DomainRuleViolation
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.EnumSource
import java.time.Instant
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertNull
import kotlin.test.assertTrue

class TurnoverStateMachineTest {
    private val t0 = Instant.parse("2026-12-14T02:00:00Z")
    private fun turnover() = Turnover(propertyId = 1, roomId = 1, outboundReservationId = 1, businessDate = java.time.LocalDate.of(2026, 12, 14))
    private fun Turnover.run(vararg actions: TurnoverAction): Turnover = apply {
        actions.forEachIndexed { i, a -> apply(a, t0.plusSeconds(60L * (i + 1)), note = "사유") }
    }

    @Test
    fun `정상 흐름 - 퇴실부터 입실 가능까지 각 시각이 기록된다`() {
        val t = turnover()
        val deadline = t0.plusSeconds(3600)
        t.apply(TurnoverAction.CHECK_OUT, t0.plusSeconds(60))
        t.apply(TurnoverAction.START_CLEANING, t0.plusSeconds(120))
        t.apply(TurnoverAction.FINISH_CLEANING, t0.plusSeconds(180))
        val result = t.apply(TurnoverAction.PASS_INSPECTION, t0.plusSeconds(240), deadline = deadline)

        assertEquals(TurnoverStatus.INSPECTING, result.from)
        assertEquals(TurnoverStatus.READY, t.status)
        assertEquals(t0.plusSeconds(60), t.checkedOutAt)
        assertEquals(t0.plusSeconds(120), t.cleaningStartedAt)
        assertEquals(t0.plusSeconds(180), t.cleaningFinishedAt)
        assertEquals(t0.plusSeconds(240), t.readyAt)
        assertEquals(deadline, t.deadlineAtReady)
    }

    @Test
    fun `청소 없이 입실 가능으로 바로 갈 수 없다`() {
        val t = turnover().run(TurnoverAction.CHECK_OUT)
        val e = assertFailsWith<DomainRuleViolation> { t.apply(TurnoverAction.PASS_INSPECTION, t0) }
        assertTrue(e.message!!.contains("청소 시작"), "가능한 작업을 안내해야 한다: ${e.message}")
        assertEquals(TurnoverStatus.DIRTY, t.status)
    }

    @Test
    fun `퇴실 확인 전에는 청소를 시작할 수 없다`() {
        assertFailsWith<DomainRuleViolation> { turnover().apply(TurnoverAction.START_CLEANING, t0) }
    }

    @ParameterizedTest
    @EnumSource(TurnoverAction::class)
    fun `READY 이후에는 어떤 전이도 허용하지 않는다`(action: TurnoverAction) {
        val t = turnover().run(TurnoverAction.CHECK_OUT, TurnoverAction.START_CLEANING, TurnoverAction.FINISH_CLEANING, TurnoverAction.PASS_INSPECTION)
        assertFailsWith<DomainRuleViolation> { t.apply(action, t0, note = "x") }
    }

    @Test
    fun `점검 반려 시 재청소 대상으로 돌아가고 청소 시각이 초기화된다`() {
        val t = turnover().run(TurnoverAction.CHECK_OUT, TurnoverAction.START_CLEANING, TurnoverAction.FINISH_CLEANING, TurnoverAction.REJECT_INSPECTION)
        assertEquals(TurnoverStatus.DIRTY, t.status)
        assertEquals(1, t.inspectionRejectCount)
        assertNull(t.cleaningStartedAt)
        assertNull(t.cleaningFinishedAt)
    }

    @Test
    fun `이슈 보고에는 사유가 필수`() {
        val t = turnover().run(TurnoverAction.CHECK_OUT)
        assertFailsWith<DomainRuleViolation> { t.apply(TurnoverAction.REPORT_ISSUE, t0, note = " ") }
    }

    @Test
    fun `이슈 해결 후에는 처음부터 다시 청소한다`() {
        val t = turnover().run(TurnoverAction.CHECK_OUT, TurnoverAction.START_CLEANING)
        t.apply(TurnoverAction.REPORT_ISSUE, t0.plusSeconds(600), note = "욕실 배수구 막힘")
        assertEquals(TurnoverStatus.BLOCKED, t.status)
        assertEquals("욕실 배수구 막힘", t.blockedReason)

        t.apply(TurnoverAction.RESOLVE_ISSUE, t0.plusSeconds(1200))
        assertEquals(TurnoverStatus.DIRTY, t.status)
        assertNull(t.blockedReason)
        assertNull(t.cleaningStartedAt)
    }

    @Test
    fun `위험 최초 시각은 한 번만 기록된다`() {
        val t = turnover()
        assertTrue(t.recordRisk(RiskLevel.AT_RISK, t0).becameAtRisk)
        val second = t.recordRisk(RiskLevel.CRITICAL, t0.plusSeconds(60))
        assertEquals(false, second.becameAtRisk)
        assertTrue(second.becameCritical)
        assertEquals(t0, t.firstAtRiskAt)
        assertEquals(t0.plusSeconds(60), t.firstCriticalAt)
        assertEquals(false, t.recordRisk(RiskLevel.BREACHED, t0.plusSeconds(120)).becameCritical)
    }

    @Test
    fun `상태별 가능한 작업 목록`() {
        assertEquals(listOf(TurnoverAction.CHECK_OUT), TurnoverAction.availableFor(TurnoverStatus.WAITING_CHECKOUT))
        assertEquals(
            listOf(TurnoverAction.PASS_INSPECTION, TurnoverAction.REJECT_INSPECTION, TurnoverAction.REPORT_ISSUE),
            TurnoverAction.availableFor(TurnoverStatus.INSPECTING),
        )
        assertTrue(TurnoverAction.availableFor(TurnoverStatus.READY).isEmpty())
    }
}
