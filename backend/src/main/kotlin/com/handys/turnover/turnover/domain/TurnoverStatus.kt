package com.handys.turnover.turnover.domain

enum class TurnoverStatus(val label: String) {
    WAITING_CHECKOUT("퇴실 대기"),
    DIRTY("청소 대기"),
    CLEANING("청소 중"),
    READY("입실 가능"),
    ;

    val changedLabel: String
        get() {
            val code = label.last().code - 0xAC00
            val final = if (code in 0 until 11172) code % 28 else 0
            return "$label${if (final == 0 || final == 8) "로" else "으로"} 변경"
        }

    val isTerminal: Boolean get() = this == READY
}

enum class TurnoverAction(val label: String, val from: TurnoverStatus, val to: TurnoverStatus) {
    CHECK_OUT("퇴실 확인", TurnoverStatus.WAITING_CHECKOUT, TurnoverStatus.DIRTY),
    START_CLEANING("청소 시작", TurnoverStatus.DIRTY, TurnoverStatus.CLEANING),
    FINISH_CLEANING("청소 완료", TurnoverStatus.CLEANING, TurnoverStatus.READY),
    REOPEN("청소 재개", TurnoverStatus.READY, TurnoverStatus.CLEANING),
    ;

    fun canApplyTo(status: TurnoverStatus): Boolean = status == from

    companion object {
        fun availableFor(status: TurnoverStatus): List<TurnoverAction> = entries.filter { it.canApplyTo(status) }
    }
}
