package com.handys.turnover.reservation.application

import com.handys.turnover.turnover.application.PlannedDay
import com.handys.turnover.turnover.domain.Turnover
import java.time.Duration
import com.handys.turnover.common.requireRequest
import com.handys.turnover.turnover.domain.isProjectedLate
import com.handys.turnover.common.DomainRuleViolation
import com.handys.turnover.common.NotFound
import com.handys.turnover.property.domain.PropertyRepository
import com.handys.turnover.property.domain.RoomRepository
import com.handys.turnover.reservation.domain.Reservation
import com.handys.turnover.reservation.domain.ReservationRepository
import com.handys.turnover.reservation.domain.ReservationStatus
import com.handys.turnover.reservation.domain.SalesChannel
import com.handys.turnover.turnover.application.RiskView
import com.handys.turnover.turnover.application.TurnoverAssembler
import com.handys.turnover.turnover.application.ScheduleOverride
import com.handys.turnover.turnover.application.TurnoverCommandService
import com.handys.turnover.turnover.application.TurnoverPlanningService
import com.handys.turnover.turnover.domain.TurnoverRepository
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

data class ReservationImportRow(
    val externalId: String,
    val propertyCode: String,
    val roomNumber: String,
    val channel: String,
    val guestName: String,
    val checkInAt: Instant,
    val checkOutAt: Instant,
    val status: String = "CONFIRMED",
)

data class RejectedRow(val externalId: String, val reason: String)

data class ImportResult(
    val created: Int,
    val updated: Int,
    val unchanged: Int,
    val rejected: List<RejectedRow>,
)

/** 얼리 체크인·레이트 체크아웃 승인 전 영향 미리보기 */
data class ScheduleImpact(
    val reservationId: Long,
    /** 이 예약이 다음 게스트로 들어오는 턴오버 (얼리 체크인 영향) */
    val inboundTurnover: TurnoverImpact?,
    /** 이 예약이 나가는 턴오버의 다음 게스트 쪽 영향 (레이트 체크아웃 영향) */
    val outboundTurnover: TurnoverImpact?,
    val conflict: String?,
) {
    /**
     * 승인해도 되는가.
     * - 해당 방이 승인 후에도 '정상'(여유 > 주의 기준)이어야 한다. 승인은 게스트에게 하는 약속이라 되돌리기 어렵고,
     *   퇴실 지연·청소 편차를 흡수할 버퍼 없이 '주의'로 승인하면 실제로 늦는다 (시뮬레이션으로 확인, docs/03-simulation.md)
     * - 같은 날 인력을 나눠 쓰는 다른 방이 새로 늦어지면 안 된다
     */
    val safe: Boolean
        get() = conflict == null &&
            listOfNotNull(inboundTurnover, outboundTurnover).all { it.after.rank >= SAFE_MIN_RANK && it.otherRoomsNewlyLate.isEmpty() }

    companion object {
        /** ON_TRACK 이상 (BREACHED 0, CRITICAL 1, AT_RISK 2 는 승인 불가) */
        const val SAFE_MIN_RANK = 3
    }
}

data class TurnoverImpact(
    val turnoverId: Long,
    val roomNumber: String,
    val before: RiskView,
    val after: RiskView,
    /** 이 변경 때문에 새로 마감을 넘기게 되는 다른 방 (인력 경합) */
    val otherRoomsNewlyLate: List<String>,
)

/** 플라트 라이프(1~3개월)까지 고려한 상한. 비정상 데이터(연도 오타 등)로 하루 계획이 망가지지 않게 막는다. */
val MAX_STAY: Duration = Duration.ofDays(366)

