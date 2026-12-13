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

@Entity
@Table(name = "turnover_event")
class TurnoverEvent(
    @Column(name = "turnover_id", nullable = false)
    val turnoverId: Long,
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    val action: TurnoverEventType,
    @Enumerated(EnumType.STRING)
    @Column(name = "from_status", nullable = false)
    val fromStatus: TurnoverStatus,
    @Enumerated(EnumType.STRING)
    @Column(name = "to_status", nullable = false)
    val toStatus: TurnoverStatus,
    @Column(nullable = false)
    val actor: String,
    @Column(name = "occurred_at", nullable = false)
    val occurredAt: Instant,
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    val source: EventSource = EventSource.MANUAL,

    @Column
    val note: String? = null,
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    val id: Long = 0,
)

enum class TurnoverEventType(val label: String) {
    CHECK_OUT("퇴실 확인"),
    START_CLEANING("청소 시작"),
    FINISH_CLEANING("청소 완료"),
    REOPEN("청소 재개"),
    ASSIGN("담당 변경"),
    DOOR_ALERT("출입 이상"),
    STATUS_CHANGE("상태 변경"),
    ;

    companion object {
        fun of(action: TurnoverAction) = valueOf(action.name)
    }
}

enum class EventSource(val label: String) { DOORLOCK("도어락"), MANUAL("수동") }
