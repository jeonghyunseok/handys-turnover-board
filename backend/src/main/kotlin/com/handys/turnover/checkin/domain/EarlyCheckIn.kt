package com.handys.turnover.checkin.domain

import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.EnumType
import jakarta.persistence.Enumerated
import jakarta.persistence.GeneratedValue
import jakarta.persistence.GenerationType
import jakarta.persistence.Id
import jakarta.persistence.Table
import org.springframework.data.jpa.repository.JpaRepository
import java.time.Instant

enum class EarlyCheckInAnswer {
    AVAILABLE,

    LATER,

    REGULAR,

    HANDOFF,
}

enum class HandledBy { BOT, STAFF }

@Entity
@Table(name = "early_checkin_inquiry")
class EarlyCheckInInquiry(
    @Column(name = "reservation_id", nullable = false) val reservationId: Long,
    @Column(name = "property_id", nullable = false) val propertyId: Long,
    @Column(name = "asked_at", nullable = false) val askedAt: Instant,
    @Column(name = "requested_at", nullable = false) val requestedAt: Instant,
    @Enumerated(EnumType.STRING) @Column(nullable = false) val answer: EarlyCheckInAnswer,
    @Column(name = "offered_at") val offeredAt: Instant?,
    @Column(name = "predicted_ready_at") val predictedReadyAt: Instant?,
    @Enumerated(EnumType.STRING) @Column(name = "handled_by", nullable = false) val handledBy: HandledBy,
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY) val id: Long = 0,
)

interface EarlyCheckInInquiryRepository : JpaRepository<EarlyCheckInInquiry, Long> {
    fun findByPropertyIdAndAskedAtBetween(propertyId: Long, from: Instant, to: Instant): List<EarlyCheckInInquiry>
}
