package com.handys.turnover.checkin

import com.handys.turnover.checkin.domain.RequestedTimeParser
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.time.LocalTime

class RequestedTimeParserTest {
    @Test
    fun `게스트가 쓰는 여러 시각 표현을 읽는다`() {
        assertThat(RequestedTimeParser.parse("1시에 들어가도 되나요?")).isEqualTo(LocalTime.of(13, 0))
        assertThat(RequestedTimeParser.parse("오후 1시 반쯤 도착해요")).isEqualTo(LocalTime.of(13, 30))
        assertThat(RequestedTimeParser.parse("13:30 입실 가능?")).isEqualTo(LocalTime.of(13, 30))
        assertThat(RequestedTimeParser.parse("12시 20분")).isEqualTo(LocalTime.of(12, 20))
        assertThat(RequestedTimeParser.parse("오전 11시")).isEqualTo(LocalTime.of(11, 0))
    }

    @Test
    fun `시각이 없으면 null, 이른 입실 문의인지는 따로 본다`() {
        assertThat(RequestedTimeParser.parse("일찍 들어갈 수 있나요")).isNull()
        assertThat(RequestedTimeParser.looksLikeEarlyCheckIn("일찍 들어갈 수 있나요")).isTrue()
        assertThat(RequestedTimeParser.looksLikeEarlyCheckIn("주차 되나요?")).isFalse()
    }
}
