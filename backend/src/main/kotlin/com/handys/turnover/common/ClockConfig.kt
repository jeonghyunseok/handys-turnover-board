package com.handys.turnover.common

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import java.time.Clock
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.concurrent.atomic.AtomicReference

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
