import { test } from "node:test";
import assert from "node:assert/strict";
import { WORDS } from "./i18n.ts";

test("모든 언어가 같은 항목을 가진다", () => {
  const keys = (o: object) => Object.keys(o).sort().join(",");
  const base = WORDS.ko;
  for (const [lang, w] of Object.entries(WORDS)) {
    assert.equal(keys(w), keys(base), lang);
    assert.equal(keys(w.status), keys(base.status), lang);
    assert.equal(keys(w.risk), keys(base.risk), lang);
    assert.equal(keys(w.action), keys(base.action), lang);
    assert.equal(keys(w.door), keys(base.door), lang);
    assert.equal(keys(w.roomType), keys(base.roomType), lang);
    assert.ok(w.bulkDone(2, ["301"]).includes("301"), lang);
  }
});
