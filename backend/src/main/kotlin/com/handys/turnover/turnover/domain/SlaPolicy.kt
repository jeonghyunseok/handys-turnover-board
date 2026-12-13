package com.handys.turnover.turnover.domain

import com.handys.turnover.property.domain.RoomType
import org.springframework.boot.context.properties.ConfigurationProperties
import java.time.Duration

@ConfigurationProperties(prefix = "turnover.sla")
data class SlaPolicy(
    val cleanMinutes: Map<RoomType, Long> = RoomType.entries.associateWith { it.defaultCleanMinutes },
    val safetyMarginMinutes: Long = 15,
    val atRiskThresholdMinutes: Long = 60,
    val minRemainingCleanMinutes: Long = 5,
) {
    fun cleanDuration(roomType: RoomType): Duration =
        Duration.ofMinutes(cleanMinutes[roomType] ?: roomType.defaultCleanMinutes)

    val safetyMargin: Duration get() = Duration.ofMinutes(safetyMarginMinutes)
    val atRiskThreshold: Duration get() = Duration.ofMinutes(atRiskThresholdMinutes)
    val minRemainingClean: Duration get() = Duration.ofMinutes(minRemainingCleanMinutes)
}
