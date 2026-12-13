package com.handys.turnover.doorlock

import com.handys.turnover.access.Allow
import com.handys.turnover.access.Role
import com.handys.turnover.common.NotFound
import com.handys.turnover.property.domain.RoomRepository
import com.handys.turnover.turnover.application.TurnoverCommandService
import com.handys.turnover.turnover.domain.EventSource
import com.handys.turnover.turnover.domain.TurnoverAction
import com.handys.turnover.turnover.domain.TurnoverRepository
import com.handys.turnover.turnover.domain.TurnoverStatus
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.tags.Tag
import jakarta.validation.Valid
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Size
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.time.Clock
import java.time.Duration

enum class DoorEventKind {
    GUEST_EXIT,

    STAFF_ENTER,

    STAFF_EXIT,
}

data class DoorEvent(
    @field:NotNull val roomId: Long?,
    @field:NotNull val kind: DoorEventKind?,

    @field:Size(max = 50) val staffName: String? = null,
)

data class DoorEventResult(val applied: String?, val ignored: String?)

@Service
class DoorLockService(
    private val turnovers: TurnoverRepository,
    private val rooms: RoomRepository,
    private val commands: TurnoverCommandService,
    private val clock: Clock,
) {
    @Transactional
    fun handle(e: DoorEvent): DoorEventResult {
        val room = rooms.findById(e.roomId!!).orElseThrow { NotFound("객실 ${e.roomId} 없음") }
        val t = turnovers.findByPropertyId(room.propertyId)
            .filter { it.roomId == room.id && it.status != TurnoverStatus.READY }
            .minByOrNull { it.businessDate }
            ?: return DoorEventResult(null, "진행 중인 객실 준비가 없습니다")
        val staff = e.staffName?.trim().orEmpty()

        val action = when (e.kind!!) {
            DoorEventKind.GUEST_EXIT -> TurnoverAction.CHECK_OUT.takeIf { t.status == TurnoverStatus.WAITING_CHECKOUT }
            DoorEventKind.STAFF_ENTER -> TurnoverAction.START_CLEANING.takeIf { t.status == TurnoverStatus.DIRTY }
            DoorEventKind.STAFF_EXIT -> {
                if (t.status != TurnoverStatus.CLEANING) {
                    null
                } else {
                    val worked = Duration.between(t.cleaningStartedAt, clock.instant()).toMinutes()
                    val needed = room.roomType.defaultCleanMinutes / 2
                    if (worked < needed) return DoorEventResult(null, "${worked}분 만에 나가 청소 완료로 보지 않았습니다 (기준 ${needed}분)")
                    TurnoverAction.FINISH_CLEANING
                }
            }
        } ?: return DoorEventResult(null, "지금 상태(${t.status.label})에서는 바꿀 것이 없습니다")

        val actor = if (e.kind == DoorEventKind.GUEST_EXIT) "도어락" else staff.ifBlank { "도어락" }
        commands.transition(t.id, action, actor, null, EventSource.DOORLOCK)
        return DoorEventResult(action.name, null)
    }
}

@Tag(name = "도어락", description = "출입 기록으로 현장 상태를 자동으로 바꾼다")
@RestController
@RequestMapping("/api/doorlock")
class DoorLockController(private val service: DoorLockService) {
    @Operation(summary = "출입 기록 수신", description = "게스트 퇴실 → 퇴실 확인, 직원 입실 → 청소 시작, 직원 퇴실(기준 시간의 절반 이상) → 청소 완료")
    @Allow(Role.SYSTEM, Role.ADMIN)
    @PostMapping("/events")
    fun receive(@Valid @RequestBody e: DoorEvent): DoorEventResult = service.handle(e)
}
