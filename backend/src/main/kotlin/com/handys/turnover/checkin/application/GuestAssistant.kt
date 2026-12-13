package com.handys.turnover.checkin.application

import com.fasterxml.jackson.databind.ObjectMapper
import com.handys.turnover.checkin.domain.EarlyCheckInAnswer
import com.handys.turnover.checkin.domain.RequestedTimeParser
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.stereotype.Service
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration
import java.time.LocalTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter

data class AssistantReply(
    val text: String,
    val quote: EarlyCheckInQuote?,

    val suggestions: List<String>,

    val parsedBy: String,
)

@Service
class GuestAssistant(
    private val earlyCheckIn: EarlyCheckInService,
    private val mapper: ObjectMapper,
    @Value("\${app.ai.gemini-api-key:}") private val geminiKey: String,
    @Value("\${app.ai.gemini-model:gemini-2.5-flash}") private val geminiModel: String,
) {
    private val log = LoggerFactory.getLogger(javaClass)
    private val http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).build()
    private val hhmm = DateTimeFormatter.ofPattern("HH:mm").withZone(ZoneId.of("Asia/Seoul"))

    fun reply(reservationCode: String, message: String): AssistantReply {
        val reservation = earlyCheckIn.findReservation(reservationCode)
        val (intent, time, by) = understand(message)
        if (!intent) {
            earlyCheckIn.handOff(reservationCode)
            return AssistantReply("이 문의는 직원에게 전달할게요. 이른 입실은 여기서 바로 확인해 드릴 수 있어요.", null, listOf("1시에 들어가도 되나요?"), by)
        }
        if (time == null) {
            return AssistantReply(
                "몇 시에 들어오고 싶으세요? 정규 체크인은 ${hhmm.format(reservation.checkInAt)}예요.",
                null,
                listOf("12시", "1시", "2시"),
                by,
            )
        }
        val q = earlyCheckIn.quote(reservationCode, time)
        val ready = q.predictedReadyAt?.let { "${q.roomNumber}호는 앞 손님이 나간 뒤 청소가 ${hhmm.format(it)}쯤 끝나요." } ?: ""
        val text = when (q.answer) {
            EarlyCheckInAnswer.AVAILABLE -> "${hhmm.format(q.requestedAt)}에 들어오셔도 돼요. $ready".trim()
            EarlyCheckInAnswer.LATER -> "${hhmm.format(q.requestedAt)}은 어렵고, ${hhmm.format(q.offeredAt)}부터 가능해요. $ready".trim()
            EarlyCheckInAnswer.REGULAR -> "오늘은 정규 체크인 ${hhmm.format(q.regularCheckInAt)}부터 가능해요. 앞 손님 퇴실과 다른 방 청소 일정을 함께 보고 드리는 답이에요."
            EarlyCheckInAnswer.HANDOFF -> "직원에게 전달할게요."
        }
        val suggestions = when (q.answer) {
            EarlyCheckInAnswer.LATER, EarlyCheckInAnswer.REGULAR -> listOf("${hhmm.format(q.offeredAt)}에 갈게요", "다른 문의")
            else -> listOf("다른 문의")
        }
        return AssistantReply(phrase(message, text), q, suggestions, by)
    }

    private fun phrase(message: String, draft: String): String {
        if (geminiKey.isBlank()) return draft
        val times = TIME.findAll(draft).map { it.value }.toSet()
        val prompt = """
            어반스테이 게스트 문의에 답하는 상담원이다. 아래 초안의 사실만 써서 두 문장 이내 존댓말로 다시 써라.
            시각 숫자는 초안 그대로 쓰고, 초안에 없는 정보(가격, 주차, 시설)는 만들지 마라. 답 문장만 출력한다.
            게스트: ${message.take(300)}
            초안: $draft
        """.trimIndent()
        return runCatching { generate(prompt, json = false).trim() }
            .getOrNull()
            ?.takeIf { it.isNotBlank() && it.length <= 300 && TIME.findAll(it).map { m -> m.value }.toSet() == times }
            ?: draft
    }

    private data class Understanding(val earlyCheckIn: Boolean, val time: LocalTime?, val by: String)

    private fun understand(message: String): Understanding {
        if (geminiKey.isNotBlank()) {
            runCatching { return askGemini(message) }.onFailure { log.warn("AI 해석 실패, 규칙 해석기로 대신함: {}", it.message) }
        }
        return Understanding(RequestedTimeParser.looksLikeEarlyCheckIn(message), RequestedTimeParser.parse(message), "RULE")
    }

    private fun askGemini(message: String): Understanding {
        val prompt = """
            숙소 게스트 메시지를 읽고 JSON 만 답하라.
            earlyCheckIn: 정규 시각보다 일찍 입실하고 싶다는 문의인가 (true/false)
            time: 원하는 입실 시각 24시간제 "HH:mm", 없으면 null. 오전/오후가 없고 1~7시면 오후로 본다.
            메시지: ${message.take(300)}
        """.trimIndent()
        val json = mapper.readTree(generate(prompt, json = true))
        val time = json.get("time")?.takeIf { it.isTextual }?.asText()?.let { runCatching { LocalTime.parse(it) }.getOrNull() }
        return Understanding(json.get("earlyCheckIn")?.asBoolean() ?: false, time, "LLM")
    }

    private fun generate(prompt: String, json: Boolean): String {
        val config = if (json) mapOf("responseMimeType" to "application/json", "temperature" to 0) else mapOf("temperature" to 0.3)
        val body = mapper.writeValueAsString(
            mapOf(
                "contents" to listOf(mapOf("parts" to listOf(mapOf("text" to prompt)))),
                "generationConfig" to config,
            ),
        )
        val req = HttpRequest.newBuilder(URI("https://generativelanguage.googleapis.com/v1beta/models/$geminiModel:generateContent"))
            .header("Content-Type", "application/json")
            .header("x-goog-api-key", geminiKey)
            .timeout(Duration.ofSeconds(8))
            .POST(HttpRequest.BodyPublishers.ofString(body))
            .build()
        val res = http.send(req, HttpResponse.BodyHandlers.ofString())
        check(res.statusCode() == 200) { "HTTP ${res.statusCode()}" }
        return mapper.readTree(res.body()).at("/candidates/0/content/parts/0/text").asText()
    }

    private companion object {
        val TIME = Regex("""\d{1,2}:\d{2}""")
    }
}
