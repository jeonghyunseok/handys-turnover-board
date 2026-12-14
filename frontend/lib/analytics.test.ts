import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanParams } from "./analytics.ts";

test("GA 로는 숫자, 참거짓, 영문 코드값만 보낸다", () => {
  assert.deepEqual(
    cleanParams({
      role: "MANAGER",
      count: 3,
      past_date: false,
      status: "김하늘 01012345678",
      action: "READY<script>",
      failed: Number.NaN,
    }),
    { role: "MANAGER", count: 3, past_date: false },
  );
});
