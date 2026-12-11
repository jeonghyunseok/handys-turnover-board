package com.handys.turnover.api

import com.handys.turnover.common.NotFound
import com.handys.turnover.common.stripControlChars
import com.handys.turnover.property.domain.HousekeeperRepository
import com.handys.turnover.property.domain.PropertyRepository
import com.handys.turnover.property.domain.RoomRepository
import com.handys.turnover.reservation.application.ImportResult
import com.handys.turnover.reservation.application.ReservationImportRow
import com.handys.turnover.reservation.application.ReservationService
import com.handys.turnover.reservation.application.ScheduleImpact
import com.handys.turnover.turnover.application.BoardView
import com.handys.turnover.turnover.application.EventView
import com.handys.turnover.turnover.application.MetricsService
import com.handys.turnover.turnover.application.RoomView
import com.handys.turnover.turnover.application.SlaMetrics
import com.handys.turnover.turnover.application.StayView
import com.handys.turnover.turnover.application.TurnoverCommandService
import com.handys.turnover.turnover.application.TurnoverQueryService
import com.handys.turnover.turnover.application.TurnoverView
import com.handys.turnover.turnover.domain.TurnoverAction
import jakarta.validation.Valid
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Size
import org.springframework.format.annotation.DateTimeFormat
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PatchMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.time.Instant
import java.time.LocalDate

/** 인증은 과제 범위 밖. 행위자는 헤더로 받아 이력에 남긴다. */
const val ACTOR_HEADER = "X-Actor"

/** HTTP 헤더는 latin-1 만 허용하므로 클라이언트는 한글 이름을 퍼센트 인코딩해서 보낸다. */
fun decodeActor(raw: String): String =
    runCatching { java.net.URLDecoder.decode(raw.take(300), Charsets.UTF_8) }.getOrDefault(raw)
        .stripControlChars().trim().take(50).ifBlank { "unknown" }

data class PropertyView(val id: Long, val code: String, val name: String, val timezone: String, val roomCount: Int)
data class HousekeeperView(val id: Long, val name: String)

@RestController
@RequestMapping("/api/properties")
class PropertyController(
    private val propertyRepository: PropertyRepository,
    private val roomRepository: RoomRepository,
    private val housekeeperRepository: HousekeeperRepository,
    private val queries: TurnoverQueryService,
    private val commands: TurnoverCommandService,
    private val metrics: MetricsService,
) {
    @GetMapping
    fun list(): List<PropertyView> = propertyRepository.findAll().sortedBy { it.id }.map {
        PropertyView(it.id, it.code, it.name, it.timezone, roomRepository.findByPropertyId(it.id).size)
    }

    @GetMapping("/{propertyId}/rooms")
    fun rooms(@PathVariable propertyId: Long): List<RoomView> =
        roomRepository.findByPropertyId(propertyId).sortedBy { it.number }.map { RoomView.of(it) }

    @GetMapping("/{propertyId}/housekeepers")
    fun housekeepers(@PathVariable propertyId: Long): List<HousekeeperView> =
        housekeeperRepository.findByPropertyIdOrderByName(propertyId).map { HousekeeperView(it.id, it.name) }

    /** 운영 매니저 턴오버 보드 */
    @GetMapping("/{propertyId}/board")
    fun board(
        @PathVariable propertyId: Long,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) date: LocalDate?,
    ): BoardView = queries.board(propertyId, date)

    /** 하우스키퍼 모바일 작업 목록 (내 담당 + 미배정) */
    @GetMapping("/{propertyId}/housekeepers/{name}/tasks")
    fun tasks(
        @PathVariable propertyId: Long,
        @PathVariable name: String,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) date: LocalDate?,
    ): List<TurnoverView> = queries.tasksFor(propertyId, name, date)

    @GetMapping("/{propertyId}/metrics")
    fun metrics(
        @PathVariable propertyId: Long,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) from: LocalDate?,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) to: LocalDate?,
    ): SlaMetrics {
        val today = queries.today(propertyId)
        val end = to ?: today
        return metrics.metrics(propertyId, from ?: end.minusDays(6), end)
    }

    @PostMapping("/{propertyId}/turnovers/generate")
    fun generate(
        @PathVariable propertyId: Long,
        @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) date: LocalDate,
    ): Map<String, Any> = mapOf("date" to date, "checkouts" to commands.generate(propertyId, date))
}

data class TransitionRequest(
    @field:NotNull val action: TurnoverAction?,
    @field:Size(max = 500) val note: String? = null,
    val expectedVersion: Long? = null,
)

