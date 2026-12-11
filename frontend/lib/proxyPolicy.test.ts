import { test } from "node:test";
import assert from "node:assert/strict";
import { isAllowed } from "./proxyPolicy.ts";

test("화면에서 쓰는 API 는 통과", () => {
  assert.ok(isAllowed("GET", "properties"));
  assert.ok(isAllowed("GET", "properties/1/board"));
  assert.ok(isAllowed("GET", "properties/1/housekeepers/%EA%B9%80%ED%95%98%EB%8A%98/tasks"));
  assert.ok(isAllowed("POST", "turnovers/12/transitions"));
  assert.ok(isAllowed("PATCH", "reservations/3/schedule"));
});

test("화면에서 쓰지 않는 API 는 브라우저에서 호출할 수 없다", () => {
  assert.equal(isAllowed("POST", "reservations/import"), false, "PMS 일괄 적재는 스크립트 전용");
  assert.equal(isAllowed("PUT", "demo/clock"), false, "서버 시각 조작 금지");
  assert.equal(isAllowed("POST", "demo/properties/1/reset"), false);
  assert.equal(isAllowed("POST", "reservations/3/cancel"), false);
  assert.equal(isAllowed("DELETE", "turnovers/1"), false);
});

test("메서드가 다르거나 경로 조작이면 거절", () => {
  assert.equal(isAllowed("POST", "properties"), false);
  assert.equal(isAllowed("GET", "properties/1/../../actuator/env"), false);
  assert.equal(isAllowed("GET", "properties/1/housekeepers/a%2F..%2F..%2Fx/tasks"), false);
  assert.equal(isAllowed("GET", "turnovers/1abc"), false);
});
