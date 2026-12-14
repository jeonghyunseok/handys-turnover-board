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
  server.handle(
    "POST",
    "/api/properties/1/housekeepers",
    JSON.stringify({ name: "신규", code: "HK9001", phone: "01090009001" }),
  );
  const board = server.handle("GET", "/api/properties/1/board").body as Board;
  const dirty = board.turnovers.find((t) => t.status === "DIRTY")!;
  server.handle(
    "POST",
    `/api/turnovers/${dirty.id}/assignee`,
    JSON.stringify({ assigneeCode: "HK9001", reason: "테스트" }),
  );
  const res = server.handle(
    "POST",
    `/api/turnovers/${dirty.id}/transitions`,
    JSON.stringify({ action: "START_CLEANING" }),
    "HK9001",
  );
  assert.equal(res.status, 200);
  const after = server.handle("GET", "/api/properties/1/board").body as Board;
  const changed = after.turnovers.find((t) => t.id === dirty.id)!;
  assert.equal(changed.status, "CLEANING");
  assert.equal(changed.assignee, "신규");
  assert.equal(changed.assigneeCode, "HK9001");
  assert.equal(tasksFor(after, "HK9001")[0]?.id, dirty.id);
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
  const added = server.handle(
    "POST",
    path,
    JSON.stringify({ name: "한서윤", phone: "010-9000-0001" }),
  ).body as Housekeeper;
  assert.match(added.code, /^HK\d{4}$/);
  const twin = server.handle(
    "POST",
    path,
    JSON.stringify({ name: "한서윤", phone: "01090000002" }),
  );
  assert.equal(twin.status, 200, "같은 이름도 번호가 다르면 등록");
  assert.equal(
    server.handle(
      "POST",
      path,
      JSON.stringify({ name: "다른이름", phone: "01090000001" }),
    ).status,
    409,
    "같은 번호는 한 사람만",
  );
  assert.equal(
    server.handle("POST", path, JSON.stringify({ name: "홍길동1", phone: "01090000003" })).status,
    400,
  );
  assert.equal(
    server.handle(
      "POST",
      path,
      JSON.stringify({ name: "다른사람", code: added.code, phone: "01090000004" }),
    ).status,
    409,
  );
  assert.equal(server.handle("DELETE", `${path}/${added.id}`).status, 200);
  const board = server.handle("GET", "/api/properties/1/board").body as Board;
  const busy = board.turnovers.find((t) => t.assignee && t.status !== "READY")!;
  const staff = server.handle("GET", path).body as Housekeeper[];
  const person = staff.find((h) => h.code === busy.assigneeCode)!;
  assert.equal(server.handle("DELETE", `${path}/${person.id}`).status, 409);
});

test("목업 되돌리기는 완료 후 정해진 시간 안에만 된다", () => {
  const server = new MockServer(snapshot());
  const board = server.handle("GET", "/api/properties/1/board").body as Board;
  const cleaning = board.turnovers.find((t) => t.status === "CLEANING")!;
  const done = server.handle(
    "POST",
    `/api/turnovers/${cleaning.id}/transitions`,
    JSON.stringify({ action: "FINISH_CLEANING" }),
  ).body as Board["turnovers"][number];
  assert.equal(done.reopenable, true);
  const old = board.turnovers.find(
    (t) => t.status === "READY" && !t.reopenable,
  );
  if (old)
    assert.equal(
      server.handle(
        "POST",
        `/api/turnovers/${old.id}/transitions`,
        JSON.stringify({ action: "REOPEN" }),
      ).status,
      409,
    );
  assert.equal(
    server.handle(
      "POST",
      `/api/turnovers/${cleaning.id}/transitions`,
      JSON.stringify({ action: "REOPEN" }),
    ).status,
    200,
  );
});

test("목업 상태 직접 변경은 사유가 있어야 하고 변경 기록에 남는다", () => {
  const server = new MockServer(snapshot());
  const board = server.handle("GET", "/api/properties/1/board").body as Board;
  const waiting = board.turnovers.find((t) => t.status === "WAITING_CHECKOUT")!;
  const url = `/api/turnovers/${waiting.id}/status`;
  assert.equal(
    server.handle("POST", url, JSON.stringify({ status: "READY" })).status,
    400,
  );
  assert.equal(
    server.handle(
      "POST",
      url,
      JSON.stringify({ status: "WAITING_CHECKOUT", reason: "확인" }),
    ).status,
    409,
  );
  const done = server.handle(
    "POST",
    url,
    JSON.stringify({
      status: "READY",
      reason: "현장 확인",
      assigneeCode: "HK0002",
    }),
  );
  assert.equal(done.status, 200);
  const after = server.handle("GET", "/api/properties/1/board").body as Board;
  const room = after.turnovers.find((t) => t.id === waiting.id)!;
  assert.equal(room.status, "READY");
  assert.equal(room.assigneeCode, "HK0002");
  const events = server.handle("GET", "/api/properties/1/events").body as {
    type: string;
    label: string;
    note: string | null;
  }[];
  assert.equal(events[0]?.type, "STATUS_CHANGE");
  assert.equal(events[0]?.note, "현장 확인");
  assert.equal(events[0]?.label, "입실 가능으로 변경");
});

test("목업 일괄 처리는 되는 방만 바꾸고 안 되는 방은 이유와 함께 돌려준다", () => {
  const server = new MockServer(snapshot());
  const board = server.handle("GET", "/api/properties/1/board").body as Board;
  const open = board.turnovers.filter((t) => t.status !== "READY");
  const ids = open.map((t) => t.id);
  const missingReason = server.handle(
    "POST",
    "/api/turnovers/bulk/status",
    JSON.stringify({ ids, status: "READY", reason: "" }),
  );
  assert.equal(missingReason.status, 400);
  const res = server.handle(
    "POST",
    "/api/turnovers/bulk/status",
    JSON.stringify({ ids, status: "READY", reason: "현장 확인" }),
  ).body as { done: number[]; failed: unknown[] };
  assert.equal(res.done.length + res.failed.length, ids.length);
  const after = server.handle("GET", "/api/properties/1/board").body as Board;
  for (const id of res.done)
    assert.equal(after.turnovers.find((t) => t.id === id)?.status, "READY");

  const mine = board.turnovers.find(
    (t) => t.assigneeCode && t.status === "DIRTY",
  );
  const other = board.turnovers.find(
    (t) => t.assigneeCode && mine && t.assigneeCode !== mine.assigneeCode,
  );
  if (mine && other) {
    const fresh = new MockServer(snapshot());
    const result = fresh.handle(
      "POST",
      "/api/turnovers/bulk/transitions",
      JSON.stringify({ ids: [mine.id, other.id], action: "FINISH_CLEANING" }),
      mine.assigneeCode!,
    ).body as { done: number[]; failed: { id: number }[] };
    assert.deepEqual(result.done, [mine.id]);
    assert.equal(result.failed[0]?.id, other.id);
  }
});
