package com.handys.turnover.turnover.domain

import org.springframework.data.jpa.repository.JpaRepository
import java.time.LocalDate

interface TurnoverRepository : JpaRepository<Turnover, Long> {
    fun findByOutboundReservationId(reservationId: Long): Turnover?
    fun findByPropertyIdAndBusinessDate(propertyId: Long, businessDate: LocalDate): List<Turnover>
    fun findByPropertyIdAndBusinessDateIn(propertyId: Long, businessDates: Collection<LocalDate>): List<Turnover>
    fun findByPropertyIdAndBusinessDateBeforeAndStatusNot(propertyId: Long, businessDate: LocalDate, status: TurnoverStatus): List<Turnover>
    fun findByPropertyId(propertyId: Long): List<Turnover>
    fun deleteByPropertyId(propertyId: Long)
}

interface TurnoverEventRepository : JpaRepository<TurnoverEvent, Long> {
    fun findByTurnoverIdOrderByOccurredAtAscIdAsc(turnoverId: Long): List<TurnoverEvent>
    fun findByTurnoverIdInOrderByOccurredAtDescIdDesc(turnoverIds: Collection<Long>): List<TurnoverEvent>
    fun deleteByTurnoverIdIn(turnoverIds: Collection<Long>)
}
