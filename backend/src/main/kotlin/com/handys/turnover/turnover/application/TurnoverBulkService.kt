package com.handys.turnover.turnover.application

import com.handys.turnover.common.BadRequest
import com.handys.turnover.common.DomainRuleViolation
import com.handys.turnover.common.NotFound
import com.handys.turnover.property.domain.RoomRepository
import com.handys.turnover.turnover.domain.TurnoverAction
import com.handys.turnover.turnover.domain.TurnoverRepository
import com.handys.turnover.turnover.domain.TurnoverStatus
import org.springframework.orm.ObjectOptimisticLockingFailureException
import org.springframework.stereotype.Service

data class BulkFailure(val id: Long, val roomNumber: String?, val message: String)
data class BulkResult(val done: List<Long>, val failed: List<BulkFailure>)

@Service
class TurnoverBulkService(
    private val commands: TurnoverCommandService,
    private val turnovers: TurnoverRepository,
    private val rooms: RoomRepository,
) {
    fun setStatus(ids: List<Long>, target: TurnoverStatus, staffCode: String?, reason: String, actor: String): BulkResult =
        each(ids) { id -> commands.setStatus(id, target, staffCode, reason, actor, null) }

    fun advance(ids: List<Long>, action: TurnoverAction, staffCode: String): BulkResult {
        if (action !in HOUSEKEEPER_ACTIONS) throw BadRequest("일괄 처리할 수 없는 작업: ${action.label}")
        return each(ids) { id ->
            val t = turnovers.findById(id).orElseThrow { BadRequest("객실 준비 $id 없음") }
            if (t.assigneeCode != null && t.assigneeCode != staffCode) throw BadRequest("다른 하우스키퍼 담당 객실")
            if (action == TurnoverAction.FINISH_CLEANING && t.status == TurnoverStatus.DIRTY) {
                commands.transition(id, TurnoverAction.START_CLEANING, staffCode, null, note = NOTE)
            }
            commands.transition(id, action, staffCode, null, note = NOTE)
        }
    }

    private fun each(ids: List<Long>, op: (Long) -> Unit): BulkResult {
        val done = mutableListOf<Long>()
        val failed = mutableListOf<BulkFailure>()
        ids.distinct().forEach { id ->
            runCatching { op(id) }
                .onSuccess { done += id }
                .onFailure { e -> failed += BulkFailure(id, roomNumber(id), reason(e)) }
        }
        return BulkResult(done, failed)
    }

    private fun reason(e: Throwable): String = when (e) {
        is DomainRuleViolation, is BadRequest, is NotFound -> e.message ?: "처리 실패"
        is ObjectOptimisticLockingFailureException -> "다른 사람이 먼저 바꿈"
        else -> "처리 실패"
    }

    private fun roomNumber(id: Long): String? =
        turnovers.findById(id).flatMap { rooms.findById(it.roomId) }.map { it.number }.orElse(null)

    companion object {
        private const val NOTE = "일괄 처리"
        private val HOUSEKEEPER_ACTIONS = setOf(TurnoverAction.START_CLEANING, TurnoverAction.FINISH_CLEANING, TurnoverAction.REOPEN)
    }
}
