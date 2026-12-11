package com.handys.turnover.turnover.application

import com.handys.turnover.turnover.domain.RiskLevel
import com.handys.turnover.turnover.domain.TurnoverEvent
import com.handys.turnover.turnover.domain.TurnoverEventRepository
import com.handys.turnover.turnover.domain.TurnoverEventType
import com.handys.turnover.turnover.domain.TurnoverRepository
import com.handys.turnover.turnover.domain.TurnoverStatus
import org.slf4j.LoggerFactory
import org.springframework.context.ApplicationEventPublisher
import org.springframework.context.event.EventListener
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.stereotype.Component
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter

/** 턴오버가 처음으로 개입 필요(CRITICAL/BREACHED) 상태가 됐을 때 발행. 알림톡·슬랙 연동 지점. */
data class TurnoverBecameCritical(
    val turnoverId: Long,
    val propertyId: Long,
    val roomNumber: String,
    val level: RiskLevel,
    val deadline: Instant?,
    val projectedReadyAt: Instant,
)

/**
 * 진행 중인 턴오버의 위험도를 주기적으로 평가해, 최초 경보 시각을 기록하고 이력에 경보를 남긴다.
 * 화면을 보고 있지 않아도 "위험해진 순간"이 기록되므로 조기 경보 리드타임을 측정할 수 있다.
 */
@Component
class RiskMonitor(
    private val turnoverRepository: TurnoverRepository,
    private val eventRepository: TurnoverEventRepository,
    private val planning: TurnoverPlanningService,
    private val publisher: ApplicationEventPublisher,
    private val clock: Clock,
) {
    private val time = DateTimeFormatter.ofPattern("HH:mm").withZone(ZoneId.of("Asia/Seoul"))

    @Scheduled(fixedDelayString = "\${turnover.monitor.interval:PT30S}")
    fun scheduled() {
        evaluate()
    }

    /** @return 이번 평가에서 새로 경보가 올라간 턴오버 수 */
    @Transactional
    fun evaluate(): Int {
        val now = clock.instant()
        val today = LocalDate.ofInstant(now, ZoneId.of("Asia/Seoul"))
        val active = turnoverRepository.findByBusinessDateBetweenAndStatusNot(today.minusDays(1), today.plusDays(1), TurnoverStatus.READY)
        var raised = 0

        // 인력 경합은 같은 지점·같은 영업일 안에서만 생기므로 그 단위로 계획한다
        active.map { it.propertyId to it.businessDate }.distinct().forEach { (propertyId, date) ->
            planning.planDay(propertyId, date, now).contexts.filter { it.risk.level != RiskLevel.READY }.forEach { ctx ->
                val change = ctx.turnover.recordRisk(ctx.risk.level, now)
                val message = when {
                    change.becameCritical -> "경보[${ctx.risk.level.label}] 예상 완료 ${time.format(ctx.risk.projectedReadyAt)}, 마감 ${ctx.risk.deadline?.let(time::format) ?: "-"}"
                    change.becameAtRisk -> "경보[주의] 여유 ${ctx.risk.slack?.toMinutes() ?: "-"}분 (마감 ${ctx.risk.deadline?.let(time::format) ?: "-"})"
                    else -> null
                }
                if (message != null) {
                    raised++
                    eventRepository.save(
                        TurnoverEvent(
                            turnoverId = ctx.turnover.id,
                            type = TurnoverEventType.ALERT,
                            actor = "risk-monitor",
                            message = message,
                            occurredAt = now,
                        ),
                    )
                }
                if (change.becameCritical) {
                    publisher.publishEvent(
                        TurnoverBecameCritical(ctx.turnover.id, propertyId, ctx.room.number, ctx.risk.level, ctx.risk.deadline, ctx.risk.projectedReadyAt),
                    )
                }
            }
        }
        return raised
    }
}

/** 알림 채널 어댑터 자리. 과제 범위에서는 로그로 대신한다. */
@Component
class CriticalTurnoverNotifier {
    private val log = LoggerFactory.getLogger(javaClass)

    @EventListener
    fun on(event: TurnoverBecameCritical) {
        log.warn("[ALERT] room={} level={} deadline={} projectedReady={}", event.roomNumber, event.level, event.deadline, event.projectedReadyAt)
    }
}
