import { test } from "node:test";
import assert from "node:assert/strict";
import { duration, hhmm, kstDate, kstIso, primaryAction, riskReasons } from "./format.ts";
import type { Turnover } from "./types.ts";

test("duration: 분/시간 표기와 음수", () => {
  assert.equal(duration(45), "45분");
  assert.equal(duration(60), "1시간");
  assert.equal(duration(125), "2시간 5분");
  assert.equal(duration(-25), "-25분");
  assert.equal(duration(null), "-");
});

test("KST 변환", () => {
  assert.equal(kstIso("2026-12-14", "11:00"), "2026-12-14T02:00:00.000Z");
  assert.equal(hhmm("2026-12-14T02:00:00Z"), "11:00");
  assert.equal(kstDate("2026-12-13T16:30:00Z"), "2026-12-14");
});

function turnover(over: Partial<Turnover> = {}): Turnover {
  return {
    id: 1,
    businessDate: "2026-12-14",
    room: { id: 1, number: "301", type: "STUDIO", typeLabel: "스튜디오", floor: 3 },
    status: "DIRTY",
    statusLabel: "청소 대기",
    assignee: null,
    outbound: { reservationId: 1, externalId: "A", guest: "홍*동", channel: "AIRBNB", channelLabel: "Airbnb", checkInAt: "2026-12-13T06:00:00Z", checkOutAt: "2026-12-14T02:00:00Z" },
    inbound: null,
    risk: {
      level: "AT_RISK", label: "주의", rank: 2, deadline: "2026-12-14T05:45:00Z", projectedReadyAt: "2026-12-14T05:00:00Z",
      slackMinutes: 45, remainingWorkMinutes: 50, checkoutOverdue: false, readyLate: false,
    },
    checkedOutAt: "2026-12-14T02:00:00Z",
    cleaningStartedAt: null,
    cleaningFinishedAt: null,
    readyAt: null,
    blockedReason: null,
    inspectionRejectCount: 0,
    availableActions: [
      { action: "START_CLEANING", label: "청소 시작" },
      { action: "REPORT_ISSUE", label: "이슈 보고" },
    ],
    priority: 2,
    queueDelayMinutes: 0,
    deferred: false,
    unsalvageable: false,
    version: 0,
    ...over,
  };
}

test("riskReasons: 이슈·퇴실 지연·대기·마감 순으로 사람이 읽는 이유를 만든다", () => {
  const t = turnover({
    status: "BLOCKED",
    blockedReason: "욕실 배수 불량",
    queueDelayMinutes: 30,
    risk: { ...turnover().risk, level: "CRITICAL", slackMinutes: -10, projectedReadyAt: "2026-12-14T05:55:00Z" },
  });
  const r = riskReasons(t, "2026-12-14T03:00:00Z");
  assert.equal(r[0], "이슈: 욕실 배수 불량");
  assert.ok(!r.some((x) => x.startsWith("인력 대기")), "막힌 방에는 대기 사유를 붙이지 않는다");
  assert.equal(r.at(-1), "예상 완료 14:55 > 마감 14:45");
});

test("riskReasons: 퇴실 지연은 예정 시각부터 지금까지", () => {
  const t = turnover({ status: "WAITING_CHECKOUT", risk: { ...turnover().risk, checkoutOverdue: true } });
  assert.equal(riskReasons(t, "2026-12-14T02:40:00Z")[0], "퇴실 지연 40분 (예정 11:00)");
});

test("riskReasons: 후순위 조정과 여유", () => {
  const r = riskReasons(turnover({ deferred: true, queueDelayMinutes: 75 }), "2026-12-14T02:10:00Z");
  assert.deepEqual(r, ["후순위로 조정됨 · 인력 추가 시 해결 가능", "인력 대기 1시간 15분", "여유 45분 (마감 14:45)"]);
});

test("primaryAction: 이슈 보고가 아닌 첫 작업", () => {
  assert.equal(primaryAction(turnover())?.action, "START_CLEANING");
  assert.equal(primaryAction(turnover({ availableActions: [{ action: "PASS_INSPECTION", label: "점검 통과" }, { action: "REJECT_INSPECTION", label: "점검 반려" }] }))?.action, "PASS_INSPECTION");
  assert.equal(primaryAction(turnover({ availableActions: [] })), null);
});

test("riskReasons: 지금 시작해도 늦는 방은 인력 추가가 아니라 객실 변경을 안내", () => {
  const r = riskReasons(turnover({ deferred: true, unsalvageable: true }), "2026-12-14T02:10:00Z");
  assert.equal(r[0], "지금 시작해도 마감 초과 · 객실 변경 또는 게스트 안내 필요");
});
