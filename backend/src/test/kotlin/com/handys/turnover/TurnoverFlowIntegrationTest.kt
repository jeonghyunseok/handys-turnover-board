package com.handys.turnover

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.handys.turnover.common.MutableClock
import com.handys.turnover.property.domain.PropertyRepository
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
import org.springframework.test.web.servlet.post
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import kotlin.test.assertEquals
import kotlin.test.assertTrue

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class TurnoverFlowIntegrationTest {
    @Autowired lateinit var mvc: MockMvc
    @Autowired lateinit var om: ObjectMapper
    @Autowired lateinit var jdbc: JdbcTemplate
    @Autowired lateinit var clock: MutableClock
    @Autowired lateinit var properties: PropertyRepository

    private val kst = ZoneId.of("Asia/Seoul")
    private val day = LocalDate.of(2026, 12, 14)
    private var gangnam = 0L

    private fun kst(hhmm: String, date: LocalDate = day): Instant =
        date.atTime(hhmm.substringBefore(':').toInt(), hhmm.substringAfter(':').toInt()).atZone(kst).toInstant()

    @BeforeEach
    fun clean() {
        jdbc.execute("delete from early_checkin_inquiry; delete from turnover_event; delete from turnover; delete from reservation;")
        gangnam = properties.findByCode("GANGNAM")!!.id
        clock.set(kst("09:00"))
    }

    private fun row(id: String, room: String, checkIn: Instant, checkOut: Instant, status: String = "CONFIRMED") = mapOf(
        "externalId" to id, "propertyCode" to "GANGNAM", "roomNumber" to room, "channel" to "AIRBNB",
        "guestName" to "홍길동", "checkInAt" to checkIn.toString(), "checkOutAt" to checkOut.toString(), "status" to status,
    )

    private fun import(vararg rows: Map<String, Any>): JsonNode = mvc.post("/api/reservations/import") {
        contentType = MediaType.APPLICATION_JSON
        content = om.writeValueAsString(mapOf("reservations" to rows.toList()))
    }.andExpect { status { isOk() } }.json()

    private fun board(): JsonNode = mvc.get("/api/properties/$gangnam/board?date=$day").andExpect { status { isOk() } }.json()

    private fun codeOf(name: String): String =
        jdbc.queryForList("select code from housekeeper where name = ? order by id limit 1", String::class.java, name).firstOrNull() ?: name

    private fun transition(id: Long, action: String, actor: String = "김하늘"): MvcResult =
        mvc.post("/api/turnovers/$id/transitions") {
            contentType = MediaType.APPLICATION_JSON
            header("X-Actor", java.net.URLEncoder.encode(codeOf(actor), Charsets.UTF_8))
            content = om.writeValueAsString(mapOf("action" to action))
        }.andReturn()

    private fun ok(id: Long, action: String, actor: String = "김하늘"): JsonNode {
        val res = transition(id, action, actor).response
        assertEquals(200, res.status, "$action 실패: ${res.contentAsString}")
        return om.readTree(res.contentAsString)
    }

    private fun ResultActionsDsl.json(): JsonNode = om.readTree(andReturn().response.contentAsString)

    private fun JsonNode.turnoverOf(room: String): JsonNode = this["turnovers"].first { it["room"]["number"].asText() == room }

    private fun standardDay() = import(
        row("R-OUT-301", "301", kst("15:00", day.minusDays(1)), kst("11:00")),
        row("R-IN-301", "301", kst("15:00"), kst("11:00", day.plusDays(1))),
    )

    @Test
    fun `예약을 적재하면 체크아웃 객실마다 턴오버가 생기고 다음 게스트 체크인으로 마감이 계산된다`() {
        val result = standardDay()
        assertEquals(2, result["created"].asInt())

        val t = board().turnoverOf("301")
        assertEquals("WAITING_CHECKOUT", t["status"].asText())
        assertEquals(kst("15:00"), Instant.parse(t["nextCheckInAt"].asText()))
        assertEquals(kst("14:45"), Instant.parse(t["risk"]["deadline"].asText()))
        assertEquals("ON_TRACK", t["risk"]["level"].asText())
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
    fun `PMS 에서 얼리 체크인이 반영되면 별도 동기화 없이 마감이 당겨진다`() {
        standardDay()

        import(row("R-IN-301", "301", kst("11:50"), kst("11:00", day.plusDays(1))))

        val after = board().turnoverOf("301")
        assertEquals(kst("11:35"), Instant.parse(after["risk"]["deadline"].asText()))
        assertEquals(-5, after["risk"]["slackMinutes"].asInt())
        assertEquals("CRITICAL", after["risk"]["level"].asText())
    }

    @Test
    fun `당일 예약이 빈 객실에 들어오면 다음 예약 없음에서 마감이 생긴다`() {
        import(row("OUT", "303", kst("15:00", day.minusDays(1)), kst("11:00")))
        assertEquals("NO_DEADLINE", board().turnoverOf("303")["risk"]["level"].asText())

        clock.set(kst("12:00"))
        import(row("WALKIN", "303", kst("13:30"), kst("11:00", day.plusDays(1))))
        val t = board().turnoverOf("303")

        assertEquals(35, t["risk"]["slackMinutes"].asInt())
        assertTrue(t["risk"]["checkoutOverdue"].asBoolean())
        assertEquals("AT_RISK", t["risk"]["level"].asText())
    }

    @Test
    fun `나가는 예약이 퇴실 전에 취소되면 턴오버도 사라진다`() {
        standardDay()
        import(row("R-OUT-301", "301", kst("15:00", day.minusDays(1)), kst("11:00"), status = "CANCELLED"))
        assertEquals(0, board()["summary"]["total"].asInt())
    }

    @Test
    fun `허용되지 않은 전이는 409 와 가능한 작업 안내를 돌려준다`() {
        standardDay()
        val id = board().turnoverOf("301")["id"].asLong()
        val res = transition(id, "FINISH_CLEANING").response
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
    fun `청소는 그 지점 하우스키퍼만 시작할 수 있고 시작한 사람이 담당자가 된다`() {
        standardDay()
        val id = board().turnoverOf("301")["id"].asLong()
        ok(id, "CHECK_OUT", actor = "도어락")
        assertEquals(400, transition(id, "START_CLEANING", actor = "정유나").response.status)
        val started = ok(id, "START_CLEANING", actor = "김하늘")
        assertEquals("김하늘", started["assignee"].asText())

        val others = mvc.get("/api/properties/$gangnam/housekeepers/${codeOf("이도윤")}/tasks?date=$day").json()
        assertTrue(others.none { it["id"].asLong() == id })
        val mine = mvc.get("/api/properties/$gangnam/housekeepers/${codeOf("김하늘")}/tasks?date=$day").json()
        assertEquals(id, mine[0]["id"].asLong(), "내가 청소 중인 방이 맨 위")
    }

    @Test
    fun `하루 흐름 - 정시 판정은 입실 가능 순간의 마감으로 하고 이력이 남는다`() {
        standardDay()
        import(
            row("R-OUT-302", "302", kst("15:00", day.minusDays(1)), kst("11:00")),
            row("R-IN-302", "302", kst("13:00"), kst("11:00", day.plusDays(1))),
        )
        val t301 = board().turnoverOf("301")["id"].asLong()
        val t302 = board().turnoverOf("302")["id"].asLong()

        clock.set(kst("11:05")); ok(t301, "CHECK_OUT")
        clock.set(kst("11:10")); ok(t301, "START_CLEANING")
        clock.set(kst("11:50")); ok(t301, "FINISH_CLEANING")

        clock.set(kst("12:00")); ok(t302, "CHECK_OUT"); ok(t302, "START_CLEANING", actor = "이도윤")
        clock.set(kst("12:30"))
        assertEquals("AT_RISK", board().turnoverOf("302")["risk"]["level"].asText())
        clock.set(kst("13:00")); ok(t302, "FINISH_CLEANING", actor = "이도윤")

        import(row("R-IN-302", "302", kst("16:00"), kst("11:00", day.plusDays(1))))

        val summary = board()["summary"]
        assertEquals(2, summary["decided"].asInt())
        assertEquals(1, summary["onTime"].asInt())
        assertEquals(2, summary["ready"].asInt())
        assertEquals(3, jdbc.queryForObject("select count(*) from turnover_event where turnover_id = $t302", Int::class.java))
    }

    @Test
    fun `없는 지점은 빈 목록이 아니라 404`() {
        mvc.get("/api/properties/9999/housekeepers").andExpect { status { isNotFound() } }
        mvc.get("/api/properties/9999/board").andExpect { status { isNotFound() } }
    }
}
