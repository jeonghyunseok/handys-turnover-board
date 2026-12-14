package com.handys.turnover.property.domain

import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.EnumType
import jakarta.persistence.Enumerated
import jakarta.persistence.GeneratedValue
import jakarta.persistence.GenerationType
import jakarta.persistence.Id
import jakarta.persistence.Table
import org.springframework.data.jpa.repository.JpaRepository
import java.time.ZoneId

@Entity
@Table(name = "property")
class Property(
    @Column(nullable = false, unique = true)
    val code: String,
    @Column(nullable = false)
    val name: String,
    @Column(nullable = false)
    val timezone: String = "Asia/Seoul",
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    val id: Long = 0,
) {
    val zoneId: ZoneId get() = ZoneId.of(timezone)
}

@Entity
@Table(name = "room")
class Room(
    @Column(name = "property_id", nullable = false)
    val propertyId: Long,
    @Column(nullable = false)
    val number: String,
    @Enumerated(EnumType.STRING)
    @Column(name = "room_type", nullable = false)
    val roomType: RoomType,
    @Column(nullable = false)
    val floor: Int,
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    val id: Long = 0,
)

@Entity
@Table(name = "housekeeper")
class Housekeeper(
    @Column(name = "property_id", nullable = false)
    val propertyId: Long,
    @Column(nullable = false, unique = true, length = 20)
    val code: String,
    @Column(nullable = false)
    var name: String,
    @Column(length = 11)
    var phone: String? = null,
    @Column(length = 40)
    var company: String? = null,
    @Column(nullable = false)
    var active: Boolean = true,
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    val id: Long = 0,
)

interface PropertyRepository : JpaRepository<Property, Long> {
    fun findByCode(code: String): Property?
}

interface RoomRepository : JpaRepository<Room, Long> {
    fun findByPropertyId(propertyId: Long): List<Room>
    fun findByPropertyIdAndNumber(propertyId: Long, number: String): Room?
}

interface HousekeeperRepository : JpaRepository<Housekeeper, Long> {
    fun findByPropertyIdAndActiveTrueOrderByName(propertyId: Long): List<Housekeeper>
    fun findByPropertyId(propertyId: Long): List<Housekeeper>
    fun findByCode(code: String): Housekeeper?
    fun findByPropertyIdAndCodeAndActiveTrue(propertyId: Long, code: String): Housekeeper?
    fun findTopByCodeStartingWithOrderByCodeDesc(prefix: String): Housekeeper?
}
