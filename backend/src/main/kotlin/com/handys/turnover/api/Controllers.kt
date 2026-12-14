package com.handys.turnover.api

import com.handys.turnover.access.Allow
import com.handys.turnover.access.Role
import com.handys.turnover.common.stripControlChars
import com.handys.turnover.property.application.HousekeeperCommandService
import com.handys.turnover.property.application.HousekeeperContactView
import com.handys.turnover.property.application.HousekeeperView
import com.handys.turnover.property.application.PropertyQueryService
import com.handys.turnover.property.application.PropertyView
import com.handys.turnover.reservation.application.ImportResult
import com.handys.turnover.reservation.application.ReservationImportRow
import com.handys.turnover.reservation.application.ReservationService
import com.handys.turnover.turnover.application.BoardView
import com.handys.turnover.turnover.application.BulkResult
import com.handys.turnover.turnover.application.RepeatResult
import com.handys.turnover.turnover.application.TurnoverBulkService
import com.handys.turnover.turnover.application.EventView
import com.handys.turnover.turnover.application.HistoryService
import com.handys.turnover.turnover.application.TurnoverDetail
import com.handys.turnover.turnover.application.RoomView
import com.handys.turnover.turnover.application.TurnoverCommandService
import com.handys.turnover.turnover.application.TurnoverQueryService
import com.handys.turnover.turnover.application.TurnoverView
import com.handys.turnover.turnover.domain.TurnoverAction
import com.handys.turnover.turnover.domain.TurnoverStatus
import jakarta.validation.Valid
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotEmpty
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Positive
import jakarta.validation.constraints.Size
import org.springframework.format.annotation.DateTimeFormat
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.net.URLDecoder
import java.time.Instant
import java.time.LocalDate

const val ACTOR_HEADER = "X-Actor"

fun decodeActor(raw: String): String =
    runCatching { URLDecoder.decode(raw.take(300), Charsets.UTF_8) }.getOrDefault(raw)
        .stripControlChars().trim().take(50).ifBlank { "unknown" }

@RestController
@RequestMapping("/api/properties")
class PropertyController(
    private val properties: PropertyQueryService,
    private val queries: TurnoverQueryService,
    private val commands: TurnoverCommandService,
    private val history: HistoryService,
    private val staff: HousekeeperCommandService,
) {
    @Allow(Role.SYSTEM, Role.ADMIN, Role.MANAGER, Role.HOUSEKEEPER)
    @GetMapping
    fun list(): List<PropertyView> = properties.list()

    @Allow(Role.SYSTEM, Role.ADMIN, Role.MANAGER)
    @GetMapping("/{propertyId}/rooms")
    fun rooms(@PathVariable propertyId: Long): List<RoomView> = properties.rooms(propertyId)

    @Allow(Role.SYSTEM, Role.ADMIN, Role.MANAGER, Role.HOUSEKEEPER)
    @GetMapping("/{propertyId}/housekeepers")
    fun housekeepers(@PathVariable propertyId: Long): List<HousekeeperView> = properties.housekeepers(propertyId)

    @Allow(Role.ADMIN, Role.MANAGER)
    @GetMapping("/{propertyId}/housekeepers/contacts")
    fun housekeeperContacts(@PathVariable propertyId: Long): List<HousekeeperContactView> = properties.contacts(propertyId)

    @Allow(Role.ADMIN, Role.MANAGER)
    @PostMapping("/{propertyId}/housekeepers")
    fun registerHousekeeper(@PathVariable propertyId: Long, @Valid @RequestBody req: HousekeeperRequest): HousekeeperContactView =
        staff.register(propertyId, req.name.stripControlChars(), req.code, req.phone, req.company?.stripControlChars())

    @Allow(Role.ADMIN, Role.MANAGER)
    @PostMapping("/{propertyId}/assignments/repeat")
    fun repeatAssignments(
        @PathVariable propertyId: Long,
        @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) date: LocalDate,
        @RequestHeader(ACTOR_HEADER, defaultValue = "unknown") actor: String,
    ): RepeatResult = commands.repeatPreviousAssignments(propertyId, date, decodeActor(actor))

    @Allow(Role.ADMIN, Role.MANAGER)
    @DeleteMapping("/{propertyId}/housekeepers/{id}")
    fun deactivateHousekeeper(@PathVariable propertyId: Long, @PathVariable id: Long) = staff.deactivate(propertyId, id)

    @Allow(Role.SYSTEM, Role.ADMIN, Role.MANAGER)
    @GetMapping("/{propertyId}/board")
    fun board(
        @PathVariable propertyId: Long,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) date: LocalDate?,
    ): BoardView = queries.board(propertyId, date)

    @Allow(Role.SYSTEM, Role.ADMIN, Role.MANAGER, Role.HOUSEKEEPER)
    @GetMapping("/{propertyId}/housekeepers/{code}/tasks")
    fun tasks(
        @PathVariable propertyId: Long,
        @PathVariable @Pattern(regexp = CODE_REGEX) code: String,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) date: LocalDate?,
    ): List<TurnoverView> = queries.tasksFor(propertyId, code.uppercase(), date)

    @Allow(Role.SYSTEM, Role.ADMIN, Role.MANAGER)
    @GetMapping("/{propertyId}/events")
    fun events(
        @PathVariable propertyId: Long,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) date: LocalDate?,
    ): List<EventView> = history.daily(propertyId, date)

    @Allow(Role.SYSTEM, Role.ADMIN)
    @PostMapping("/{propertyId}/turnovers/generate")
    fun generate(
        @PathVariable propertyId: Long,
        @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) date: LocalDate,
    ): Map<String, Any> = mapOf("date" to date, "checkouts" to commands.generate(propertyId, date))
}

