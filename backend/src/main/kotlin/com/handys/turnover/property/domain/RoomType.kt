package com.handys.turnover.property.domain

enum class RoomType(val label: String, val defaultCleanMinutes: Long) {
    STUDIO("스튜디오", 40),
    DOUBLE("더블", 50),
    FAMILY("패밀리", 80),
    PENTHOUSE("펜트하우스", 120),
}
