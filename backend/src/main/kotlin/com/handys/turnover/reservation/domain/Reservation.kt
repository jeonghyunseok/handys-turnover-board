package com.handys.turnover.reservation.domain

import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.EnumType
import jakarta.persistence.Enumerated
import jakarta.persistence.GeneratedValue
import jakarta.persistence.GenerationType
import jakarta.persistence.Id
import jakarta.persistence.Table
import jakarta.persistence.Version
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Query
import java.time.Instant

enum class ReservationStatus { CONFIRMED, CANCELLED }

enum class SalesChannel(val label: String) {
    AIRBNB("Airbnb"),
    AGODA("Agoda"),
    BOOKING("Booking.com"),
    YANOLJA("야놀자"),
    DIRECT("자사"),
    OTHER("기타"),
}

/**
 * PMS 에서 적재된 예약. 원천은 PMS 이며, 이 서비스는 [externalId] 기준으로 upsert 한다.
 * 게스트 개인정보는 운영에 필요한 최소한(표시용 이름)만 보관한다.
 */
@Entity
@Table(name = "reservation")
class Reservation(
    @Column(name = "external_id", nullable = false, unique = true)
    val externalId: String,
    @Column(name = "property_id", nullable = false)
    val propertyId: Long,
    @Column(name = "room_id", nullable = false)
    var roomId: Long,
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    var channel: SalesChannel,
    @Column(name = "guest_name", nullable = false)
    var guestName: String,
    @Column(name = "check_in_at", nullable = false)
    var checkInAt: Instant,
    @Column(name = "check_out_at", nullable = false)
    var checkOutAt: Instant,
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    var status: ReservationStatus = ReservationStatus.CONFIRMED,
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    val id: Long = 0,
) {
    @Version
    var version: Long = 0

    val isActive: Boolean get() = status == ReservationStatus.CONFIRMED

    fun overlaps(other: Reservation): Boolean =
        roomId == other.roomId && checkInAt.isBefore(other.checkOutAt) && other.checkInAt.isBefore(checkOutAt)

    /** 게스트 이름 마스킹: 운영 화면에는 성 + 마지막 글자만 노출 */
    val maskedGuestName: String
        get() = when {
            guestName.length <= 1 -> guestName
            guestName.length == 2 -> guestName.first() + "*"
            else -> guestName.first() + "*".repeat(guestName.length - 2) + guestName.last()
        }
}

interface ReservationRepository : JpaRepository<Reservation, Long> {
    fun findByExternalId(externalId: String): Reservation?
    fun findByExternalIdIn(externalIds: Collection<String>): List<Reservation>

    @Query(
        """
        select r from Reservation r
        where r.propertyId = :propertyId
          and r.status = com.handys.turnover.reservation.domain.ReservationStatus.CONFIRMED
          and r.checkInAt < :to and r.checkOutAt > :from
        order by r.roomId, r.checkInAt
        """,
    )
    fun findActiveOverlapping(propertyId: Long, from: Instant, to: Instant): List<Reservation>

    @Query(
        """
        select r from Reservation r
        where r.propertyId = :propertyId
          and r.status = com.handys.turnover.reservation.domain.ReservationStatus.CONFIRMED
          and r.checkOutAt >= :from and r.checkOutAt < :to
        """,
    )
    fun findActiveCheckingOutBetween(propertyId: Long, from: Instant, to: Instant): List<Reservation>

    @Query(
        """
        select r from Reservation r
        where r.roomId = :roomId
          and r.status = com.handys.turnover.reservation.domain.ReservationStatus.CONFIRMED
          and r.checkInAt < :to and r.checkOutAt > :from
        """,
    )
    fun findActiveInRoomOverlapping(roomId: Long, from: Instant, to: Instant): List<Reservation>
}