const val CODE_REGEX = "^[A-Za-z0-9-]{2,20}$"
const val NAME_REGEX = "^[가-힣A-Za-z][가-힣A-Za-z ]{0,19}$"
const val PHONE_REGEX = "^01[016789]-?[0-9]{3,4}-?[0-9]{4}$"
const val COMPANY_REGEX = "^[가-힣A-Za-z0-9][가-힣A-Za-z0-9 ()&.-]{0,39}$"

data class HousekeeperRequest(
    @field:NotBlank @field:Pattern(regexp = NAME_REGEX, message = "이름은 한글 또는 영문 1~20자") val name: String,
    @field:Pattern(regexp = "^$|$CODE_REGEX", message = "사번은 영문, 숫자, - 로 2~20자") val code: String? = null,
    @field:NotBlank @field:Pattern(regexp = PHONE_REGEX, message = "휴대폰 번호는 01로 시작하는 숫자 10~11자리") val phone: String,
    @field:Pattern(regexp = "^$|$COMPANY_REGEX", message = "소속은 한글, 영문, 숫자 1~40자") val company: String? = null,
)

data class BulkStatusRequest(
    @field:NotEmpty @field:Size(max = 100) val ids: List<@Positive Long>,
    @field:NotNull val status: TurnoverStatus?,
    @field:NotBlank @field:Size(max = 100) val reason: String,
    @field:Pattern(regexp = CODE_REGEX) val assigneeCode: String? = null,
)

data class BulkTransitionRequest(
    @field:NotEmpty @field:Size(max = 100) val ids: List<@Positive Long>,
    @field:NotNull val action: TurnoverAction?,
)

data class AssignRequest(
    @field:Pattern(regexp = CODE_REGEX) val assigneeCode: String? = null,
    @field:Size(max = 100) val reason: String? = null,
    val expectedVersion: Long? = null,
)

data class StatusRequest(
    @field:NotNull val status: TurnoverStatus?,
    @field:NotBlank @field:Size(max = 100) val reason: String,
    @field:Pattern(regexp = CODE_REGEX) val assigneeCode: String? = null,
    val expectedVersion: Long? = null,
)

data class TransitionRequest(
    @field:NotNull val action: TurnoverAction?,
    val expectedVersion: Long? = null,

    @field:Size(max = 100) val reason: String? = null,
)

