package com.handys.turnover.property.application

import com.handys.turnover.common.BadRequest
import com.handys.turnover.common.DomainRuleViolation
import com.handys.turnover.common.NotFound
import com.handys.turnover.property.domain.Housekeeper
import com.handys.turnover.property.domain.HousekeeperRepository
import com.handys.turnover.property.domain.PropertyRepository
import com.handys.turnover.turnover.domain.TurnoverRepository
import com.handys.turnover.turnover.domain.TurnoverStatus
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional

@Service
@Transactional
class HousekeeperCommandService(
    private val properties: PropertyRepository,
    private val housekeepers: HousekeeperRepository,
    private val turnovers: TurnoverRepository,
) {
    fun register(propertyId: Long, rawName: String): HousekeeperView {
        if (!properties.existsById(propertyId)) throw NotFound("지점 $propertyId 없음")
        val name = rawName.trim()
        if (name.isEmpty() || name.length > 20) throw BadRequest("이름은 1~20자")
        val existing = housekeepers.findByPropertyIdAndName(propertyId, name)
        val saved = when {
            existing == null -> housekeepers.save(Housekeeper(propertyId, name))
            existing.active -> throw DomainRuleViolation("이미 등록된 하우스키퍼: $name")
            else -> existing.also { it.active = true }
        }
        return HousekeeperView(saved.id, saved.name)
    }

    fun deactivate(propertyId: Long, id: Long) {
        val h = housekeepers.findById(id).filter { it.propertyId == propertyId && it.active }
            .orElseThrow { NotFound("하우스키퍼 $id 없음") }
        val open = turnovers.findByPropertyId(propertyId).count { it.assignee == h.name && it.status != TurnoverStatus.READY }
        if (open > 0) throw DomainRuleViolation("배정된 객실 ${open}실, 담당을 먼저 바꿔야 합니다")
        h.active = false
    }
}
