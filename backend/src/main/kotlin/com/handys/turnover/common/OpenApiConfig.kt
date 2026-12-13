package com.handys.turnover.common

import io.swagger.v3.oas.models.Components
import io.swagger.v3.oas.models.OpenAPI
import io.swagger.v3.oas.models.info.Info
import io.swagger.v3.oas.models.security.SecurityRequirement
import io.swagger.v3.oas.models.security.SecurityScheme
import io.swagger.v3.oas.models.servers.Server
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration
class OpenApiConfig {
    @Bean
    fun openApi(): OpenAPI = OpenAPI()
        .info(
            Info()
                .title("핸디즈 ERP 객실 준비 API")
                .version("v1")
                .description("방마다 입실 가능 시각을 예측한다. 매니저 보드, 현장 상태 전이, 게스트 이른 입실 문의가 같은 계산을 쓴다."),
        )
        .components(Components().addSecuritySchemes("token", SecurityScheme().type(SecurityScheme.Type.APIKEY).`in`(SecurityScheme.In.HEADER).name(API_TOKEN_HEADER)))
        .addSecurityItem(SecurityRequirement().addList("token"))
        .servers(listOf(Server().url("/").description("같은 주소 (화면 서버를 거쳐 권한 확인)")))
}
