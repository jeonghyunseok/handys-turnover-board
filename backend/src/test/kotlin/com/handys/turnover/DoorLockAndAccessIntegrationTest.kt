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
import org.springframework.test.web.servlet.delete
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
class DoorLockAndAccessIntegrationTest {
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
        jdbc.update("delete from housekeeper where name in ('신규직원', 'Nguyen Van An') or (name = '김하늘' and id <> (select min(id) from housekeeper where name = '김하늘'))")
        jdbc.update("update housekeeper set active = true")
        clock.set(kst("09:00"))

        val rows = listOf(
            row("R-OUT-301", "301", kst("15:00", day.minusDays(1)), kst("11:00")),
            row("R-IN-301", "301", kst("15:00"), kst("11:00", day.plusDays(1))),
        )
        mvc.post("/api/reservations/import") {
            contentType = MediaType.APPLICATION_JSON
            content = om.writeValueAsString(mapOf("reservations" to rows))
        }.andExpect { status { isOk() } }
    }

    private fun row(id: String, room: String, checkIn: Instant, checkOut: Instant) = mapOf(
        "externalId" to id, "propertyCode" to "GANGNAM", "roomNumber" to room, "channel" to "AIRBNB",
        "guestName" to "홍길동", "checkInAt" to checkIn.toString(), "checkOutAt" to checkOut.toString(),
    )

    private fun room301(): JsonNode = om.readTree(
        mvc.get("/api/properties/$gangnam/board?date=$day").andExpect { status { isOk() } }.andReturn().response.contentAsString,
    )["turnovers"].first { it["room"]["number"].asText() == "301" }

    private fun codeOf(name: String): String? =
        jdbc.queryForList("select code from housekeeper where name = ? order by id limit 1", String::class.java, name).firstOrNull()

    private fun door(kind: String, staff: String? = null): JsonNode {
        val roomId = room301()["room"]["id"].asLong()
        val res = mvc.post("/api/doorlock/events") {
            contentType = MediaType.APPLICATION_JSON
            content = om.writeValueAsString(mapOf("roomId" to roomId, "kind" to kind, "staffCode" to staff?.let { codeOf(it) ?: it }))
        }.andExpect { status { isOk() } }.andReturn().response.contentAsString
        return om.readTree(res)
    }

    @Test
    fun `도어락 기록만으로 퇴실 - 청소 시작 - 청소 완료가 기록된다`() {
        clock.set(kst("11:05")); assertEquals("CHECK_OUT", door("GUEST_EXIT")["applied"].asText())
        assertEquals("DIRTY", room301()["status"].asText())
        assertTrue(room301().has("id"))

        clock.set(kst("11:10")); assertEquals("START_CLEANING", door("STAFF_ENTER", "김하늘")["applied"].asText())
        assertEquals("김하늘", room301()["assignee"].asText())

        clock.set(kst("11:15")); assertTrue(door("STAFF_EXIT", "김하늘")["applied"].isNull)
        assertEquals("CLEANING", room301()["status"].asText())

        clock.set(kst("11:50")); assertEquals("FINISH_CLEANING", door("STAFF_EXIT", "김하늘")["applied"].asText())
        assertEquals("READY", room301()["status"].asText())

        val predicted = jdbc.queryForObject("select predicted_ready_at_checkout is not null from turnover where business_date = '2026-12-14'", Boolean::class.java)
        assertTrue(predicted == true)
    }

    @Test
    fun `현장 실수와 예외는 상태를 바꾸지 않거나 이유를 남긴다`() {
        clock.set(kst("10:30")); assertTrue(door("STAFF_ENTER", "김하늘")["ignored"].asText().contains("직원 입실"))
        assertEquals("WAITING_CHECKOUT", room301()["status"].asText())

        clock.set(kst("11:20")); assertTrue(door("STAFF_ENTER", "모르는사람")["ignored"].asText().contains("미등록"))
        assertEquals("WAITING_CHECKOUT", room301()["status"].asText())

        clock.set(kst("11:35")); assertEquals("START_CLEANING", door("STAFF_ENTER", "김하늘")["applied"].asText())

        clock.set(kst("12:30")); assertTrue(door("STAFF_EXIT", "박서연")["ignored"].asText().contains("아닌 직원 퇴실"))
        assertEquals("CLEANING", room301()["status"].asText())
        assertEquals("CLEANING", room301()["status"].asText())

        val id = room301()["id"].asLong()
        val events = om.readTree(mvc.get("/api/turnovers/$id") { header("X-Actor-Role", "MANAGER") }.andReturn().response.contentAsString)["events"]
        val notes = events.map { "${it["type"].asText()}:${it["note"].asText()}" }
        assertTrue(notes.any { it.startsWith("CHECK_OUT:게스트 퇴실 기록 없음") }, notes.toString())
        assertEquals(3, events.count { it["type"].asText() == "DOOR_ALERT" })
    }

    @Test
    fun `완료 직후 다시 들어가면 청소 재개, 20분이 지나면 바꾸지 않는다`() {
        clock.set(kst("11:05")); door("GUEST_EXIT")
        clock.set(kst("11:10")); door("STAFF_ENTER", "김하늘")
        clock.set(kst("11:50")); door("STAFF_EXIT", "김하늘")
        assertEquals("READY", room301()["status"].asText())

        clock.set(kst("11:55")); assertEquals("REOPEN", door("STAFF_ENTER", "김하늘")["applied"].asText())
        assertEquals("CLEANING", room301()["status"].asText())
        assertTrue(room301()["readyAt"].isNull)

        clock.set(kst("12:00")); assertEquals("FINISH_CLEANING", door("STAFF_EXIT", "김하늘")["applied"].asText())
        assertTrue(room301()["reopenable"].asBoolean())
        clock.set(kst("12:30")); assertTrue(door("STAFF_ENTER", "김하늘")["applied"].isNull)
        assertEquals("READY", room301()["status"].asText())
        assertTrue(!room301()["reopenable"].asBoolean())
        mvc.post("/api/turnovers/${room301()["id"].asLong()}/transitions") {
            header("X-Actor-Role", "HOUSEKEEPER"); header("X-Actor", codeOf("김하늘")!!)
            contentType = MediaType.APPLICATION_JSON
            content = """{"action":"REOPEN","reason":"완료 오기록"}"""
        }.andExpect { status { isConflict() } }
    }

    @Test
    fun `상태 직접 변경은 매니저와 본사만 하고, 사유와 함께 이력에 남는다`() {
        val id = room301()["id"].asLong()
        fun set(role: String, body: Map<String, Any?>) = mvc.post("/api/turnovers/$id/status") {
            header("X-Actor-Role", role); header("X-Actor", "%EC%A7%80%EC%A0%90%20%EB%A7%A4%EB%8B%88%EC%A0%80")
            contentType = MediaType.APPLICATION_JSON
            content = om.writeValueAsString(body)
        }
        clock.set(kst("11:30"))
        set("HOUSEKEEPER", mapOf("status" to "READY", "reason" to "확인")).andExpect { status { isForbidden() } }
        set("MANAGER", mapOf("status" to "READY")).andExpect { status { isBadRequest() } }
        set("MANAGER", mapOf("status" to "CLEANING", "reason" to "현장 확인")).andExpect { status { isConflict() } }
        set("MANAGER", mapOf("status" to "READY", "reason" to "현장 확인", "assigneeCode" to "없는사번")).andExpect { status { isBadRequest() } }

        set("MANAGER", mapOf("status" to "READY", "reason" to "도어락 고장, 현장 확인", "assigneeCode" to codeOf("김하늘"), "expectedVersion" to room301()["version"].asLong()))
            .andExpect { status { isOk() } }
        assertEquals("READY", room301()["status"].asText())
        assertEquals("김하늘", room301()["assignee"].asText())
        assertTrue(!room301()["readyAt"].isNull)

        set("ADMIN", mapOf("status" to "DIRTY", "reason" to "재점검", "expectedVersion" to room301()["version"].asLong()))
            .andExpect { status { isOk() } }
        assertEquals("DIRTY", room301()["status"].asText())
        assertTrue(room301()["readyAt"].isNull)
        set("ADMIN", mapOf("status" to "READY", "reason" to "재점검", "expectedVersion" to 0)).andExpect { status { isConflict() } }

        val events = om.readTree(mvc.get("/api/turnovers/$id") { header("X-Actor-Role", "MANAGER") }.andReturn().response.contentAsString)["events"]
        val changes = events.filter { it["type"].asText() == "STATUS_CHANGE" }
        assertEquals(2, changes.size)
        assertTrue(changes.any { it["note"].asText() == "도어락 고장, 현장 확인" && it["label"].asText() == "입실 가능으로 변경" }, changes.toString())
        assertTrue(changes.any { it["label"].asText() == "청소 대기로 변경" }, changes.toString())
    }

    @Test
    fun `담당 변경은 매니저만 하고, 이전·새 담당과 사유가 이력에 남는다`() {
        val id = room301()["id"].asLong()
        val staff = om.readTree(mvc.get("/api/properties/$gangnam/housekeepers").andReturn().response.contentAsString)
        val (a, b) = staff[0]["name"].asText() to staff[1]["name"].asText()
        val codes = mapOf(a to staff[0]["code"].asText(), b to staff[1]["code"].asText())
        fun assign(who: String?, role: String, version: Long) = mvc.post("/api/turnovers/$id/assignee") {
            header("X-Actor-Role", role); header("X-Actor", "%EC%A7%80%EC%A0%90%20%EB%A7%A4%EB%8B%88%EC%A0%80")
            contentType = MediaType.APPLICATION_JSON
            content = om.writeValueAsString(mapOf("assigneeCode" to (codes[who] ?: who), "reason" to "펜트하우스 지원", "expectedVersion" to version))
        }

        assign(a, "HOUSEKEEPER", 0).andExpect { status { isForbidden() } }
        assign("없는사람", "MANAGER", room301()["version"].asLong()).andExpect { status { isBadRequest() } }
        assign(a, "MANAGER", room301()["version"].asLong()).andExpect { status { isOk() } }
        val stale = room301()["version"].asLong() - 1
        assign(b, "MANAGER", stale).andExpect { status { isConflict() } }
        assign(b, "MANAGER", room301()["version"].asLong()).andExpect { status { isOk() } }

        clock.set(kst("11:05")); door("GUEST_EXIT")
        val detail = om.readTree(mvc.get("/api/turnovers/$id") { header("X-Actor-Role", "MANAGER") }.andExpect { status { isOk() } }.andReturn().response.contentAsString)
        val events = detail["events"].toList()
        assertEquals(listOf("ASSIGN", "ASSIGN", "CHECK_OUT"), events.map { it["type"].asText() })
        assertEquals("$a → $b (펜트하우스 지원)", events[1]["note"].asText())
        assertEquals("지점 매니저", events[1]["actor"].asText())
        assertEquals("MANUAL", events[1]["source"].asText())
        assertEquals("DOORLOCK", events[2]["source"].asText())
        assertEquals("홍*동", detail["outbound"]["guestName"].asText())

        val daily = om.readTree(mvc.get("/api/properties/$gangnam/events?date=$day") { header("X-Actor-Role", "MANAGER") }.andReturn().response.contentAsString)
        assertEquals("CHECK_OUT", daily[0]["type"].asText())
        assertEquals("301", daily[0]["roomNumber"].asText())
        mvc.get("/api/properties/$gangnam/events") { header("X-Actor-Role", "HOUSEKEEPER") }.andExpect { status { isForbidden() } }
    }

    @Test
    fun `역할마다 막히는 API 가 다르다`() {
        mvc.get("/api/properties/$gangnam/board") { header("X-Actor-Role", "HOUSEKEEPER") }.andExpect { status { isForbidden() } }
        mvc.get("/api/properties/$gangnam/board") { header("X-Actor-Role", "GUEST") }.andExpect { status { isForbidden() } }
        mvc.get("/api/properties/$gangnam/board") { header("X-Actor-Role", "MANAGER") }.andExpect { status { isOk() } }
        mvc.post("/api/doorlock/events") {
            header("X-Actor-Role", "MANAGER")
            contentType = MediaType.APPLICATION_JSON
            content = """{"roomId":1,"kind":"GUEST_EXIT"}"""
        }.andExpect { status { isForbidden() } }
    }

    @Test
    fun `이른 입실은 청소가 끝나는 시각 뒤로만 약속한다`() {
        clock.set(kst("11:05")); door("GUEST_EXIT")
        fun quote(time: String): JsonNode = om.readTree(
            mvc.post("/api/guest/early-checkin/quote") {
                header("X-Actor-Role", "SYSTEM")
                contentType = MediaType.APPLICATION_JSON
                content = """{"reservationCode":"R-IN-301","time":"$time"}"""
            }.andExpect { status { isOk() } }.andReturn().response.contentAsString,
        )

        val early = quote("11:30")
        assertEquals("LATER", early["answer"].asText())
        assertTrue(Instant.parse(early["offeredAt"].asText()) >= Instant.parse(early["predictedReadyAt"].asText()))
        assertEquals("AVAILABLE", quote("13:00")["answer"].asText())
        assertEquals(2, jdbc.queryForObject("select count(*) from early_checkin_inquiry", Int::class.java))
    }

    @Test
    fun `하우스키퍼 등록과 제외는 매니저만, 배정이 남은 직원은 제외할 수 없다`() {
        fun register(role: String) = mvc.post("/api/properties/$gangnam/housekeepers") {
            header("X-Actor-Role", role)
            contentType = MediaType.APPLICATION_JSON
            content = """{"name":"신규직원","code":"hk9001","phone":"010-9000-0001","company":"한빛 클린"}"""
        }
        register("HOUSEKEEPER").andExpect { status { isForbidden() } }
        val id = om.readTree(register("MANAGER").andExpect { status { isOk() } }.andReturn().response.contentAsString)["id"].asLong()
        register("MANAGER").andExpect { status { isConflict() } }

        clock.set(kst("11:05")); door("GUEST_EXIT")
        clock.set(kst("11:10")); door("STAFF_ENTER", "신규직원")
        mvc.delete("/api/properties/$gangnam/housekeepers/$id") { header("X-Actor-Role", "MANAGER") }
            .andExpect { status { isConflict() } }

        clock.set(kst("11:50")); door("STAFF_EXIT", "신규직원")
        mvc.delete("/api/properties/$gangnam/housekeepers/$id") { header("X-Actor-Role", "MANAGER") }
            .andExpect { status { isOk() } }
        val names = om.readTree(mvc.get("/api/properties/$gangnam/housekeepers").andReturn().response.contentAsString).map { it["name"].asText() }
        assertTrue("신규직원" !in names)
        assertEquals("HK9001", codeOf("신규직원"))
        clock.set(kst("12:00")); assertTrue(door("STAFF_ENTER", "신규직원")["ignored"].asText().contains("미등록"))
    }

    @Test
    fun `사번이 사람을 구분한다 - 동명이인은 등록되고, 같은 사번은 막힌다`() {
        fun register(body: String) = mvc.post("/api/properties/$gangnam/housekeepers") {
            header("X-Actor-Role", "MANAGER")
            contentType = MediaType.APPLICATION_JSON
            content = body
        }
        val twin = om.readTree(register("""{"name":"김하늘","phone":"01090000002"}""").andExpect { status { isOk() } }.andReturn().response.contentAsString)
        assertTrue(twin["code"].asText().startsWith("HK"))
        register("""{"name":"다른사람","code":"${twin["code"].asText()}","phone":"01090000003"}""").andExpect { status { isConflict() } }
        register("""{"name":"잘못된사번","code":"사번!","phone":"01090000004"}""").andExpect { status { isBadRequest() } }

        register("""{"name":"김하늘","phone":"01090000002"}""").andExpect { status { isConflict() } }
        register("""{"name":"홍길동1","phone":"01090000005"}""").andExpect { status { isBadRequest() } }
        register("""{"name":"홍길동","phone":"02-123-4567"}""").andExpect { status { isBadRequest() } }
        register("""{"name":"홍길동","phone":"01090000006","company":"<script>"}""").andExpect { status { isBadRequest() } }
        register("""{"name":"Nguyen Van An","phone":"01090000007","company":"한빛 클린"}""").andExpect { status { isOk() } }
        val contacts = om.readTree(mvc.get("/api/properties/$gangnam/housekeepers/contacts") { header("X-Actor-Role", "MANAGER") }.andReturn().response.contentAsString)
        assertTrue(contacts.any { it["phone"].asText() == "01090000007" && it["company"].asText() == "한빛 클린" })
        mvc.get("/api/properties/$gangnam/housekeepers/contacts") { header("X-Actor-Role", "HOUSEKEEPER") }.andExpect { status { isForbidden() } }
        val open = om.readTree(mvc.get("/api/properties/$gangnam/housekeepers").andReturn().response.contentAsString)
        assertTrue(open.none { it.has("phone") })

        clock.set(kst("11:05")); door("GUEST_EXIT")
        clock.set(kst("11:10")); door("STAFF_ENTER", twin["code"].asText())
        assertEquals(twin["code"].asText(), room301()["assigneeCode"].asText())
        assertEquals("김하늘", room301()["assignee"].asText())
    }

    @Test
    fun `전날 담당 이어 배정, 일괄 처리, 지난 날짜 잠금`() {
        mvc.post("/api/reservations/import") {
            contentType = MediaType.APPLICATION_JSON
            content = om.writeValueAsString(
                mapOf(
                    "reservations" to listOf(
                        row("R-PREV-301", "301", kst("15:00", day.minusDays(2)), kst("11:00", day.minusDays(1))),
                        row("R-OUT-302", "302", kst("15:00", day.minusDays(1)), kst("10:00")),
                    ),
                ),
            )
        }.andExpect { status { isOk() } }
        val code = codeOf("김하늘")!!
        val manager: org.springframework.test.web.servlet.MockHttpServletRequestDsl.() -> Unit = {
            header("X-Actor-Role", "MANAGER"); contentType = MediaType.APPLICATION_JSON
        }
        fun board(date: LocalDate) = om.readTree(mvc.get("/api/properties/$gangnam/board?date=$date").andReturn().response.contentAsString)["turnovers"]
        val prev = board(day.minusDays(1)).first { it["room"]["number"].asText() == "301" }
        assertEquals(2, board(day).count { it["room"]["number"].asText() == "301" }, "어제 못 끝낸 방은 오늘로 이어진다")
        mvc.post("/api/turnovers/${prev["id"].asLong()}/status") {
            manager(); content = """{"status":"READY","assigneeCode":"$code","reason":"어제 완료"}"""
        }.andExpect { status { isOk() } }
        assertEquals(1, board(day).count { it["room"]["number"].asText() == "301" })
        assertEquals(code, room301()["previousAssigneeCode"].asText())

        clock.set(kst("09:30"))
        val repeat = om.readTree(mvc.post("/api/properties/$gangnam/assignments/repeat?date=$day") { manager() }.andExpect { status { isOk() } }.andReturn().response.contentAsString)
        assertEquals(1, repeat["assigned"].asInt())
        assertEquals(code, room301()["assigneeCode"].asText())

        val ids = board(day).map { it["id"].asLong() }
        val forHousekeeper = om.readTree(
            mvc.post("/api/turnovers/bulk/transitions") {
                header("X-Actor-Role", "HOUSEKEEPER"); header("X-Actor", code); contentType = MediaType.APPLICATION_JSON
                content = om.writeValueAsString(mapOf("ids" to ids, "action" to "FINISH_CLEANING"))
            }.andExpect { status { isOk() } }.andReturn().response.contentAsString,
        )
        assertEquals(2, forHousekeeper["failed"].size(), forHousekeeper.toString())
        assertTrue(forHousekeeper["failed"].all { it["message"].asText().isNotBlank() })

        clock.set(kst("11:30"))
        mvc.post("/api/turnovers/bulk/status") {
            header("X-Actor-Role", "HOUSEKEEPER"); contentType = MediaType.APPLICATION_JSON
            content = om.writeValueAsString(mapOf("ids" to ids, "status" to "READY", "reason" to "확인"))
        }.andExpect { status { isForbidden() } }
        mvc.post("/api/turnovers/bulk/status") {
            manager(); content = om.writeValueAsString(mapOf("ids" to ids, "status" to "DIRTY"))
        }.andExpect { status { isBadRequest() } }
        val toDirty = om.readTree(
            mvc.post("/api/turnovers/bulk/status") {
                manager(); content = om.writeValueAsString(mapOf("ids" to ids, "status" to "DIRTY", "reason" to "퇴실 확인"))
            }.andExpect { status { isOk() } }.andReturn().response.contentAsString,
        )
        assertEquals(2, toDirty["done"].size(), toDirty.toString())

        val finished = om.readTree(
            mvc.post("/api/turnovers/bulk/transitions") {
                header("X-Actor-Role", "HOUSEKEEPER"); header("X-Actor", code); contentType = MediaType.APPLICATION_JSON
                content = om.writeValueAsString(mapOf("ids" to ids, "action" to "FINISH_CLEANING"))
            }.andExpect { status { isOk() } }.andReturn().response.contentAsString,
        )
        assertEquals(2, finished["done"].size(), finished.toString())
        assertTrue(board(day).all { it["status"].asText() == "READY" })

        clock.set(kst("09:00", day.plusDays(1)))
        mvc.post("/api/turnovers/${room301()["id"].asLong()}/status") {
            manager(); content = """{"status":"DIRTY","reason":"다시"}"""
        }.andExpect { status { isConflict() } }
    }
}
