export type Role = "ADMIN" | "MANAGER" | "HOUSEKEEPER" | "GUEST";

export const ROLES: { value: Role; label: string; who: string }[] = [
  { value: "ADMIN", label: "본사 운영", who: "전 지점 현황·예약 적재·설정" },
  { value: "MANAGER", label: "지점 매니저", who: "객실 준비 현황·늦을 방 조치·게스트 문의 대응" },
  { value: "HOUSEKEEPER", label: "하우스키퍼", who: "내 청소 순서 확인·도어락이 놓친 기록 보정" },
  { value: "GUEST", label: "게스트", who: "내 예약의 이른 입실 문의" },
];

export const ROLE_COOKIE = "role";

export const ACTOR_COOKIE = "actor";

export interface Session {
  role: Role;

  actor: string;
}
export const DEFAULT_ROLE: Role = "MANAGER";

export const isRole = (v: unknown): v is Role => ROLES.some((r) => r.value === v);
export const roleLabel = (r: Role) => ROLES.find((x) => x.value === r)?.label ?? r;

export const MENU: { group: string; items: { href: string; label: string; roles: Role[] }[] }[] = [
  {
    group: "객실 운영",
    items: [
      { href: "/board", label: "객실 준비 현황", roles: ["ADMIN", "MANAGER"] },
      { href: "/housekeeper", label: "청소 작업", roles: ["ADMIN", "MANAGER", "HOUSEKEEPER"] },
      { href: "/history", label: "변경 기록", roles: ["ADMIN", "MANAGER"] },
    ],
  },
  {
    group: "게스트",
    items: [{ href: "/guest", label: "이른 입실 문의", roles: ["ADMIN", "MANAGER", "GUEST"] }],
  },
];

export const homeFor = (r: Role) => (r === "HOUSEKEEPER" ? "/housekeeper" : r === "GUEST" ? "/guest" : "/board");
