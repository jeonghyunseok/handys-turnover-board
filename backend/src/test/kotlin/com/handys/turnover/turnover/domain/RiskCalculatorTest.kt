package com.handys.turnover.turnover.domain

import com.handys.turnover.property.domain.RoomType
import org.junit.jupiter.api.DisplayName
import org.junit.jupiter.api.Nested
import org.junit.jupiter.api.Test
import java.time.Duration
import java.time.Instant
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

class RiskCalculatorTest {
    private val calculator = RiskCalculator(SlaPolicy())

    private fun at(hhmm: String): Instant = Instant.parse("2026-12-14T${hhmm}:00Z")

    private fun input(
        status: TurnoverStatus = TurnoverStatus.WAITING_CHECKOUT,
        roomType: RoomType = RoomType.STUDIO,
        checkout: String = "11:00",
        checkedOutAt: String? = null,
        cleaningStartedAt: String? = null,
        readyAt: String? = null,
        inboundCheckIn: String? = "15:00",
    ) = RiskInput(
        status = status,
        roomType = roomType,
        scheduledCheckoutAt = at(checkout),
        checkedOutAt = checkedOutAt?.let(::at),
        cleaningStartedAt = cleaningStartedAt?.let(::at),
        readyAt = readyAt?.let(::at),
        inboundCheckInAt = inboundCheckIn?.let(::at),
    )

    @Nested
    @DisplayName("deadline 과 slack")
    inner class DeadlineAndSlack {
        @Test
        fun `deadline 은 다음 체크인에서 안전 마진을 뺀 시각`() {
            val a = calculator.assess(input(), at("09:00"))
            assertEquals(at("14:45"), a.deadline)
        }

        @Test
        fun `퇴실 전에는 예정 체크아웃 시각부터 작업 가능으로 본다`() {
            val a = calculator.assess(input(), at("09:00"))
            assertEquals(at("11:00"), a.workableFrom)
            assertEquals(at("11:40"), a.projectedReadyAt)
            assertEquals(Duration.ofMinutes(185), a.slack)
            assertEquals(RiskLevel.ON_TRACK, a.level)
        }

        @Test
        fun `후속 예약이 없으면 deadline 없음`() {
            val a = calculator.assess(input(inboundCheckIn = null), at("09:00"))
            assertNull(a.deadline)
            assertNull(a.slack)
            assertEquals(RiskLevel.NO_DEADLINE, a.level)
        }
    }

    @Nested
    @DisplayName("위험 등급")
    inner class Levels {
        @Test
        fun `slack 이 60분 이하이면 빠듯함`() {
            val a = calculator.assess(input(status = TurnoverStatus.DIRTY, checkedOutAt = "11:00"), at("13:10"))
            assertEquals(Duration.ofMinutes(55), a.slack)
            assertEquals(RiskLevel.AT_RISK, a.level)
        }

        @Test
        fun `slack 경계값 60분은 빠듯함, 61분은 여유`() {
            val sixty = calculator.assess(input(status = TurnoverStatus.DIRTY, checkedOutAt = "11:00"), at("13:05"))
            val sixtyOne = calculator.assess(input(status = TurnoverStatus.DIRTY, checkedOutAt = "11:00"), at("13:04"))
            assertEquals(RiskLevel.AT_RISK, sixty.level)
            assertEquals(RiskLevel.ON_TRACK, sixtyOne.level)
        }

        @Test
        fun `지금 시작해도 늦으면 늦음`() {
            val a = calculator.assess(input(status = TurnoverStatus.DIRTY, checkedOutAt = "11:00"), at("14:10"))
            assertEquals(Duration.ofMinutes(-5), a.slack)
            assertEquals(RiskLevel.CRITICAL, a.level)
        }

        @Test
        fun `마감이 지났는데 준비 안 됐으면 마감 지남`() {
            val a = calculator.assess(input(status = TurnoverStatus.CLEANING, checkedOutAt = "11:00", cleaningStartedAt = "14:20"), at("14:45"))
            assertEquals(RiskLevel.BREACHED, a.level)
        }
    }

