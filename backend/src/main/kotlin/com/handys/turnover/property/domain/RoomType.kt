package com.handys.turnover.property.domain

/** 객실 타입과 기본 청소 표준 소요(분). 운영 설정(turnover.sla.clean-minutes)으로 덮어쓸 수 있다. */
enum class RoomType(val label: String, val defaultCleanMinutes: Long) {
    STUDIO("스튜디오", 40),
    DOUBLE("더블", 50),
    FAMILY("패밀리", 80),
    PENTHOUSE("펜트하우스", 120),
}
