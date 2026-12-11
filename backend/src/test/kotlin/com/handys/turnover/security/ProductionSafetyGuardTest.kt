package com.handys.turnover.security

import com.handys.turnover.common.ProductionSafetyGuard
import com.handys.turnover.common.SecurityProperties
import org.junit.jupiter.api.Test
import org.springframework.mock.env.MockEnvironment
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class ProductionSafetyGuardTest {
    /** 한글 메서드 안에서 inline assertThrows 를 쓰면 비 UTF-8 로케일에서 클래스 파일명이 깨져 헬퍼로 분리 */
    private fun startupFailure(guard: ProductionSafetyGuard): IllegalStateException =
        org.junit.jupiter.api.Assertions.assertThrows(IllegalStateException::class.java, guard::verify)

    private fun env(clock: String = "system", password: String = "s3cret-from-secrets-manager") =
        MockEnvironment().withProperty("app.clock.mode", clock).withProperty("spring.datasource.password", password)

    @Test
    fun `운영 모드에서 토큰이 없으면 기동을 거부한다`() {
        val guard = ProductionSafetyGuard(SecurityProperties(apiToken = "", required = true), env())
        val e = startupFailure(guard)
        assertTrue(e.message!!.contains("API 토큰"))
    }

    @Test
    fun `운영 모드에서 데모 시계나 기본 DB 비밀번호면 기동을 거부한다`() {
        val guard = ProductionSafetyGuard(SecurityProperties(apiToken = "t", required = true), env(clock = "demo", password = "turnover"))
        assertEquals(listOf("데모 시계 모드", "로컬 기본 DB 비밀번호"), guard.problems())
        startupFailure(guard)
    }

    @Test
    fun `조건을 모두 만족하면 통과하고, 로컬 모드는 경고만 한다`() {
        ProductionSafetyGuard(SecurityProperties(apiToken = "t", required = true), env()).verify()
        ProductionSafetyGuard(SecurityProperties(apiToken = "", required = false), env(clock = "demo")).verify()
    }
}
