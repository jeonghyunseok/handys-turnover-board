import { test } from "node:test";
import assert from "node:assert/strict";
import { duration, hhmm, kstIso, nextAction, reason } from "./format.ts";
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
});

function turnover(over: Partial<Turnover> = {}, risk: Partial<Turnover["risk"]> = {}): Turnover {
  return {
    id: 1,
    room: { id: 1, number: "801", type: "PENTHOUSE", typeLabel: "펜트하우스", floor: 8 },
    status: "DIRTY",
    statusLabel: "청소 대기",
    assignee: null,
    checkOutAt: "2026-12-14T02:00:00Z",
    nextCheckInAt: "2026-12-14T06:00:00Z",
    risk: {
      level: "ON_TRACK",
      label: "여유",
      deadline: "2026-12-14T05:45:00Z",
      projectedReadyAt: "2026-12-14T04:00:00Z",
      slackMinutes: 105,
      checkoutOverdue: false,
      ...risk,
    },
    readyAt: null,
    availableActions: [{ action: "START_CLEANING", label: "청소 시작" }],
    priority: 3,
    queueDelayMinutes: 0,
    deferred: false,
    version: 0,
    ...over,
  };
}

const NOW = "2026-12-14T03:20:00Z";

test("reason: 여유 있는 방은 설명하지 않는다", () => {
  assert.equal(reason(turnover(), NOW), null);
  assert.equal(reason(turnover({}, { level: "READY", label: "입실 가능" }), NOW), null);
});

test("reason: 늦는 방은 인력 대기라는 원인과 몇 분 늦는지를 말한다", () => {
  const t = turnover(
    { queueDelayMinutes: 55, deferred: true },
    { level: "CRITICAL", label: "늦음", projectedReadyAt: "2026-12-14T06:15:00Z", slackMinutes: -30 },
  );
  assert.equal(
    reason(t, NOW),
    "손이 빌 때까지 55분 기다려야 해서 예상 완료 15:15, 마감 14:45보다 30분 늦습니다. 다른 방을 지키려고 뒤로 미뤘습니다.",
  );
});

test("reason: 퇴실 지연은 예정 시각부터 지금까지", () => {
  const t = turnover({ status: "WAITING_CHECKOUT" }, { level: "AT_RISK", label: "빠듯함", slackMinutes: 40, checkoutOverdue: true });
  assert.equal(reason(t, NOW), "퇴실이 1시간 20분 늦어지고 있고 여유가 40분뿐입니다. 순번 3번으로 지금 시작해야 합니다.");
});

test("reason: 마감이 지난 방은 객실 변경을 안내", () => {
  assert.match(reason(turnover({}, { level: "BREACHED", label: "마감 지남" }), NOW)!, /객실 변경/);
});

test("nextAction: 상태마다 다음 할 일은 하나", () => {
  assert.equal(nextAction(turnover())?.action, "START_CLEANING");
  assert.equal(nextAction(turnover({ status: "READY", availableActions: [] })), null);
});
