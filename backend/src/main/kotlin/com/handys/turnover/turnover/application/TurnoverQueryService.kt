package com.handys.turnover.turnover.application

import com.handys.turnover.common.NotFound
import com.handys.turnover.property.domain.PropertyRepository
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
    /** 계획에 쓴 하우스키퍼 수 */
    val staff: Int,
    /** 현재 인력으로 마감을 넘길 것으로 예상되는 방 */
    val projectedLate: Int,
    /** 그중 인력을 늘려도 못 구하는 방 (객실 변경·게스트 안내 대상) */
    val unsalvageable: Int,
    /** 예상 지각을 없애려면 필요한 추가 인력 (5명 넘게 필요하면 null) */
    val extraStaffNeeded: Int?,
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
    private val planning: TurnoverPlanningService,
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

        val planned = planning.planDay(propertyId, day, now)
        val contexts = planned.byRisk()
        val views = contexts.map { it.toView() }

        val summary = BoardSummary(
            total = contexts.size,
            ready = contexts.count { it.risk.level == RiskLevel.READY },
            inProgress = contexts.count { it.risk.level != RiskLevel.READY },
            byLevel = RiskLevel.entries.associate { level -> level.name to contexts.count { it.risk.level == level } },
            attention = contexts.count { it.risk.level.needsAttention },
            unassigned = contexts.count { it.turnover.assignee == null && it.risk.level != RiskLevel.READY },
            checkoutOverdue = contexts.count { it.risk.checkoutOverdue },
            staff = planned.plan.staff,
            projectedLate = planned.plan.projectedLate,
            unsalvageable = planned.plan.unsalvageable,
            extraStaffNeeded = planned.plan.extraStaffNeeded,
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

    /** 하우스키퍼 모바일 뷰: 내 담당 + 미배정을 작업 순번대로. 진행 중인 내 방이 맨 위, 완료는 맨 아래. */
    fun tasksFor(propertyId: Long, assignee: String, date: LocalDate?): List<TurnoverView> {
        val property = propertyRepository.findById(propertyId).orElseThrow { NotFound("지점 $propertyId 없음") }
        val now = clock.instant()
        val day = date ?: LocalDate.ofInstant(now, property.zoneId)
        return planning.planDay(propertyId, day, now).byPriority()
            .filter { it.turnover.assignee == assignee || it.turnover.assignee == null }
            .sortedBy { if (it.turnover.assignee == assignee && it.plan.priority == null && it.risk.level != RiskLevel.READY) 0 else 1 }
            .map { it.toView() }
    }

    fun detail(turnoverId: Long): TurnoverView {
        val t = turnoverRepository.findById(turnoverId).orElseThrow { NotFound("턴오버 $turnoverId 없음") }
        return planning.planFor(t, clock.instant()).toView()
    }

    fun events(turnoverId: Long): List<EventView> =
        eventRepository.findByTurnoverIdOrderByOccurredAtAscIdAsc(turnoverId).map {
            EventView(it.id, it.type.name, it.action?.name, it.fromStatus?.name, it.toStatus?.name, it.actor, it.message, it.occurredAt)
        }
}
