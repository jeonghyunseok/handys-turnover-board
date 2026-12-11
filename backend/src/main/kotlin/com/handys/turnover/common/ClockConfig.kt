package com.handys.turnover.common

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import java.time.Clock
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.concurrent.atomic.AtomicReference

/**
 * 모든 "현재 시각"은 주입된 [Clock] 에서 얻는다.
 * - 운영: 시스템 시계
 * - 데모(app.clock.mode=demo): 시뮬레이터가 하루를 빠르게 재생할 수 있도록 조작 가능한 시계
 */
@Configuration
class ClockConfig {
    @Bean
    @ConditionalOnProperty(name = ["app.clock.mode"], havingValue = "system", matchIfMissing = true)
    fun systemClock(): Clock = Clock.systemUTC()

    @Bean
    @ConditionalOnProperty(name = ["app.clock.mode"], havingValue = "demo")
    fun demoClock(): MutableClock = MutableClock(Instant.now())
}

class MutableClock(initial: Instant, private val zone: ZoneId = ZoneOffset.UTC) : Clock() {
    private val current = AtomicReference(initial)

    fun set(instant: Instant) = current.set(instant)

    override fun instant(): Instant = current.get()
    override fun getZone(): ZoneId = zone
    override fun withZone(zone: ZoneId): Clock = MutableClock(current.get(), zone)
}