    @Nested
    @DisplayName("상태별 남은 작업량")
    inner class RemainingWork {
        @Test
        fun `청소 중이면 경과 시간만큼 줄어든다`() {
            val a = calculator.assess(input(status = TurnoverStatus.CLEANING, checkedOutAt = "11:00", cleaningStartedAt = "11:10"), at("11:30"))
            assertEquals(Duration.ofMinutes(20), a.remainingWork)
        }

        @Test
        fun `표준 시간을 넘겨도 최소 잔여 5분은 남긴다`() {
            val a = calculator.assess(input(status = TurnoverStatus.CLEANING, checkedOutAt = "11:00", cleaningStartedAt = "11:00"), at("12:30"))
            assertEquals(Duration.ofMinutes(5), a.remainingWork)
        }

        @Test
        fun `객실 타입별 표준 소요가 다르다`() {
            val penthouse = calculator.assess(input(roomType = RoomType.PENTHOUSE), at("09:00"))
            assertEquals(Duration.ofMinutes(120), penthouse.remainingWork)
        }

        @Test
        fun `정책으로 청소 표준 시간을 덮어쓸 수 있다`() {
            val custom = RiskCalculator(SlaPolicy(cleanMinutes = mapOf(RoomType.STUDIO to 30L)))
            assertEquals(Duration.ofMinutes(30), custom.assess(input(), at("09:00")).remainingWork)
        }
    }

    @Nested
    @DisplayName("예약 변경 반영")
    inner class ScheduleChanges {
        @Test
        fun `레이트 체크아웃 - 예정 시각이 지나도 퇴실 확인이 없으면 지연으로 표시하고 지금부터 계산한다`() {
            val a = calculator.assess(input(), at("12:30"))
            assertTrue(a.checkoutOverdue)
            assertEquals(at("12:30"), a.workableFrom)
            assertEquals(Duration.ofMinutes(95), a.slack)
        }

        @Test
        fun `얼리 체크인 - 다음 체크인이 당겨지면 같은 상태라도 위험해진다`() {
            val normal = calculator.assess(input(status = TurnoverStatus.DIRTY, checkedOutAt = "11:00"), at("11:30"))
            val early = calculator.assess(input(status = TurnoverStatus.DIRTY, checkedOutAt = "11:00", inboundCheckIn = "12:20"), at("11:30"))
            assertEquals(RiskLevel.ON_TRACK, normal.level)
            assertEquals(RiskLevel.CRITICAL, early.level)
        }
    }

    @Nested
    @DisplayName("READY")
    inner class Ready {
        @Test
        fun `마감 전에 준비되면 여유시간이 양수`() {
            val a = calculator.assess(input(status = TurnoverStatus.READY, readyAt = "13:00"), at("16:00"))
            assertEquals(RiskLevel.READY, a.level)
            assertEquals(Duration.ofMinutes(105), a.slack)
        }

        @Test
        fun `마감 후에 준비되면 여유시간이 음수`() {
            val a = calculator.assess(input(status = TurnoverStatus.READY, readyAt = "14:50"), at("16:00"))
            assertTrue(a.slack!!.isNegative)
        }
    }

    @Test
    fun `보드 정렬 - 위험 등급 우선, 같은 등급이면 slack 이 작은 방이 위`() {
        val now = at("13:00")
        val tight = calculator.assess(input(status = TurnoverStatus.DIRTY, checkedOutAt = "11:00", inboundCheckIn = "14:30"), now)
        val loose = calculator.assess(input(status = TurnoverStatus.DIRTY, checkedOutAt = "11:00", inboundCheckIn = "15:00"), now)
        val breached = calculator.assess(input(status = TurnoverStatus.DIRTY, checkedOutAt = "11:00", inboundCheckIn = "13:10"), now)
        val ready = calculator.assess(input(status = TurnoverStatus.READY, readyAt = "12:00"), now)
        val noNext = calculator.assess(input(status = TurnoverStatus.DIRTY, checkedOutAt = "11:00", inboundCheckIn = null), now)

        val sorted = listOf(ready, loose, noNext, tight, breached).sortedWith(RiskCalculator.BOARD_ORDER)
        assertEquals(listOf(breached, tight, loose, noNext, ready), sorted)
    }
}
