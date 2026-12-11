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

/**
 * 서비스 간 인증.
 *
 * 사용자 로그인(SSO)은 과제 범위 밖이지만, 백엔드가 인터넷에 그대로 열려 있으면 누구나 ALB 로 직접
 * 예약을 적재하거나 객실을 '입실 가능'으로 바꿀 수 있다. 그래서 백엔드는 **프런트엔드 서버(BFF)와
 * PMS 동기화 스크립트만** 호출할 수 있게, 서버끼리만 아는 토큰을 요구한다. 브라우저에는 토큰이 내려가지 않는다.
 */
@ConfigurationProperties("app.security")
data class SecurityProperties(
    /** 비어 있으면 토큰 검사를 하지 않는다 (로컬 개발 전용). */
    val apiToken: String = "",
    /** true 면 운영 안전 조건을 만족하지 않을 때 기동을 거부한다 (ECS 에서 true). */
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
        // 길이·내용 비교를 상수 시간으로 (타이밍으로 토큰을 추측하지 못하게)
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

/**
 * 운영 배포 안전장치. 설정 실수 한 번이 사고로 이어지는 조합을 기동 시점에 막는다.
 * - 토큰 없이 API 공개
 * - 데모 시계(누구나 서버 시각을 옮길 수 있음)로 운영
 * - 로컬 기본 DB 비밀번호로 운영
 */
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

/** 사용자 입력을 이력·로그에 남기기 전에 제어문자(줄바꿈 포함)를 제거한다. 로그 위조·화면 깨짐 방지. */
fun String.stripControlChars(keepNewlines: Boolean = false): String =
    filter { c -> !c.isISOControl() || (keepNewlines && c == '\n') }

/**
 * JSON 본문 크기 상한. 폼 크기 제한(max-http-form-post-size)은 JSON 에 적용되지 않아서,
 * 거대한 본문 하나로 메모리를 소진시키는 요청을 파싱 전에 413 으로 거절한다.
 * (예약 5,000건 ≈ 1.5MB 이므로 여유 있게 5MB)
 */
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
