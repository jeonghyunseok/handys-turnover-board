package com.handys.turnover.doorlock

import com.handys.turnover.access.Allow
import com.handys.turnover.access.Role
import com.handys.turnover.common.NotFound
import com.handys.turnover.property.domain.HousekeeperRepository
import com.handys.turnover.property.domain.RoomRepository
import com.handys.turnover.reservation.domain.ReservationRepository
import com.handys.turnover.turnover.application.TurnoverCommandService
import com.handys.turnover.turnover.domain.EventSource
import com.handys.turnover.turnover.domain.Turnover
import com.handys.turnover.turnover.domain.TurnoverAction
import com.handys.turnover.turnover.domain.TurnoverEvent
import com.handys.turnover.turnover.domain.TurnoverEventRepository
import com.handys.turnover.turnover.domain.TurnoverEventType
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
import java.time.ZoneId
import java.time.format.DateTimeFormatter

enum class DoorEventKind {
    GUEST_EXIT,

    STAFF_ENTER,

    STAFF_EXIT,
}

data class DoorEvent(
    @field:NotNull val roomId: Long?,
    @field:NotNull val kind: DoorEventKind?,

    @field:Size(max = 20) val staffCode: String? = null,
)

data class DoorEventResult(val applied: String?, val ignored: String?)

@Service
class DoorLockService(
    private val turnovers: TurnoverRepository,
    private val rooms: RoomRepository,
    private val commands: TurnoverCommandService,
    private val reservations: ReservationRepository,
    private val housekeepers: HousekeeperRepository,
    private val events: TurnoverEventRepository,
    private val clock: Clock,
) {
    @Transactional
    fun handle(e: DoorEvent): DoorEventResult {
        val room = rooms.findById(e.roomId!!).orElseThrow { NotFound("객실 ${e.roomId} 없음") }
        val roomTurnovers = turnovers.findByPropertyId(room.propertyId).filter { it.roomId == room.id }
        val now = clock.instant()
        val reopenable = roomTurnovers.filter {
            it.status == TurnoverStatus.READY && it.readyAt != null && Duration.between(it.readyAt, now) <= REOPEN_WINDOW
        }
        val t = reopenable.maxByOrNull { it.readyAt!! }?.takeIf { e.kind == DoorEventKind.STAFF_ENTER }
            ?: roomTurnovers.filter { it.status != TurnoverStatus.READY }.minByOrNull { it.businessDate }
            ?: return DoorEventResult(null, "진행 중 객실 준비 없음")
        val staff = e.staffCode?.trim()?.uppercase().orEmpty()

        val action = when (e.kind!!) {
            DoorEventKind.GUEST_EXIT -> TurnoverAction.CHECK_OUT.takeIf { t.status == TurnoverStatus.WAITING_CHECKOUT }
            DoorEventKind.STAFF_ENTER -> {
                if (housekeepers.findByPropertyIdAndCodeAndActiveTrue(t.propertyId, staff) == null) {
                    return alert(t, staff, now, "미등록 직원 코드 입실")
                }
                when (t.status) {
                    TurnoverStatus.DIRTY -> TurnoverAction.START_CLEANING
                    TurnoverStatus.READY -> TurnoverAction.REOPEN
                    TurnoverStatus.WAITING_CHECKOUT -> {
                        val due = reservations.findById(t.outboundReservationId).orElseThrow().checkOutAt
                        if (now.isBefore(due.plus(IMPLIED_CHECKOUT_GRACE))) return alert(t, staff, now, "게스트 퇴실 기록 없음, 퇴실 예정 ${HHMM.format(due)} 직후 직원 입실")
                        commands.transition(t.id, TurnoverAction.CHECK_OUT, "도어락", null, EventSource.DOORLOCK, "게스트 퇴실 기록 없음, 직원 입실로 퇴실 처리")
                        TurnoverAction.START_CLEANING
                    }
                    TurnoverStatus.CLEANING -> null
                }
            }
            DoorEventKind.STAFF_EXIT -> {
                if (t.status != TurnoverStatus.CLEANING) {
                    null
                } else {
                    val starter = t.assigneeCode
                    if (starter != null && staff.isNotBlank() && starter != staff) {
                        return alert(t, staff, now, "청소자(${nameOf(starter)}) 아닌 직원 퇴실, 완료 제외")
                    }
                    val worked = Duration.between(t.cleaningStartedAt, now).toMinutes()
                    val needed = room.roomType.defaultCleanMinutes / 2
                    if (worked < needed) return DoorEventResult(null, "체류 ${worked}분, 기준 ${needed}분 미달로 완료 제외")
                    TurnoverAction.FINISH_CLEANING
                }
            }
        } ?: return DoorEventResult(null, "현재 상태(${t.status.label}) 변경 없음")

        val actor = if (e.kind == DoorEventKind.GUEST_EXIT) "도어락" else staff.ifBlank { "도어락" }
        val note = t.assigneeCode?.takeIf { action == TurnoverAction.START_CLEANING && it != staff }?.let { "배정 외 입실 (배정: ${nameOf(it)})" }
        commands.transition(t.id, action, actor, null, EventSource.DOORLOCK, note)
        return DoorEventResult(action.name, null)
    }

    private fun nameOf(code: String): String = housekeepers.findByCode(code)?.name ?: code

    private fun alert(t: Turnover, staff: String, now: java.time.Instant, note: String): DoorEventResult {
        val shown = housekeepers.findByCode(staff)?.name ?: staff.ifBlank { "도어락" }
        events.save(TurnoverEvent(t.id, TurnoverEventType.DOOR_ALERT, t.status, t.status, shown, now, EventSource.DOORLOCK, note))
        return DoorEventResult(null, note)
    }

    companion object {
        val REOPEN_WINDOW: Duration = Turnover.REOPEN_WINDOW
        val IMPLIED_CHECKOUT_GRACE: Duration = Duration.ofMinutes(30)
        private val HHMM = DateTimeFormatter.ofPattern("HH:mm").withZone(ZoneId.of("Asia/Seoul"))
    }
}

@Tag(name = "도어락", description = "출입 기록으로 현장 상태를 자동으로 바꾼다")
@RestController
@RequestMapping("/api/doorlock")
class DoorLockController(private val service: DoorLockService) {
    @Operation(summary = "출입 기록 수신", description = "게스트 퇴실 → 퇴실 확인, 직원 입실 → 청소 시작, 직원 퇴실(기준 시간의 절반 이상) → 청소 완료, 완료 20분 안에 직원 재입실 → 청소 재개")
    @Allow(Role.SYSTEM, Role.ADMIN)
    @PostMapping("/events")
    fun receive(@Valid @RequestBody e: DoorEvent): DoorEventResult = service.handle(e)
}
