package com.handys.turnover

import com.handys.turnover.common.SecurityProperties
import com.handys.turnover.turnover.domain.CapacityPlanner
import com.handys.turnover.turnover.domain.RiskCalculator
import com.handys.turnover.turnover.domain.SlaPolicy
import org.springframework.boot.autoconfigure.SpringBootApplication
import org.springframework.boot.context.properties.EnableConfigurationProperties
import org.springframework.boot.runApplication
import org.springframework.context.annotation.Bean
import org.springframework.scheduling.annotation.EnableScheduling

@SpringBootApplication
@EnableScheduling
@EnableConfigurationProperties(SlaPolicy::class, SecurityProperties::class)
class TurnoverApplication {
    @Bean
    fun riskCalculator(policy: SlaPolicy) = RiskCalculator(policy)

    @Bean
    fun capacityPlanner(policy: SlaPolicy, calculator: RiskCalculator) = CapacityPlanner(policy, calculator)
}

fun main(args: Array<String>) {
    runApplication<TurnoverApplication>(*args)
}