@RestController
@RequestMapping("/api/turnovers")
class TurnoverController(
    private val commands: TurnoverCommandService,
    private val bulk: TurnoverBulkService,
    private val history: HistoryService,
) {
    @Allow(Role.SYSTEM, Role.ADMIN, Role.MANAGER, Role.HOUSEKEEPER)
    @GetMapping("/{id}")
    fun detail(@PathVariable id: Long): TurnoverDetail = history.detail(id)

    @Allow(Role.ADMIN, Role.MANAGER)
    @PostMapping("/{id}/assignee")
    fun assign(
        @PathVariable id: Long,
        @Valid @RequestBody req: AssignRequest,
        @RequestHeader(ACTOR_HEADER, defaultValue = "unknown") actor: String,
    ): TurnoverView = commands.assign(id, req.assigneeCode?.trim()?.uppercase()?.ifBlank { null }, req.reason?.stripControlChars()?.trim(), decodeActor(actor), req.expectedVersion)

    @Allow(Role.ADMIN, Role.MANAGER)
    @PostMapping("/bulk/status")
    fun bulkStatus(
        @Valid @RequestBody req: BulkStatusRequest,
        @RequestHeader(ACTOR_HEADER, defaultValue = "unknown") actor: String,
    ): BulkResult = bulk.setStatus(
        req.ids,
        req.status!!,
        req.assigneeCode?.trim()?.uppercase()?.ifBlank { null },
        req.reason.stripControlChars().trim(),
        decodeActor(actor),
    )

    @Allow(Role.HOUSEKEEPER)
    @PostMapping("/bulk/transitions")
    fun bulkTransitions(
        @Valid @RequestBody req: BulkTransitionRequest,
        @RequestHeader(ACTOR_HEADER, defaultValue = "unknown") actor: String,
    ): BulkResult = bulk.advance(req.ids, req.action!!, decodeActor(actor).uppercase())

    @Allow(Role.ADMIN, Role.MANAGER)
    @PostMapping("/{id}/status")
    fun setStatus(
        @PathVariable id: Long,
        @Valid @RequestBody req: StatusRequest,
        @RequestHeader(ACTOR_HEADER, defaultValue = "unknown") actor: String,
    ): TurnoverView = commands.setStatus(
        id,
        req.status!!,
        req.assigneeCode?.trim()?.uppercase()?.ifBlank { null },
        req.reason.stripControlChars().trim(),
        decodeActor(actor),
        req.expectedVersion,
    )

    @Allow(Role.SYSTEM, Role.ADMIN, Role.MANAGER, Role.HOUSEKEEPER)
    @PostMapping("/{id}/transitions")
    fun transition(
        @PathVariable id: Long,
        @Valid @RequestBody req: TransitionRequest,
        @RequestHeader(ACTOR_HEADER, defaultValue = "unknown") actor: String,
    ): TurnoverView = commands.transition(
        id, req.action!!, decodeActor(actor), req.expectedVersion,
        note = req.reason?.stripControlChars()?.trim()?.ifBlank { null },
    )
}

data class ImportRequest(@field:Valid @field:Size(min = 1, max = 5000) val reservations: List<ImportRowRequest>)

data class ImportRowRequest(
    @field:NotBlank @field:Pattern(regexp = "^[A-Za-z0-9_-]{1,64}$") val externalId: String,
    @field:NotBlank @field:Pattern(regexp = "^[A-Za-z0-9_-]{1,40}$") val propertyCode: String,
    @field:NotBlank @field:Pattern(regexp = "^[A-Za-z0-9-]{1,20}$") val roomNumber: String,
    @field:NotBlank @field:Pattern(regexp = "^[A-Za-z_]{1,20}$") val channel: String,
    @field:NotBlank @field:Size(max = 100) val guestName: String,
    @field:NotNull val checkInAt: Instant?,
    @field:NotNull val checkOutAt: Instant?,
    @field:Pattern(regexp = "^[A-Za-z_]{1,20}$") val status: String? = null,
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

@RestController
@RequestMapping("/api/reservations")
@Allow(Role.SYSTEM, Role.ADMIN)
class ReservationController(
    private val reservations: ReservationService,
) {
    @PostMapping("/import")
    fun import(@Valid @RequestBody req: ImportRequest): ImportResult = reservations.import(req.reservations.map { it.toRow() })
}
