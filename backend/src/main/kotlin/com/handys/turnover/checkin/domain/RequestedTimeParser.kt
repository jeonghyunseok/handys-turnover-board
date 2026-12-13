package com.handys.turnover.checkin.domain

import java.time.LocalTime

object RequestedTimeParser {
    private val colon = Regex("""(\d{1,2}):(\d{2})""")
    private val korean = Regex("""(오전|오후)?\s*(\d{1,2})\s*시\s*(반|(\d{1,2})\s*분)?""")
    private val earlyWords = listOf("일찍", "얼리", "먼저", "미리", "들어가", "들어갈", "입실", "체크인")

    fun parse(text: String): LocalTime? {
        colon.find(text)?.let { m ->
            return time(null, m.groupValues[1].toInt(), m.groupValues[2].toInt())
        }
        korean.find(text)?.let { m ->
            val minute = when {
                m.groupValues[3] == "반" -> 30
                m.groupValues[4].isNotEmpty() -> m.groupValues[4].toInt()
                else -> 0
            }
            return time(m.groupValues[1].ifEmpty { null }, m.groupValues[2].toInt(), minute)
        }
        return null
    }

    fun looksLikeEarlyCheckIn(text: String): Boolean = parse(text) != null || earlyWords.any { text.contains(it) }

    private fun time(meridiem: String?, hour: Int, minute: Int): LocalTime? {
        if (minute !in 0..59) return null
        val h = when {
            meridiem == "오후" && hour < 12 -> hour + 12
            meridiem == "오전" -> hour
            meridiem == null && hour in 1..7 -> hour + 12
            else -> hour
        }
        return if (h in 0..23) LocalTime.of(h, minute) else null
    }
}
