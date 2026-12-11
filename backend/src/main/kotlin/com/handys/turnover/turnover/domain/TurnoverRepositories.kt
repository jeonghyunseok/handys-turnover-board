package com.handys.turnover.turnover.domain

import org.springframework.data.jpa.repository.JpaRepository
import java.time.LocalDate

interface TurnoverRepository : JpaRepository<Turnover, Long> {
    fun findByOutboundReservationId(reservationId: Long): Turnover?
    fun findByPropertyIdAndBusinessDate(propertyId: Long, businessDate: LocalDate): List<Turnover>
    fun findByPropertyIdAndBusinessDateBetween(propertyId: Long, from: LocalDate, to: LocalDate): List<Turnover>
    fun findByBusinessDateBetweenAndStatusNot(from: LocalDate, to: LocalDate, status: TurnoverStatus): List<Turnover>
    fun deleteByPropertyId(propertyId: Long)
}

interface TurnoverEventRepository : JpaRepository<TurnoverEvent, Long> {
    fun findByTurnoverIdOrderByOccurredAtAscIdAsc(turnoverId: Long): List<TurnoverEvent>
    fun findByTurnoverIdIn(turnoverIds: Collection<Long>): List<TurnoverEvent>
    fun deleteByTurnoverIdIn(turnoverIds: Collection<Long>)
}
