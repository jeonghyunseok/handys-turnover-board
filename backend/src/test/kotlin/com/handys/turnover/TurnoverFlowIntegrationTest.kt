package com.handys.turnover

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.handys.turnover.common.MutableClock
import com.handys.turnover.property.domain.PropertyRepository
import com.handys.turnover.turnover.application.RiskMonitor
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.http.MediaType
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.test.context.ActiveProfiles
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.MvcResult
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.patch
import org.springframework.test.web.servlet.post
import org.springframework.test.web.servlet.put
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/**
 * 실제 PostgreSQL + Flyway 스키마 위에서 HTTP API 로 운영 시나리오를 검증한다.
 * 시각은 모두 KST 기준으로 표기한다 (2026-12-14).
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class TurnoverFlowIntegrationTest {
    @Autowired lateinit var mvc: MockMvc
    @Autowired lateinit var om: ObjectMapper
    @Autowired lateinit var jdbc: JdbcTemplate
    @Autowired lateinit var clock: MutableClock
    @Autowired lateinit var monitor: RiskMonitor
    @Autowired lateinit var properties: PropertyRepository

    private val kst = ZoneId.of("Asia/Seoul")
    private val day = LocalDate.of(2026, 12, 14)
    private var gangnam = 0L

    private fun kst(hhmm: String, date: LocalDate = day): Instant =
        date.atTime(hhmm.substringBefore(':').toInt(), hhmm.substringAfter(':').toInt()).atZone(kst).toInstant()

    @BeforeEach
    fun clean() {
        jdbc.execute("delete from turnover_event; delete from turnover; delete from reservation;")
        gangnam = properties.findByCode("GANGNAM")!!.id
        clock.set(kst("09:00"))
    }

    // ---------- helpers ----------

    private fun row(id: String, room: String, checkIn: Instant, checkOut: Instant, status: String = "CONFIRMED") = mapOf(
        "externalId" to id, "propertyCode" to "GANGNAM", "roomNumber" to room, "channel" to "AIRBNB",
        "guestName" to "홍길동", "checkInAt" to checkIn.toString(), "checkOutAt" to checkOut.toString(), "status" to status,
    )

    private fun import(vararg rows: Map<String, Any>): JsonNode = mvc.post("/api/reservations/import") {
        contentType = MediaType.APPLICATION_JSON
        content = om.writeValueAsString(mapOf("reservations" to rows.toList()))
    }.andExpect { status { isOk() } }.json()

    private fun board(): JsonNode = mvc.get("/api/properties/$gangnam/board?date=$day").andExpect { status { isOk() } }.json()

    private fun transition(id: Long, action: String, note: String? = null, actor: String = "김하늘"): MvcResult =
        mvc.post("/api/turnovers/$id/transitions") {
            contentType = MediaType.APPLICATION_JSON
            header("X-Actor", actor)
            content = om.writeValueAsString(mapOf("action" to action, "note" to note))
        }.andReturn()

    private fun ok(id: Long, action: String, note: String? = null) {
        val res = transition(id, action, note).response
        assertEquals(200, res.status, "$action 실패: ${res.contentAsString}")
    }

    private fun ResultActionsDsl.json(): JsonNode = om.readTree(andReturn().response.contentAsString)

    private fun JsonNode.turnoverOf(room: String): JsonNode = this["turnovers"].first { it["room"]["number"].asText() == room }

    /** 301호: 어제 체크인 → 오늘 11:00 체크아웃, 다음 게스트 15:00 체크인 */
    private fun standardDay() = import(
        row("R-OUT-301", "301", kst("15:00", day.minusDays(1)), kst("11:00")),
        row("R-IN-301", "301", kst("15:00"), kst("11:00", day.plusDays(1))),
    )

    // ---------- scenarios ----------

    @Test
    fun `예약을 적재하면 체크아웃 객실마다 턴오버가 생기고 다음 게스트 체크인으로 마감이 계산된다`() {
        val result = standardDay()
        assertEquals(2, result["created"].asInt())

        val t = board().turnoverOf("301")
        assertEquals("WAITING_CHECKOUT", t["status"].asText())
        assertEquals("R-IN-301", t["inbound"]["externalId"].asText())
        assertEquals(kst("14:45").toString(), Instant.parse(t["risk"]["deadline"].asText()).toString())
        assertEquals("ON_TRACK", t["risk"]["level"].asText())
        assertEquals("홍*동", t["outbound"]["guest"].asText(), "게스트 이름은 마스킹해서 노출")
    }

    @Test
    fun `같은 객실에 겹치는 예약은 오버부킹으로 거절하고 나머지는 적재한다`() {
        val result = import(
            row("A", "302", kst("15:00", day.minusDays(1)), kst("11:00")),
            row("B", "302", kst("10:00"), kst("11:00", day.plusDays(1))),
            row("C", "303", kst("15:00"), kst("11:00", day.plusDays(1))),
        )
        assertEquals(2, result["created"].asInt())
        assertEquals("B", result["rejected"][0]["externalId"].asText())
        assertTrue(result["rejected"][0]["reason"].asText().contains("오버부킹"))
    }

    @Test
    fun `같은 export 를 다시 적재해도 멱등이다`() {
        standardDay()
        val again = standardDay()
        assertEquals(0, again["created"].asInt())
        assertEquals(2, again["unchanged"].asInt())
        assertEquals(1, board()["summary"]["total"].asInt())
    }

    @Test
    fun `얼리 체크인 승인 전 미리보기 - 위험하면 safe=false, 저장은 하지 않는다`() {
        standardDay()
        val inboundId = board().turnoverOf("301")["inbound"]["reservationId"].asLong()

        val impact = mvc.get("/api/reservations/$inboundId/schedule-impact?checkInAt=${kst("11:30")}").json()
        assertFalse(impact["safe"].asBoolean())
        assertEquals("ON_TRACK", impact["inboundTurnover"]["before"]["level"].asText())
        assertEquals("CRITICAL", impact["inboundTurnover"]["after"]["level"].asText())

        // '주의'로 떨어지는 승인도 막는다: 퇴실 지연·청소 편차를 흡수할 버퍼가 없다
        val tight = mvc.get("/api/reservations/$inboundId/schedule-impact?checkInAt=${kst("12:30")}").json()
        assertEquals("AT_RISK", tight["inboundTurnover"]["after"]["level"].asText())
        assertFalse(tight["safe"].asBoolean())

        val safe = mvc.get("/api/reservations/$inboundId/schedule-impact?checkInAt=${kst("13:30")}").json()
        assertTrue(safe["safe"].asBoolean())
        assertEquals(0, safe["inboundTurnover"]["otherRoomsNewlyLate"].size())

        assertEquals("ON_TRACK", board().turnoverOf("301")["risk"]["level"].asText(), "미리보기는 저장하지 않는다")
    }

    @Test
    fun `얼리 체크인을 반영하면 별도 동기화 없이 마감이 당겨지고 이력에 남는다`() {
        standardDay()
        val t = board().turnoverOf("301")
        val inboundId = t["inbound"]["reservationId"].asLong()

        mvc.patch("/api/reservations/$inboundId/schedule") {
            contentType = MediaType.APPLICATION_JSON
            header("X-Actor", "CS-박지수")
            content = om.writeValueAsString(mapOf("checkInAt" to kst("12:00").toString()))
        }.andExpect { status { isOk() } }

        val after = board().turnoverOf("301")
        assertEquals(kst("11:45"), Instant.parse(after["risk"]["deadline"].asText()))
        // 퇴실 11:00 + 청소·점검 50분 = 11:50 예상 완료 > 마감 11:45 → 지금 상태로는 늦는다
        assertEquals("CRITICAL", after["risk"]["level"].asText())

        val events = mvc.get("/api/turnovers/${t["id"].asLong()}/events").json()
        val note = events.first { it["type"].asText() == "NOTE" }
        assertTrue(note["message"].asText().contains("체크인"))
        assertEquals("CS-박지수", note["actor"].asText())
    }

    @Test
    fun `당일 예약이 빈 객실에 들어오면 후속 예약 없음에서 마감이 생긴다`() {
        import(row("OUT", "303", kst("15:00", day.minusDays(1)), kst("11:00")))
        assertEquals("NO_DEADLINE", board().turnoverOf("303")["risk"]["level"].asText())

        clock.set(kst("12:00"))
        import(row("WALKIN", "303", kst("13:30"), kst("11:00", day.plusDays(1))))
        val t = board().turnoverOf("303")
        assertEquals("WALKIN", t["inbound"]["externalId"].asText())
        // 12:00 기준: 퇴실 미확인(지연) → 12:50 예상, 마감 13:15 → slack 25분
        assertEquals(25, t["risk"]["slackMinutes"].asInt())
        assertTrue(t["risk"]["checkoutOverdue"].asBoolean())
        assertEquals("AT_RISK", t["risk"]["level"].asText())
    }

    @Test
    fun `허용되지 않은 전이는 409 와 가능한 작업 안내를 돌려준다`() {
        standardDay()
        val id = board().turnoverOf("301")["id"].asLong()
        val res = transition(id, "PASS_INSPECTION").response
        assertEquals(409, res.status)
        assertTrue(om.readTree(res.contentAsString)["detail"].asText().contains("퇴실 확인"))
    }

    @Test
    fun `버전이 다르면 동시 변경으로 보고 거절한다`() {
        standardDay()
        val id = board().turnoverOf("301")["id"].asLong()
        val res = mvc.post("/api/turnovers/$id/transitions") {
            contentType = MediaType.APPLICATION_JSON
            content = """{"action":"CHECK_OUT","expectedVersion":99}"""
        }.andReturn().response
        assertEquals(409, res.status)
    }

    @Test
    fun `하루 흐름 - 경보가 기록되고 정시 준비율과 청소 실측이 지표로 나온다`() {
        standardDay()
        import(
            row("R-OUT-302", "302", kst("15:00", day.minusDays(1)), kst("11:00")),
            row("R-IN-302", "302", kst("13:00"), kst("11:00", day.plusDays(1))),
        )
        val t301 = board().turnoverOf("301")["id"].asLong()
        val t302 = board().turnoverOf("302")["id"].asLong()

        // 시간 순서대로 진행. 301 은 여유 있게, 302 는 다음 게스트가 13:00 이라 빠듯하다(마감 12:45).
        clock.set(kst("11:05")); ok(t301, "CHECK_OUT")
        clock.set(kst("11:10")); ok(t301, "START_CLEANING")

        // 11:40: 302 퇴실 미확인 → 11:40 + 50분 = 12:30 예상, 여유 15분 → 주의 경보 (301 은 정상)
        clock.set(kst("11:40")); assertEquals(1, monitor.evaluate())
        assertEquals(0, monitor.evaluate(), "같은 등급 경보는 반복하지 않는다")

        clock.set(kst("11:45")); ok(t301, "FINISH_CLEANING")
        clock.set(kst("11:55")); ok(t301, "PASS_INSPECTION")

        clock.set(kst("12:00")); ok(t302, "CHECK_OUT"); ok(t302, "START_CLEANING")
        clock.set(kst("12:20")); ok(t302, "REPORT_ISSUE", "에어컨 누수")
        assertEquals(1, monitor.evaluate(), "이슈로 막히면 개입 필요 경보")
        clock.set(kst("12:50")); ok(t302, "RESOLVE_ISSUE"); ok(t302, "START_CLEANING")
        clock.set(kst("13:30")); ok(t302, "FINISH_CLEANING"); ok(t302, "PASS_INSPECTION")

        val events302 = mvc.get("/api/turnovers/$t302/events").json()
        assertTrue(events302.any { it["type"].asText() == "ALERT" && it["message"].asText().contains("주의") })
        assertTrue(events302.any { it["type"].asText() == "ALERT" && it["message"].asText().contains("개입 필요") })

        val m = mvc.get("/api/properties/$gangnam/metrics?from=$day&to=$day").json()
        assertEquals(2, m["decided"].asInt())
        assertEquals(1, m["onTime"].asInt())
        assertEquals(0.5, m["onTimeRate"].asDouble())
        assertEquals(1, m["issuesReported"].asInt())
        val studio = m["cleanTimeByType"].first { it["roomType"].asText() == "STUDIO" }
        // 301 1회(35분) + 302 재청소 1회(40분). 이슈로 중단된 302 첫 회차는 완료가 없어 표본에서 제외
        assertEquals(2, studio["samples"].asInt())
        assertEquals(37.5, studio["actualAvgMinutes"].asDouble())
        // 302: 최초 경보 11:40 → 마감 12:45 = 65분 전에 알았다
        assertEquals(65.0, m["avgEarlyWarningLeadMinutes"].asDouble())
    }

    @Test
    fun `나가는 예약이 퇴실 전에 취소되면 턴오버도 사라진다`() {
        standardDay()
        val outId = board().turnoverOf("301")["outbound"]["reservationId"].asLong()
        mvc.post("/api/reservations/$outId/cancel").andExpect { status { isOk() } }
        assertEquals(0, board()["summary"]["total"].asInt())
    }

    @Test
    fun `없는 지점은 빈 목록이 아니라 404, 다른 지점 하우스키퍼는 배정할 수 없다`() {
        standardDay()
        mvc.get("/api/properties/9999/housekeepers").andExpect { status { isNotFound() } }
        val id = board().turnoverOf("301")["id"].asLong()
        mvc.put("/api/turnovers/$id/assignee") {
            contentType = MediaType.APPLICATION_JSON
            content = """{"assignee":"정유나"}""" // 제주 소속
        }.andExpect { status { isBadRequest() } }
        mvc.put("/api/turnovers/$id/assignee") {
            contentType = MediaType.APPLICATION_JSON
            content = """{"assignee":"김하늘"}"""
        }.andExpect { status { isOk() } }
    }
}
