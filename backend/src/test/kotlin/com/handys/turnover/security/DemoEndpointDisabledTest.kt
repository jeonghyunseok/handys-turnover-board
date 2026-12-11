package com.handys.turnover.security

import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.test.context.ActiveProfiles
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.put

/** 운영 시계(system)에서는 서버 시각을 옮기는 데모 API 자체가 만들어지지 않는다. */
@SpringBootTest(properties = ["app.clock.mode=system"])
@AutoConfigureMockMvc
@ActiveProfiles("test")
class DemoEndpointDisabledTest(@Autowired private val mvc: MockMvc) {
    @Test
    fun `운영 모드에서는 데모 시계 API 가 404`() {
        mvc.put("/api/demo/clock") {
            contentType = org.springframework.http.MediaType.APPLICATION_JSON
            content = """{"now":"2030-01-01T00:00:00Z"}"""
        }.andExpect { status { isNotFound() } }
    }
}
