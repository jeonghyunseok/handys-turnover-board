package com.handys.turnover.common

import jakarta.persistence.OptimisticLockException
import org.slf4j.LoggerFactory
import org.springframework.http.HttpStatus
import org.springframework.http.ProblemDetail
import org.springframework.orm.ObjectOptimisticLockingFailureException
import org.springframework.web.bind.MethodArgumentNotValidException
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.RestControllerAdvice

/** 도메인 규칙 위반 (허용되지 않은 상태 전이, 겹치는 예약 등) → 409 */
class DomainRuleViolation(message: String) : RuntimeException(message)

class NotFound(message: String) : RuntimeException(message)

@RestControllerAdvice
class ApiExceptionHandler {
    private val log = LoggerFactory.getLogger(javaClass)

    @ExceptionHandler(DomainRuleViolation::class)
    fun rule(e: DomainRuleViolation) = problem(HttpStatus.CONFLICT, "domain-rule", e.message)

    @ExceptionHandler(NotFound::class)
    fun notFound(e: NotFound) = problem(HttpStatus.NOT_FOUND, "not-found", e.message)

    @ExceptionHandler(ObjectOptimisticLockingFailureException::class, OptimisticLockException::class)
    fun conflict(e: Exception): ProblemDetail {
        log.info("optimistic lock conflict: {}", e.message)
        return problem(HttpStatus.CONFLICT, "concurrent-update", "다른 사용자가 먼저 변경했습니다. 새로고침 후 다시 시도해 주세요.")
    }

    @ExceptionHandler(MethodArgumentNotValidException::class)
    fun invalid(e: MethodArgumentNotValidException) = problem(
        HttpStatus.BAD_REQUEST,
        "validation",
        e.bindingResult.fieldErrors.joinToString { "${it.field}: ${it.defaultMessage}" },
    )

    @ExceptionHandler(IllegalArgumentException::class)
    fun badRequest(e: IllegalArgumentException) = problem(HttpStatus.BAD_REQUEST, "bad-request", e.message)

    private fun problem(status: HttpStatus, code: String, detail: String?): ProblemDetail =
        ProblemDetail.forStatusAndDetail(status, detail ?: status.reasonPhrase).apply {
            title = code
        }
}
