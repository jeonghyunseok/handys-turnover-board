package com.handys.turnover.api

import com.handys.turnover.access.Allow
import com.handys.turnover.access.Role
import com.handys.turnover.checkin.application.EarlyCheckInQuote
import com.handys.turnover.checkin.application.EarlyCheckInService
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.tags.Tag
import jakarta.validation.Valid
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.time.LocalTime

data class QuoteRequest(
    @field:NotBlank @field:Size(max = 64) val reservationCode: String,
    @field:Pattern(regexp = "^([01]\\d|2[0-3]):[0-5]\\d$") val time: String,
)

@Tag(name = "이른 입실", description = "메신저 봇이나 매니저가 게스트 이른 입실 문의에 같은 예측으로 답한다")
@Allow(Role.MANAGER, Role.ADMIN, Role.SYSTEM)
@RestController
@RequestMapping("/api/guest")
class GuestController(private val earlyCheckIn: EarlyCheckInService) {
    @Operation(
        summary = "이른 입실 가능 시각",
        description = "하루 청소 계획을 다시 돌려, 이 방이 제때 끝나고 다른 방이 새로 늦어지지 않는 가장 이른 시각을 답한다. 문의는 기록된다.",
    )
    @PostMapping("/early-checkin/quote")
    fun quote(@Valid @RequestBody req: QuoteRequest): EarlyCheckInQuote = earlyCheckIn.quote(req.reservationCode, LocalTime.parse(req.time))
}
