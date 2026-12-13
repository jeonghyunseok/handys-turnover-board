package com.handys.turnover.access

import com.handys.turnover.common.API_TOKEN_HEADER
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.http.MediaType
import org.springframework.stereotype.Component
import org.springframework.web.method.HandlerMethod
import org.springframework.web.servlet.HandlerInterceptor

enum class Role(val label: String) {
    ADMIN("본사 운영"),
    MANAGER("지점 매니저"),
    HOUSEKEEPER("하우스키퍼"),
    GUEST("게스트"),
    SYSTEM("시스템"),
}

@Target(AnnotationTarget.FUNCTION, AnnotationTarget.CLASS)
@Retention(AnnotationRetention.RUNTIME)
annotation class Allow(vararg val roles: Role)

const val ROLE_HEADER = "X-Actor-Role"

@Component
class RoleInterceptor : HandlerInterceptor {
    override fun preHandle(request: HttpServletRequest, response: HttpServletResponse, handler: Any): Boolean {
        if (handler !is HandlerMethod) return true
        val allow = handler.getMethodAnnotation(Allow::class.java) ?: handler.beanType.getAnnotation(Allow::class.java) ?: return true
        val role = request.getHeader(ROLE_HEADER)?.let { runCatching { Role.valueOf(it) }.getOrNull() } ?: Role.SYSTEM
        if (role in allow.roles) return true
        response.status = HttpServletResponse.SC_FORBIDDEN
        response.contentType = MediaType.APPLICATION_PROBLEM_JSON_VALUE
        response.characterEncoding = "UTF-8"
        response.writer.write("""{"title":"forbidden","status":403,"detail":"${role.label} 권한으로는 쓸 수 없는 기능입니다."}""")
        return false
    }
}
