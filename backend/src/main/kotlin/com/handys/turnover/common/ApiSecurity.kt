package com.handys.turnover.common

import jakarta.servlet.FilterChain
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.slf4j.LoggerFactory
import org.springframework.boot.context.event.ApplicationReadyEvent
import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.context.event.EventListener
import org.springframework.core.env.Environment
import org.springframework.http.MediaType
import org.springframework.stereotype.Component
import org.springframework.web.filter.OncePerRequestFilter
import java.security.MessageDigest

@ConfigurationProperties("app.security")
data class SecurityProperties(
    val apiToken: String = "",

    val required: Boolean = false,
) {
    val enabled: Boolean get() = apiToken.isNotBlank()
}

const val API_TOKEN_HEADER = "X-Api-Token"

@Component
class ApiTokenFilter(private val props: SecurityProperties) : OncePerRequestFilter() {
    private val expected = props.apiToken.toByteArray(Charsets.UTF_8)

    override fun shouldNotFilter(request: HttpServletRequest): Boolean =
        !props.enabled || !request.requestURI.startsWith("/api/") || request.method == "OPTIONS"

    override fun doFilterInternal(request: HttpServletRequest, response: HttpServletResponse, chain: FilterChain) {
        val given = request.getHeader(API_TOKEN_HEADER)?.toByteArray(Charsets.UTF_8)

        if (given != null && MessageDigest.isEqual(given, expected)) {
            chain.doFilter(request, response)
            return
        }
        response.status = HttpServletResponse.SC_UNAUTHORIZED
        response.contentType = MediaType.APPLICATION_PROBLEM_JSON_VALUE
        response.characterEncoding = "UTF-8"
        response.writer.write("""{"title":"unauthorized","status":401,"detail":"인증되지 않은 요청입니다."}""")
    }
}

@Component
class ProductionSafetyGuard(private val props: SecurityProperties, private val env: Environment) {
    private val log = LoggerFactory.getLogger(javaClass)

    @EventListener(ApplicationReadyEvent::class)
    fun verify() {
        val problems = problems()
        if (problems.isEmpty()) return
        if (props.required) {
            throw IllegalStateException("운영 안전 조건 위반으로 기동을 중단합니다: ${problems.joinToString("; ")}")
        }
        log.warn("[security] 로컬/데모 설정으로 실행 중입니다 (운영 금지): {}", problems.joinToString("; "))
    }

    fun problems(): List<String> = buildList {
        if (!props.enabled) add("API 토큰 미설정")
        if (env.getProperty("app.clock.mode") == "demo") add("데모 시계 모드")
        if (env.getProperty("spring.datasource.password") == LOCAL_DEFAULT_PASSWORD) add("로컬 기본 DB 비밀번호")
    }

    companion object {
        const val LOCAL_DEFAULT_PASSWORD = "turnover"
    }
}

fun String.stripControlChars(keepNewlines: Boolean = false): String =
    filter { c -> !c.isISOControl() || (keepNewlines && c == '\n') }

@Component
class RequestSizeLimitFilter : OncePerRequestFilter() {
    override fun doFilterInternal(request: HttpServletRequest, response: HttpServletResponse, chain: FilterChain) {
        if (request.contentLengthLong > MAX_BODY_BYTES) {
            response.status = HttpServletResponse.SC_REQUEST_ENTITY_TOO_LARGE
            response.contentType = MediaType.APPLICATION_PROBLEM_JSON_VALUE
            response.characterEncoding = "UTF-8"
            response.writer.write("""{"title":"payload-too-large","status":413,"detail":"요청 본문이 너무 큽니다."}""")
            return
        }
        chain.doFilter(request, response)
    }

    companion object {
        const val MAX_BODY_BYTES = 5L * 1024 * 1024
    }
}
