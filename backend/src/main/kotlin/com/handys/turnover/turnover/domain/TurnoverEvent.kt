package com.handys.turnover.turnover.domain

import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.EnumType
import jakarta.persistence.Enumerated
import jakarta.persistence.GeneratedValue
import jakarta.persistence.GenerationType
import jakarta.persistence.Id
import jakarta.persistence.Table
import java.time.Instant

enum class TurnoverEventType {
    /** 상태 전이 */
    TRANSITION,

    /** 위험 감시가 올린 경보 */
    ALERT,

    /** 예약 변경 등 맥락 기록 */
    NOTE,
}

/** 턴오버 이력. append-only. 지표와 사후 분석(청소 실측 시간 등)의 원천 데이터. */
@Entity
@Table(name = "turnover_event")
class TurnoverEvent(
    @Column(name = "turnover_id", nullable = false)
    val turnoverId: Long,
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    val type: TurnoverEventType,
    @Enumerated(EnumType.STRING)
    @Column
    val action: TurnoverAction? = null,
    @Enumerated(EnumType.STRING)
    @Column(name = "from_status")
    val fromStatus: TurnoverStatus? = null,
    @Enumerated(EnumType.STRING)
    @Column(name = "to_status")
    val toStatus: TurnoverStatus? = null,
    @Column(nullable = false)
    val actor: String,
    @Column
    val message: String? = null,
    @Column(name = "occurred_at", nullable = false)
    val occurredAt: Instant,
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    val id: Long = 0,
)