data class AssignRequest(@field:Size(max = 50) val assignee: String?)

@RestController
@RequestMapping("/api/turnovers")
class TurnoverController(
    private val queries: TurnoverQueryService,
    private val commands: TurnoverCommandService,
) {
    @GetMapping("/{id}")
    fun detail(@PathVariable id: Long): TurnoverView = queries.detail(id)

    @GetMapping("/{id}/events")
    fun events(@PathVariable id: Long): List<EventView> = queries.events(id)

    @PostMapping("/{id}/transitions")
    fun transition(
        @PathVariable id: Long,
        @Valid @RequestBody req: TransitionRequest,
        @RequestHeader(ACTOR_HEADER, defaultValue = "unknown") actor: String,
    ): TurnoverView = commands.transition(id, req.action!!, decodeActor(actor), req.note?.stripControlChars(keepNewlines = true), req.expectedVersion)

    @PutMapping("/{id}/assignee")
    fun assign(
        @PathVariable id: Long,
        @Valid @RequestBody req: AssignRequest,
        @RequestHeader(ACTOR_HEADER, defaultValue = "unknown") actor: String,
    ): TurnoverView = commands.assign(id, req.assignee?.stripControlChars()?.trim(), decodeActor(actor))
}

data class ImportRequest(@field:Valid @field:Size(min = 1, max = 5000) val reservations: List<ImportRowRequest>)

data class ImportRowRequest(
    // 길이 제한 = DB 컬럼 크기. 넘으면 DB 오류(500)로 일괄 적재 전체가 실패하므로 입구에서 400 으로 막는다
    @field:NotBlank @field:Size(max = 64) val externalId: String,
    @field:NotBlank @field:Size(max = 40) val propertyCode: String,
    @field:NotBlank @field:Size(max = 20) val roomNumber: String,
    @field:NotBlank @field:Size(max = 20) val channel: String,
    @field:NotBlank @field:Size(max = 100) val guestName: String,
    @field:NotNull val checkInAt: Instant?,
    @field:NotNull val checkOutAt: Instant?,
    @field:Size(max = 20) val status: String? = null,
) {
    fun toRow() = ReservationImportRow(
        externalId = externalId.trim(),
        propertyCode = propertyCode.trim(),
        roomNumber = roomNumber.trim(),
        channel = channel.trim(),
        guestName = guestName.stripControlChars().trim(),
        checkInAt = checkInAt!!,
        checkOutAt = checkOutAt!!,
        status = status?.trim()?.ifBlank { null } ?: "CONFIRMED",
    )
}

data class ScheduleRequest(val checkInAt: Instant? = null, val checkOutAt: Instant? = null)

@RestController
@RequestMapping("/api/reservations")
class ReservationController(
    private val reservations: ReservationService,
    private val reservationRepository: com.handys.turnover.reservation.domain.ReservationRepository,
) {
    /** PMS export 적재 (Python 로더가 호출) */
    @PostMapping("/import")
    fun import(
        @Valid @RequestBody req: ImportRequest,
        @RequestHeader(ACTOR_HEADER, defaultValue = "pms-sync") actor: String,
    ): ImportResult = reservations.import(req.reservations.map { it.toRow() }, decodeActor(actor))

    @GetMapping("/{id}")
    fun get(@PathVariable id: Long): StayView =
        StayView.of(reservationRepository.findById(id).orElseThrow { NotFound("예약 $id 없음") })

    /** 얼리 체크인 / 레이트 체크아웃 승인 전 영향 미리보기 (저장하지 않음) */
    @GetMapping("/{id}/schedule-impact")
    fun impact(
        @PathVariable id: Long,
        @RequestParam(required = false) checkInAt: Instant?,
        @RequestParam(required = false) checkOutAt: Instant?,
    ): ScheduleImpact = reservations.previewSchedule(id, checkInAt, checkOutAt)

    @PatchMapping("/{id}/schedule")
    fun reschedule(
        @PathVariable id: Long,
        @RequestBody req: ScheduleRequest,
        @RequestHeader(ACTOR_HEADER, defaultValue = "unknown") actor: String,
    ): StayView = StayView.of(reservations.reschedule(id, req.checkInAt, req.checkOutAt, decodeActor(actor)))

    @PostMapping("/{id}/cancel")
    fun cancel(
        @PathVariable id: Long,
        @RequestHeader(ACTOR_HEADER, defaultValue = "unknown") actor: String,
    ): StayView = StayView.of(reservations.cancel(id, decodeActor(actor)))
}
