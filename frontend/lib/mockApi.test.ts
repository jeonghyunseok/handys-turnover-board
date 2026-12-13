import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MockServer, tasksFor } from "./mock/mockApi.ts";
import type { Board, Housekeeper } from "./types.ts";

const snapshot = () =>
  JSON.parse(readFileSync("public/mock/snapshot.json", "utf8"));

test("목업은 저장된 응답을 돌려주고 없는 날짜는 빈 현황을 준다", () => {
  const server = new MockServer(snapshot());
  const today = server.handle("GET", "/api/properties/1/board").body as Board;
  assert.ok(today.turnovers.length > 0);
  const far = server.handle("GET", "/api/properties/1/board?date=2020-01-01")
    .body as Board;
  assert.equal(far.date, "2020-01-01");
  assert.equal(far.turnovers.length, 0);
  assert.equal(server.handle("GET", "/api/unknown").status, 404);
});

test("목업 배정과 상태 변경은 현황, 작업 목록, 변경 기록에 함께 반영된다", () => {
  const server = new MockServer(snapshot());
  const board = server.handle("GET", "/api/properties/1/board").body as Board;
  const dirty = board.turnovers.find((t) => t.status === "DIRTY")!;
  server.handle(
    "POST",
    `/api/turnovers/${dirty.id}/assignee`,
    JSON.stringify({ assignee: "신규", reason: "테스트" }),
  );
  const res = server.handle(
    "POST",
    `/api/turnovers/${dirty.id}/transitions`,
    JSON.stringify({ action: "START_CLEANING" }),
  );
  assert.equal(res.status, 200);
  const after = server.handle("GET", "/api/properties/1/board").body as Board;
  const changed = after.turnovers.find((t) => t.id === dirty.id)!;
  assert.equal(changed.status, "CLEANING");
  assert.equal(changed.assignee, "신규");
  assert.equal(tasksFor(after, "신규")[0]?.id, dirty.id);
  const again = server.handle(
    "POST",
    `/api/turnovers/${dirty.id}/transitions`,
    JSON.stringify({ action: "START_CLEANING" }),
  );
  assert.equal(again.status, 409);
  const events = server.handle("GET", "/api/properties/1/events").body as {
    turnoverId: number;
  }[];
  assert.equal(events[0]?.turnoverId, dirty.id);
});

test("목업 하우스키퍼 등록은 중복을 막고, 배정이 남은 직원은 제외할 수 없다", () => {
  const server = new MockServer(snapshot());
  const path = "/api/properties/1/housekeepers";
  const added = server.handle("POST", path, JSON.stringify({ name: "한서윤" }))
    .body as Housekeeper;
  assert.equal(
    server.handle("POST", path, JSON.stringify({ name: "한서윤" })).status,
    409,
  );
  assert.equal(server.handle("DELETE", `${path}/${added.id}`).status, 200);
  const board = server.handle("GET", "/api/properties/1/board").body as Board;
  const busy = board.turnovers.find((t) => t.assignee && t.status !== "READY")!;
  const staff = server.handle("GET", path).body as Housekeeper[];
  const person = staff.find((h) => h.name === busy.assignee)!;
  assert.equal(server.handle("DELETE", `${path}/${person.id}`).status, 409);
});