@Service
class ReservationService(
    private val reservationRepository: ReservationRepository,
    private val propertyRepository: PropertyRepository,
    private val roomRepository: RoomRepository,
    private val turnoverRepository: TurnoverRepository,
    private val turnoverCommands: TurnoverCommandService,
    private val assembler: TurnoverAssembler,
    private val planning: TurnoverPlanningService,
    private val clock: Clock,
) {
    /**
     * PMS 예약 export 적재. externalId 기준 upsert, 행 단위로 검증해 실패한 행만 거절한다.
     * 같은 객실에 겹치는 예약(오버부킹)은 적재하지 않고 거절 사유로 돌려준다 → 운영자가 즉시 확인해야 할 신호.
     */
    @Transactional
    fun import(rows: List<ReservationImportRow>, actor: String): ImportResult {
        var created = 0
        var updated = 0
        var unchanged = 0
        val rejected = mutableListOf<RejectedRow>()

        val properties = propertyRepository.findAll().associateBy { it.code }
        val existing = reservationRepository.findByExternalIdIn(rows.map { it.externalId }).associateBy { it.externalId }

        for (row in rows.sortedBy { it.checkInAt }) {
            val property = properties[row.propertyCode]
            if (property == null) {
                rejected += RejectedRow(row.externalId, "알 수 없는 지점 코드: ${row.propertyCode}"); continue
            }
            val room = roomRepository.findByPropertyIdAndNumber(property.id, row.roomNumber)
            if (room == null) {
                rejected += RejectedRow(row.externalId, "알 수 없는 객실: ${row.propertyCode} ${row.roomNumber}"); continue
            }
            if (!row.checkInAt.isBefore(row.checkOutAt)) {
                rejected += RejectedRow(row.externalId, "체크인이 체크아웃보다 늦거나 같음"); continue
            }
            if (Duration.between(row.checkInAt, row.checkOutAt) > MAX_STAY) {
                rejected += RejectedRow(row.externalId, "숙박 기간이 ${MAX_STAY.toDays()}일을 넘음"); continue
            }
            val channel = runCatching { SalesChannel.valueOf(row.channel.uppercase()) }.getOrDefault(SalesChannel.OTHER)
            val status = ReservationStatus.entries.firstOrNull { it.name == row.status.uppercase() }
            if (status == null) {
                rejected += RejectedRow(row.externalId, "알 수 없는 예약 상태: ${row.status}"); continue
            }

            val current = existing[row.externalId]
            if (status == ReservationStatus.CONFIRMED) {
                val conflict = findConflict(room.id, row.checkInAt, row.checkOutAt, excludeId = current?.id)
                if (conflict != null) {
                    rejected += RejectedRow(row.externalId, "객실 ${room.number} 예약 겹침(오버부킹 의심): ${conflict.externalId}"); continue
                }
            }

            if (current == null) {
                val saved = reservationRepository.save(
                    Reservation(
                        externalId = row.externalId,
                        propertyId = property.id,
                        roomId = room.id,
                        channel = channel,
                        guestName = row.guestName,
                        checkInAt = row.checkInAt,
                        checkOutAt = row.checkOutAt,
                        status = status,
                    ),
                )
                turnoverCommands.syncForOutbound(saved)
                created++
            } else {
                val changes = describeChanges(current, room.id, row, status, channel, property.zoneId)
                if (changes.isEmpty()) {
                    unchanged++; continue
                }
                val previousInboundTurnover = turnoverWhereInbound(current)
                current.roomId = room.id
                current.channel = channel
                current.guestName = row.guestName
                current.checkInAt = row.checkInAt
                current.checkOutAt = row.checkOutAt
                current.status = status
                reservationRepository.save(current)
                turnoverCommands.syncForOutbound(current)
                noteAffectedTurnovers(current, previousInboundTurnover, "PMS 동기화: ${changes.joinToString()}", actor)
                updated++
            }
        }
        return ImportResult(created, updated, unchanged, rejected)
    }

    /** 얼리 체크인 / 레이트 체크아웃 반영 */
    @Transactional
    fun reschedule(reservationId: Long, checkInAt: Instant?, checkOutAt: Instant?, actor: String): Reservation {
        val reservation = load(reservationId)
        val newIn = checkInAt ?: reservation.checkInAt
        val newOut = checkOutAt ?: reservation.checkOutAt
        requireRequest(newIn.isBefore(newOut)) { "체크인은 체크아웃보다 빨라야 합니다." }
        requireRequest(Duration.between(newIn, newOut) <= MAX_STAY) { "숙박 기간은 최대 ${MAX_STAY.toDays()}일입니다." }
        findConflict(reservation.roomId, newIn, newOut, excludeId = reservation.id)?.let {
            throw DomainRuleViolation("같은 객실의 다른 예약(${it.externalId})과 겹칩니다.")
        }
        val zone = propertyRepository.findById(reservation.propertyId).orElseThrow().zoneId
        val changes = buildList {
            if (newIn != reservation.checkInAt) add("체크인 ${fmt(reservation.checkInAt, zone)} → ${fmt(newIn, zone)}")
            if (newOut != reservation.checkOutAt) add("체크아웃 ${fmt(reservation.checkOutAt, zone)} → ${fmt(newOut, zone)}")
        }
        if (changes.isEmpty()) return reservation

        val previousInboundTurnover = turnoverWhereInbound(reservation)
        reservation.checkInAt = newIn
        reservation.checkOutAt = newOut
        reservationRepository.saveAndFlush(reservation)
        turnoverCommands.syncForOutbound(reservation)
        noteAffectedTurnovers(reservation, previousInboundTurnover, "일정 변경(${reservation.maskedGuestName}): ${changes.joinToString()}", actor)
        return reservation
    }

    @Transactional
    fun cancel(reservationId: Long, actor: String): Reservation {
        val reservation = load(reservationId)
        if (!reservation.isActive) return reservation
        val previousInboundTurnover = turnoverWhereInbound(reservation)
        reservation.status = ReservationStatus.CANCELLED
        reservationRepository.saveAndFlush(reservation)
        turnoverCommands.syncForOutbound(reservation)
        previousInboundTurnover?.let { turnoverCommands.note(it, actor, "다음 게스트 예약 취소(${reservation.maskedGuestName})") }
        return reservation
    }

    /**
     * 저장하지 않고 "이 일정으로 바꾸면 청소가 제때 끝나는가"를 계산한다.
     * 얼리 체크인 요청을 받은 CS 담당자가 승인 전에 확인하는 용도.
     */
    @Transactional(readOnly = true)
    fun previewSchedule(reservationId: Long, checkInAt: Instant?, checkOutAt: Instant?): ScheduleImpact {
        val reservation = load(reservationId)
        val newIn = checkInAt ?: reservation.checkInAt
        val newOut = checkOutAt ?: reservation.checkOutAt
        val now = clock.instant()

        val conflict = when {
            !newIn.isBefore(newOut) -> "체크인은 체크아웃보다 빨라야 합니다."
            else -> findConflict(reservation.roomId, newIn, newOut, reservation.id)?.let { "다른 예약(${it.externalId})과 겹칩니다." }
        }

        // 얼리 체크인: 이 예약을 inbound 로 받는 턴오버의 deadline 이 당겨진다.
        // 같은 날 다른 방과 인력을 나눠 쓰므로 하루 계획 전체를 다시 계산해서 비교한다.
        val inboundImpact = turnoverWhereInbound(reservation)?.let { id ->
            impactOf(turnoverRepository.findById(id).orElseThrow(), now, ScheduleOverride(inboundCheckInAt = newIn))
        }
        // 레이트 체크아웃: 이 예약이 나가는 턴오버의 작업 시작이 밀린다
        val outboundImpact = turnoverRepository.findByOutboundReservationId(reservation.id)?.let { t ->
            impactOf(t, now, ScheduleOverride(outboundCheckOutAt = newOut))
        }

        return ScheduleImpact(reservation.id, inboundImpact, outboundImpact, conflict)
    }

    private fun impactOf(t: Turnover, now: Instant, override: ScheduleOverride): TurnoverImpact {
        val beforeDay = planning.planDay(t.propertyId, t.businessDate, now)
        val afterDay = planning.planDay(t.propertyId, t.businessDate, now, mapOf(t.id to override))
        val before = beforeDay.find(t.id)
        val after = afterDay.find(t.id)
        fun lateRooms(day: PlannedDay) =
            day.contexts.filter { it.turnover.id != t.id && it.risk.level.isProjectedLate }.map { it.room.number }.toSet()
        val newlyLate = (lateRooms(afterDay) - lateRooms(beforeDay)).sorted()
        return TurnoverImpact(t.id, before.room.number, RiskView.of(before.risk), RiskView.of(after.risk), newlyLate)
    }

    private fun findConflict(roomId: Long, checkIn: Instant, checkOut: Instant, excludeId: Long?): Reservation? =
        reservationRepository.findActiveInRoomOverlapping(roomId, checkIn, checkOut).firstOrNull { it.id != excludeId }

    /** 이 예약을 다음 게스트(inbound)로 받는 턴오버 = 같은 객실에서 이 예약 직전에 나가는 예약의 턴오버 */
    private fun turnoverWhereInbound(reservation: Reservation): Long? {
        val previous = reservationRepository
            .findActiveInRoomOverlapping(reservation.roomId, reservation.checkInAt.minus(TurnoverAssembler.INBOUND_LOOKAHEAD), reservation.checkInAt)
            .filter { it.id != reservation.id && !it.checkOutAt.isAfter(reservation.checkInAt) }
            .maxByOrNull { it.checkOutAt }
            ?: return null
        val turnover = turnoverRepository.findByOutboundReservationId(previous.id) ?: return null
        return turnover.id.takeIf { assembler.findInboundFor(previous)?.id == reservation.id }
    }

    private fun noteAffectedTurnovers(reservation: Reservation, previousInboundTurnover: Long?, message: String, actor: String) {
        val ids = buildSet {
            turnoverRepository.findByOutboundReservationId(reservation.id)?.let { add(it.id) }
            previousInboundTurnover?.let { add(it) }
            turnoverWhereInbound(reservation)?.let { add(it) }
        }
        ids.forEach { turnoverCommands.note(it, actor, message) }
    }

    private fun describeChanges(r: Reservation, roomId: Long, row: ReservationImportRow, status: ReservationStatus, channel: SalesChannel, zone: ZoneId) = buildList {
        if (r.roomId != roomId) add("객실 변경")
        if (r.checkInAt != row.checkInAt) add("체크인 ${fmt(r.checkInAt, zone)} → ${fmt(row.checkInAt, zone)}")
        if (r.checkOutAt != row.checkOutAt) add("체크아웃 ${fmt(r.checkOutAt, zone)} → ${fmt(row.checkOutAt, zone)}")
        if (r.status != status) add("상태 ${r.status} → $status")
        if (r.guestName != row.guestName || r.channel != channel) add("게스트 정보")
    }

    fun find(id: Long): Reservation = reservationRepository.findById(id).orElseThrow { NotFound("예약 $id 없음") }

    private fun load(id: Long) = find(id)

    private fun fmt(i: Instant, zone: ZoneId) = DateTimeFormatter.ofPattern("MM/dd HH:mm").withZone(zone).format(i)
}
