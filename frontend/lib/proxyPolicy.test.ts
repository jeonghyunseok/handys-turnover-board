import { test } from "node:test";
import assert from "node:assert/strict";
import { isAllowed } from "./proxyPolicy.ts";

test("화면에서 쓰는 API 는 통과", () => {
  assert.ok(isAllowed("GET", "properties"));
  assert.ok(isAllowed("GET", "properties/1/board"));
  assert.ok(
    isAllowed(
      "GET",
      "properties/1/housekeepers/HK0001/tasks",
    ),
  );
  assert.ok(isAllowed("POST", "turnovers/12/transitions"));
});

test("화면에서 쓰지 않는 API 는 브라우저에서 호출할 수 없다", () => {
  assert.equal(
    isAllowed("POST", "reservations/import"),
    false,
    "PMS 일괄 적재는 스크립트 전용",
  );
  assert.equal(isAllowed("PUT", "demo/clock"), false, "서버 시각 조작 금지");
  assert.equal(
    isAllowed("POST", "guest/early-checkin/quote"),
    false,
    "이른 입실 답변은 메신저 봇(서버) 전용",
  );
  assert.equal(isAllowed("POST", "demo/properties/1/reset"), false);
  assert.equal(
    isAllowed("GET", "properties/1/rooms"),
    false,
    "화면이 안 쓰는 기준 데이터도 닫는다",
  );
  assert.equal(isAllowed("DELETE", "turnovers/1"), false);
});

test("메서드가 다르거나 경로 조작이면 거절", () => {
  assert.equal(isAllowed("POST", "properties"), false);
  assert.equal(isAllowed("GET", "properties/1/../../actuator/env"), false);
  assert.equal(
    isAllowed("GET", "properties/1/housekeepers/a%2F..%2F..%2Fx/tasks"),
    false,
  );
  assert.equal(isAllowed("GET", "turnovers/1abc"), false);
});

test("역할마다 열리는 API 가 다르다", () => {
  assert.equal(
    isAllowed("GET", "properties/1/board", "HOUSEKEEPER"),
    false,
    "하우스키퍼는 전체 현황 대신 내 작업만",
  );
  assert.ok(
    isAllowed("GET", "properties/1/housekeepers/HK0001/tasks", "HOUSEKEEPER"),
  );
  assert.equal(
    isAllowed("POST", "turnovers/1/assignee", "HOUSEKEEPER"),
    false,
    "담당 변경은 매니저만",
  );
  assert.ok(isAllowed("POST", "properties/1/housekeepers", "MANAGER"));
  assert.equal(
    isAllowed("POST", "properties/1/housekeepers", "HOUSEKEEPER"),
    false,
    "직원 등록은 매니저만",
  );
  assert.ok(isAllowed("DELETE", "properties/1/housekeepers/3", "ADMIN"));
  assert.equal(
    isAllowed("DELETE", "properties/1/housekeepers/abc", "ADMIN"),
    false,
  );
});

test("일괄 처리와 연락처는 역할에 맞게만 열린다", () => {
  assert.ok(isAllowed("POST", "turnovers/bulk/status", "MANAGER"));
  assert.equal(isAllowed("POST", "turnovers/bulk/status", "HOUSEKEEPER"), false);
  assert.ok(isAllowed("POST", "turnovers/bulk/transitions", "HOUSEKEEPER"));
  assert.equal(isAllowed("POST", "turnovers/bulk/transitions", "MANAGER"), false);
  assert.ok(isAllowed("GET", "properties/1/housekeepers/contacts", "MANAGER"));
  assert.equal(
    isAllowed("GET", "properties/1/housekeepers/contacts", "HOUSEKEEPER"),
    false,
    "전화번호는 매니저만",
  );
  assert.ok(isAllowed("POST", "properties/1/assignments/repeat", "ADMIN"));
  assert.equal(
    isAllowed("GET", "properties/1/housekeepers/%EA%B9%80/tasks", "HOUSEKEEPER"),
    false,
    "사번 형식이 아니면 거절",
  );
});
