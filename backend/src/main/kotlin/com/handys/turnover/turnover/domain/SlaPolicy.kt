package com.handys.turnover.turnover.domain

import com.handys.turnover.property.domain.RoomType
import org.springframework.boot.context.properties.ConfigurationProperties
import java.time.Duration

/**
 * 턴오버 SLA 기준값.
 *
 * - 청소 표준 소요: 객실 타입별. 실측값은 전이 이력에 쌓이므로, 이후 이 값을 보정(또는 예측 모델로 대체)할 수 있다.
 * - 점검 소요: 청소 완료 후 입실 가능 판정까지.
 * - 안전 마진: 게스트 체크인 시각보다 이만큼 먼저 READY여야 SLA 충족 (deadline = 체크인 − 마진).
 * - 위험 임계: slack 이 이 값 이하이면 AT_RISK.
 */
@ConfigurationProperties(prefix = "turnover.sla")
data class SlaPolicy(
    val cleanMinutes: Map<RoomType, Long> = RoomType.entries.associateWith { it.defaultCleanMinutes },
    val inspectionMinutes: Long = 10,
    val safetyMarginMinutes: Long = 15,
    val atRiskThresholdMinutes: Long = 60,
    val minRemainingCleanMinutes: Long = 5,
) {
    fun cleanDuration(roomType: RoomType): Duration =
        Duration.ofMinutes(cleanMinutes[roomType] ?: roomType.defaultCleanMinutes)

    val inspection: Duration get() = Duration.ofMinutes(inspectionMinutes)
    val safetyMargin: Duration get() = Duration.ofMinutes(safetyMarginMinutes)
    val atRiskThreshold: Duration get() = Duration.ofMinutes(atRiskThresholdMinutes)
    val minRemainingClean: Duration get() = Duration.ofMinutes(minRemainingCleanMinutes)
}
