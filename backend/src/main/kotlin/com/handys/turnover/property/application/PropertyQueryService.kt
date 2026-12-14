package com.handys.turnover.property.application

import com.handys.turnover.common.NotFound
import com.handys.turnover.property.domain.HousekeeperRepository
import com.handys.turnover.property.domain.PropertyRepository
import com.handys.turnover.property.domain.RoomRepository
import com.handys.turnover.turnover.application.RoomView
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional

data class PropertyView(val id: Long, val code: String, val name: String, val timezone: String, val roomCount: Int)
data class HousekeeperView(val id: Long, val code: String, val name: String)
data class HousekeeperContactView(val id: Long, val code: String, val name: String, val phone: String?, val company: String?)

@Service
@Transactional(readOnly = true)
class PropertyQueryService(
    private val properties: PropertyRepository,
    private val rooms: RoomRepository,
    private val housekeepers: HousekeeperRepository,
) {
    fun list(): List<PropertyView> {
        val roomCounts = rooms.findAll().groupingBy { it.propertyId }.eachCount()
        return properties.findAll().sortedBy { it.id }.map {
            PropertyView(it.id, it.code, it.name, it.timezone, roomCounts[it.id] ?: 0)
        }
    }

    fun rooms(propertyId: Long): List<RoomView> {
        ensureExists(propertyId)
        return rooms.findByPropertyId(propertyId).sortedBy { it.number }.map { RoomView.of(it) }
    }

    fun housekeepers(propertyId: Long): List<HousekeeperView> {
        ensureExists(propertyId)
        return housekeepers.findByPropertyIdAndActiveTrueOrderByName(propertyId).map { HousekeeperView(it.id, it.code, it.name) }
    }

    fun contacts(propertyId: Long): List<HousekeeperContactView> {
        ensureExists(propertyId)
        return housekeepers.findByPropertyIdAndActiveTrueOrderByName(propertyId).map { HousekeeperContactView(it.id, it.code, it.name, it.phone, it.company) }
    }

    private fun ensureExists(propertyId: Long) {
        if (!properties.existsById(propertyId)) throw NotFound("지점 $propertyId 없음")
    }
}
