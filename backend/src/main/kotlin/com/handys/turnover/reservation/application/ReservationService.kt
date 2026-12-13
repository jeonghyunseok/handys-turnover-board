package com.handys.turnover.reservation.application

import com.handys.turnover.property.domain.PropertyRepository
import com.handys.turnover.property.domain.RoomRepository
import com.handys.turnover.reservation.domain.Reservation
import com.handys.turnover.reservation.domain.ReservationRepository
import com.handys.turnover.reservation.domain.ReservationStatus
import com.handys.turnover.reservation.domain.SalesChannel
import com.handys.turnover.turnover.application.TurnoverCommandService
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Duration
import java.time.Instant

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

val MAX_STAY: Duration = Duration.ofDays(366)

@Service
class ReservationService(
    private val reservationRepository: ReservationRepository,
    private val propertyRepository: PropertyRepository,
    private val roomRepository: RoomRepository,
    private val turnoverCommands: TurnoverCommandService,
) {
    @Transactional
    fun import(rows: List<ReservationImportRow>): ImportResult {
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
                if (!changed(current, room.id, row, status, channel)) {
                    unchanged++; continue
                }
                current.roomId = room.id
                current.channel = channel
                current.guestName = row.guestName
                current.checkInAt = row.checkInAt
                current.checkOutAt = row.checkOutAt
                current.status = status
                reservationRepository.save(current)
                turnoverCommands.syncForOutbound(current)
                updated++
            }
        }
        return ImportResult(created, updated, unchanged, rejected)
    }

    private fun findConflict(roomId: Long, checkIn: Instant, checkOut: Instant, excludeId: Long?): Reservation? =
        reservationRepository.findActiveInRoomOverlapping(roomId, checkIn, checkOut).firstOrNull { it.id != excludeId }

    private fun changed(r: Reservation, roomId: Long, row: ReservationImportRow, status: ReservationStatus, channel: SalesChannel) =
        r.roomId != roomId || r.checkInAt != row.checkInAt || r.checkOutAt != row.checkOutAt ||
            r.status != status || r.guestName != row.guestName || r.channel != channel
}
