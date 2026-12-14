import { test } from "node:test";
import assert from "node:assert/strict";
import {
  companyName,
  formatPhone,
  isCompanyName,
  isPersonName,
  isPhone,
  isStaffCode,
  personName,
  phoneDigits,
  reasonText,
  roomQuery,
  staffCode,
} from "./inputRules.ts";

test("숫자만 들어가는 칸은 숫자 외 글자를 버린다", () => {
  assert.equal(roomQuery("301호'; drop"), "301");
  assert.equal(phoneDigits("010-1234-5678 ext"), "01012345678");
  assert.equal(formatPhone("01012345678"), "010-1234-5678");
  assert.equal(formatPhone("0101234567"), "010-123-4567");
  assert.ok(isPhone("01012345678"));
  assert.ok(!isPhone("0212345678"));
});

test("이름은 한글과 영문만, 입력 중인 자모는 남긴다", () => {
  assert.equal(personName("김하늘1<script>"), "김하늘script");
  assert.equal(personName("ㄱ"), "ㄱ");
  assert.equal(personName("Nguyen  Van An"), "Nguyen Van An");
  assert.ok(isPersonName("김하늘"));
  assert.ok(isPersonName("Nguyen Van An"));
  assert.ok(!isPersonName("ㄱ"));
  assert.ok(!isPersonName(" "));
});

test("사번, 소속, 사유는 허용한 글자와 길이만", () => {
  assert.equal(staffCode("hk-0001'--"), "HK-0001--");
  assert.ok(isStaffCode(""));
  assert.ok(!isStaffCode("-A"));
  assert.equal(companyName("한빛 클린<b>"), "한빛 클린b");
  assert.ok(isCompanyName("한빛 클린(주)"));
  assert.ok(!isCompanyName("<script>"));
  assert.equal(reasonText("a\u0000b\nc"), "abc");
  assert.equal(reasonText("가".repeat(150)).length, 100);
});
