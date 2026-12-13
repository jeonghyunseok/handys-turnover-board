package com.handys.turnover.common

import jakarta.persistence.OptimisticLockException
import org.slf4j.LoggerFactory
import org.springframework.dao.DataIntegrityViolationException
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpStatus
import org.springframework.http.HttpStatusCode
import org.springframework.http.ProblemDetail
import org.springframework.http.ResponseEntity
import org.springframework.orm.ObjectOptimisticLockingFailureException
import org.springframework.web.bind.MethodArgumentNotValidException
import org.springframework.web.bind.annotation.ExceptionHandler
import org.springframework.web.bind.annotation.RestControllerAdvice
import org.springframework.web.context.request.WebRequest
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler
import java.util.UUID

class DomainRuleViolation(message: String) : RuntimeException(message)

class NotFound(message: String) : RuntimeException(message)

class BadRequest(message: String) : RuntimeException(message)

inline fun requireRequest(condition: Boolean, message: () -> String) {
    if (!condition) throw BadRequest(message())
}

@RestControllerAdvice
class ApiExceptionHandler : ResponseEntityExceptionHandler() {
    private val log = LoggerFactory.getLogger(javaClass)

    @ExceptionHandler(DomainRuleViolation::class)
    fun rule(e: DomainRuleViolation) = problem(HttpStatus.CONFLICT, "domain-rule", e.message)

    @ExceptionHandler(NotFound::class)
    fun notFound(e: NotFound) = problem(HttpStatus.NOT_FOUND, "not-found", e.message)

    @ExceptionHandler(BadRequest::class)
    fun badRequest(e: BadRequest) = problem(HttpStatus.BAD_REQUEST, "bad-request", e.message)

    @ExceptionHandler(ObjectOptimisticLockingFailureException::class, OptimisticLockException::class)
    fun conflict(e: Exception): ProblemDetail {
        log.info("optimistic lock conflict: {}", e.javaClass.simpleName)
        return problem(HttpStatus.CONFLICT, "concurrent-update", "다른 사용자가 먼저 변경했습니다. 새로고침 후 다시 시도해 주세요.")
    }

    @ExceptionHandler(DataIntegrityViolationException::class)
    fun integrity(e: DataIntegrityViolationException): ProblemDetail {
        val id = errorId()
        log.warn("data integrity violation errorId={}", id, e)
        return problem(HttpStatus.CONFLICT, "data-conflict", "다른 요청과 충돌했습니다. 다시 시도해 주세요. (errorId=$id)")
    }

    @ExceptionHandler(Exception::class)
    fun unexpected(e: Exception): ProblemDetail {
        val id = errorId()
        log.error("unexpected error errorId={}", id, e)
        return problem(HttpStatus.INTERNAL_SERVER_ERROR, "internal", "요청을 처리하지 못했습니다. (errorId=$id)")
    }

    override fun handleMethodArgumentNotValid(
        ex: MethodArgumentNotValidException,
        headers: HttpHeaders,
        status: HttpStatusCode,
        request: WebRequest,
    ): ResponseEntity<Any> = ResponseEntity.badRequest().body(
        problem(HttpStatus.BAD_REQUEST, "validation", ex.bindingResult.fieldErrors.joinToString { "${it.field}: ${it.defaultMessage}" }),
    )

    private fun errorId() = UUID.randomUUID().toString().substring(0, 8)

    private fun problem(status: HttpStatus, code: String, detail: String?): ProblemDetail =
        ProblemDetail.forStatusAndDetail(status, detail ?: status.reasonPhrase).apply {
            title = code
        }
}
