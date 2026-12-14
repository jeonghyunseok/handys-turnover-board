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
    fun register(propertyId: Long, rawName: String, rawCode: String?, rawPhone: String, rawCompany: String?): HousekeeperContactView {
        if (!properties.existsById(propertyId)) throw NotFound("지점 $propertyId 없음")
        val name = rawName.trim().replace(SPACES, " ")
        if (!NAME.matches(name)) throw BadRequest("이름은 한글 또는 영문 1~20자")
        val phone = rawPhone.filter { it.isDigit() }
        if (!PHONE.matches(phone)) throw BadRequest("휴대폰 번호는 01로 시작하는 숫자 10~11자리")
        val company = rawCompany?.trim()?.replace(SPACES, " ")?.ifBlank { null }
        if (company != null && !COMPANY.matches(company)) throw BadRequest("소속은 한글, 영문, 숫자 1~40자")
        val code = rawCode?.trim()?.uppercase()?.ifBlank { null } ?: nextCode()
        if (!CODE.matches(code)) throw BadRequest("사번은 영문 대문자, 숫자, - 로 2~20자")
        val existing = housekeepers.findByCode(code)
        housekeepers.findByPropertyIdAndActiveTrueOrderByName(propertyId)
            .firstOrNull { it.phone == phone && it.code != code }
            ?.let { throw DomainRuleViolation("같은 전화번호로 등록된 사람: ${it.name} (${it.code})") }
        val saved = when {
            existing == null -> housekeepers.save(Housekeeper(propertyId, code, name, phone, company))
            existing.propertyId != propertyId -> throw DomainRuleViolation("다른 지점에서 쓰는 사번: $code")
            existing.active -> throw DomainRuleViolation("이미 등록된 사번: $code (${existing.name})")
            else -> existing.also {
                it.active = true
                it.name = name
                it.phone = phone
                it.company = company
            }
        }
        return HousekeeperContactView(saved.id, saved.code, saved.name, saved.phone, saved.company)
    }

    private fun nextCode(): String {
        val last = housekeepers.findTopByCodeStartingWithOrderByCodeDesc(AUTO_PREFIX)?.code
        val n = last?.removePrefix(AUTO_PREFIX)?.toIntOrNull() ?: 0
        return AUTO_PREFIX + (n + 1).toString().padStart(4, '0')
    }

    companion object {
        private const val AUTO_PREFIX = "HK"
        private val CODE = Regex("^[A-Z0-9][A-Z0-9-]{1,19}$")
        private val NAME = Regex("^[가-힣A-Za-z][가-힣A-Za-z ]{0,19}$")
        private val PHONE = Regex("^01[016789][0-9]{7,8}$")
        private val COMPANY = Regex("^[가-힣A-Za-z0-9][가-힣A-Za-z0-9 ()&.-]{0,39}$")
        private val SPACES = Regex("\\s+")
    }

    fun deactivate(propertyId: Long, id: Long) {
        val h = housekeepers.findById(id).filter { it.propertyId == propertyId && it.active }
            .orElseThrow { NotFound("하우스키퍼 $id 없음") }
        val open = turnovers.findByPropertyId(propertyId).count { it.assigneeCode == h.code && it.status != TurnoverStatus.READY }
        if (open > 0) throw DomainRuleViolation("배정된 객실 ${open}실, 담당을 먼저 바꿔야 합니다")
        h.active = false
    }
}
