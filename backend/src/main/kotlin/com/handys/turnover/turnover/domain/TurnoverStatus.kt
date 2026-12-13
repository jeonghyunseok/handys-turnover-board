package com.handys.turnover.turnover.domain

enum class TurnoverStatus(val label: String) {
    WAITING_CHECKOUT("퇴실 대기"),
    DIRTY("청소 대기"),
    CLEANING("청소 중"),
    READY("입실 가능"),
    ;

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
