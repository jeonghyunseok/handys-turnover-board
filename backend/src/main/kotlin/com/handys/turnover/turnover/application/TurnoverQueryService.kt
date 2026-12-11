package com.handys.turnover.turnover.application

import com.handys.turnover.common.NotFound
import com.handys.turnover.property.domain.PropertyRepository
import com.handys.turnover.turnover.domain.RiskCalculator
import com.handys.turnover.turnover.domain.RiskLevel
import com.handys.turnover.turnover.domain.TurnoverEventRepository
import com.handys.turnover.turnover.domain.TurnoverRepository
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.time.Instant
import java.time.LocalDate

data class BoardSummary(
    val total: Int,
    val ready: Int,
    val inProgress: Int,
    val byLevel: Map<String, Int>,
    /** 지금 사람이 봐야 하는 방 수 (주의 + 개입 필요 + 위반) */
    val attention: Int,
    val unassigned: Int,
    val checkoutOverdue: Int,
)

data class BoardView(
    val propertyId: Long,
    val propertyName: String,
    val date: LocalDate,
    val now: Instant,
    val summary: BoardSummary,
    /** 예외 큐: 위험 등급이 주의 이상인 턴오버만, 급한 순 */
    val exceptions: List<TurnoverView>,
    /** 전체 턴오버, 급한 순 */
    val turnovers: List<TurnoverView>,
)

data class EventView(
    val id: Long,
    val type: String,
    val action: String?,
    val fromStatus: String?,
    val toStatus: String?,
    val actor: String,
    val message: String?,
    val occurredAt: Instant,
)

@Service
@Transactional(readOnly = true)
class TurnoverQueryService(
    private val propertyRepository: PropertyRepository,
    private val turnoverRepository: TurnoverRepository,
    private val eventRepository: TurnoverEventRepository,
    private val assembler: TurnoverAssembler,
    private val clock: Clock,
) {
    fun today(propertyId: Long): LocalDate {
        val property = propertyRepository.findById(propertyId).orElseThrow { NotFound("지점 $propertyId 없음") }
        return LocalDate.ofInstant(clock.instant(), property.zoneId)
    }

    fun board(propertyId: Long, date: LocalDate?): BoardView {
        val property = propertyRepository.findById(propertyId).orElseThrow { NotFound("지점 $propertyId 없음") }
        val now = clock.instant()
        val day = date ?: LocalDate.ofInstant(now, property.zoneId)

        val contexts = assembler
            .assemble(propertyId, turnoverRepository.findByPropertyIdAndBusinessDate(propertyId, day), now)
            .sortedWith(compareBy(RiskCalculator.BOARD_ORDER) { it.risk })
        val views = contexts.map { it.toView() }

        val summary = BoardSummary(
            total = contexts.size,
            ready = contexts.count { it.risk.level == RiskLevel.READY },
            inProgress = contexts.count { it.risk.level != RiskLevel.READY },
            byLevel = RiskLevel.entries.associate { level -> level.name to contexts.count { it.risk.level == level } },
            attention = contexts.count { it.risk.level.needsAttention },
            unassigned = contexts.count { it.turnover.assignee == null && it.risk.level != RiskLevel.READY },
            checkoutOverdue = contexts.count { it.risk.checkoutOverdue },
        )
        return BoardView(
            propertyId = property.id,
            propertyName = property.name,
            date = day,
            now = now,
            summary = summary,
            exceptions = views.filter { RiskLevel.valueOf(it.risk.level).needsAttention },
            turnovers = views,
        )
    }

    /** 하우스키퍼 모바일 뷰: 내 담당 + 미배정, 급한 순. 완료된 방은 맨 아래. */
    fun tasksFor(propertyId: Long, assignee: String, date: LocalDate?): List<TurnoverView> =
        board(propertyId, date).turnovers.filter { it.assignee == assignee || it.assignee == null }

    fun detail(turnoverId: Long): TurnoverView {
        val t = turnoverRepository.findById(turnoverId).orElseThrow { NotFound("턴오버 $turnoverId 없음") }
        return assembler.assembleOne(t, clock.instant()).toView()
    }

    fun events(turnoverId: Long): List<EventView> =
        eventRepository.findByTurnoverIdOrderByOccurredAtAscIdAsc(turnoverId).map {
            EventView(it.id, it.type.name, it.action?.name, it.fromStatus?.name, it.toStatus?.name, it.actor, it.message, it.occurredAt)
        }
}
