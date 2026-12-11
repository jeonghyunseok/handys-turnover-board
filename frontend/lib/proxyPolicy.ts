/**
 * BFF 프록시가 브라우저에 열어 주는 API 목록 (허용 목록 방식).
 *
 * 백엔드는 서비스 토큰을 가진 호출만 받는다. 토큰은 Next 서버만 갖고 있고, 브라우저 요청은
 * 이 목록에 있는 것만 토큰을 붙여 전달한다. 예약 일괄 적재(PMS 동기화)나 데모 API 처럼
 * 화면에서 쓰지 않는 기능은 브라우저에서 아예 호출할 수 없다.
 */
const ID = "\\d{1,12}";
const NAME = "[^/]{1,150}"; // 퍼센트 인코딩된 하우스키퍼 이름

const RULES: ReadonlyArray<readonly [method: string, pattern: RegExp]> = [
  ["GET", new RegExp(`^properties$`)],
  ["GET", new RegExp(`^properties/${ID}/(housekeepers|board|metrics|rooms)$`)],
  ["GET", new RegExp(`^properties/${ID}/housekeepers/${NAME}/tasks$`)],
  ["GET", new RegExp(`^turnovers/${ID}(/events)?$`)],
  ["POST", new RegExp(`^turnovers/${ID}/transitions$`)],
  ["PUT", new RegExp(`^turnovers/${ID}/assignee$`)],
  ["GET", new RegExp(`^reservations/${ID}(/schedule-impact)?$`)],
  ["PATCH", new RegExp(`^reservations/${ID}/schedule$`)],
  ["GET", new RegExp(`^demo/clock$`)],
];

/** path 는 /api/ 뒤의 경로 (예: "turnovers/3/transitions"). 경로 조작(.., 인코딩된 /)은 거절한다. */
export function isAllowed(method: string, path: string): boolean {
  if (path.includes("..") || /%2f|%5c|%2e/i.test(path) || path.includes("\\")) return false;
  return RULES.some(([m, re]) => m === method && re.test(path));
}

/** 백엔드로 넘길 요청 헤더. 쿠키·Authorization 등 브라우저 헤더는 넘기지 않는다. */
export const FORWARDED_REQUEST_HEADERS = ["content-type", "accept", "x-actor"] as const;
export const FORWARDED_RESPONSE_HEADERS = ["content-type"] as const;
