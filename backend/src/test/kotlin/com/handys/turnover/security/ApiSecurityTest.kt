package com.handys.turnover.security

import com.handys.turnover.api.decodeActor
import com.handys.turnover.common.API_TOKEN_HEADER
import com.handys.turnover.common.stripControlChars
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.http.MediaType
import org.springframework.test.context.ActiveProfiles
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import kotlin.test.assertEquals
import kotlin.test.assertFalse

/**
 * 공격 시나리오가 실제로 막히는지 확인한다. 토큰을 켠 별도 컨텍스트에서 실행.
 */
@SpringBootTest(properties = ["app.security.api-token=test-token-0123456789"])
@AutoConfigureMockMvc
@ActiveProfiles("test")
class ApiSecurityTest(@Autowired private val mvc: MockMvc) {

    @Test
    fun `토큰 없이 API 를 직접 호출하면 401`() {
        mvc.get("/api/properties").andExpect { status { isUnauthorized() } }
    }

    @Test
    fun `틀린 토큰이면 401, 맞는 토큰이면 200`() {
        mvc.get("/api/properties") { header(API_TOKEN_HEADER, "test-token-0123456788") }.andExpect { status { isUnauthorized() } }
        mvc.get("/api/properties") { header(API_TOKEN_HEADER, "test-token-0123456789") }.andExpect { status { isOk() } }
    }

    @Test
    fun `헬스체크는 토큰 없이도 열려 있고 상세 정보는 숨긴다`() {
        mvc.get("/actuator/health").andExpect {
            status { isOk() }
            jsonPath("$.components") { doesNotExist() }
        }
    }

    @Test
    fun `DB 컬럼보다 긴 값은 500 이 아니라 400 으로 막는다`() {
        val body = """{"reservations":[{"externalId":"${"X".repeat(65)}","propertyCode":"GANGNAM","roomNumber":"301",
            "channel":"AIRBNB","guestName":"홍길동","checkInAt":"2026-12-14T06:00:00Z","checkOutAt":"2026-12-15T02:00:00Z"}]}"""
        mvc.post("/api/reservations/import") {
            header(API_TOKEN_HEADER, "test-token-0123456789")
            contentType = MediaType.APPLICATION_JSON
            content = body
        }.andExpect {
            status { isBadRequest() }
            jsonPath("$.title") { value("validation") }
        }
    }

    @Test
    fun `5MB 가 넘는 본문은 파싱 전에 413`() {
        mvc.post("/api/reservations/import") {
            header(API_TOKEN_HEADER, "test-token-0123456789")
            contentType = MediaType.APPLICATION_JSON
            content = "[" + " ".repeat(5 * 1024 * 1024) + "]"
        }.andExpect { status { isPayloadTooLarge() } }
    }

    @Test
    fun `잘못된 JSON 이나 enum 은 내부 클래스명을 노출하지 않는다`() {
        val res = mvc.post("/api/turnovers/1/transitions") {
            header(API_TOKEN_HEADER, "test-token-0123456789")
            contentType = MediaType.APPLICATION_JSON
            content = """{"action":"HACK"}"""
        }.andExpect { status { isBadRequest() } }.andReturn()
        assertFalse(res.response.contentAsString.contains("com.handys"), res.response.contentAsString)
        assertFalse(res.response.contentAsString.contains("Exception"), res.response.contentAsString)
    }

    @Test
    fun `행위자 헤더의 줄바꿈 등 제어문자는 제거한다 (로그·이력 위조 방지)`() {
        assertEquals("김하늘[ALERT] fake", decodeActor("%EA%B9%80%ED%95%98%EB%8A%98%0D%0A[ALERT] fake"))
        assertEquals("unknown", decodeActor("%0A%0D"))
        assertEquals(50, decodeActor("가".repeat(80)).length)
        assertEquals("메모\n둘째 줄", "메모\r\n둘째 줄\u0000".stripControlChars(keepNewlines = true))
    }
}
