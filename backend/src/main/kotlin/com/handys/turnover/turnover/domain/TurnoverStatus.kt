package com.handys.turnover.turnover.domain

/**
 * 객실 턴오버의 현장 상태.
 *
 * WAITING_CHECKOUT ─CHECK_OUT→ DIRTY ─START_CLEANING→ CLEANING ─FINISH_CLEANING→ INSPECTING ─PASS_INSPECTION→ READY
 *                                ↑                                                      │
 *                                └──────────────── REJECT_INSPECTION ───────────────────┘
 * DIRTY / CLEANING / INSPECTING ─REPORT_ISSUE→ BLOCKED ─RESOLVE_ISSUE→ DIRTY
 */
enum class TurnoverStatus(val label: String) {
    WAITING_CHECKOUT("퇴실 대기"),
    DIRTY("청소 대기"),
    CLEANING("청소 중"),
    INSPECTING("점검 중"),
    READY("입실 가능"),
    BLOCKED("이슈"),
    ;

    val isTerminal: Boolean get() = this == READY
}

enum class TurnoverAction(val label: String, val from: Set<TurnoverStatus>, val to: TurnoverStatus) {
    CHECK_OUT("퇴실 확인", setOf(TurnoverStatus.WAITING_CHECKOUT), TurnoverStatus.DIRTY),
    START_CLEANING("청소 시작", setOf(TurnoverStatus.DIRTY), TurnoverStatus.CLEANING),
    FINISH_CLEANING("청소 완료", setOf(TurnoverStatus.CLEANING), TurnoverStatus.INSPECTING),
    PASS_INSPECTION("점검 통과", setOf(TurnoverStatus.INSPECTING), TurnoverStatus.READY),
    REJECT_INSPECTION("점검 반려", setOf(TurnoverStatus.INSPECTING), TurnoverStatus.DIRTY),
    REPORT_ISSUE(
        "이슈 보고",
        setOf(TurnoverStatus.DIRTY, TurnoverStatus.CLEANING, TurnoverStatus.INSPECTING),
        TurnoverStatus.BLOCKED,
    ),
    RESOLVE_ISSUE("이슈 해결", setOf(TurnoverStatus.BLOCKED), TurnoverStatus.DIRTY),
    ;

    fun canApplyTo(status: TurnoverStatus): Boolean = status in from

    companion object {
        fun availableFor(status: TurnoverStatus): List<TurnoverAction> = entries.filter { it.canApplyTo(status) }
    }
}
