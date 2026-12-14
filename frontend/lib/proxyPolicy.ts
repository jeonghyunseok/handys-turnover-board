const ID = "\\d{1,12}";
const CODE = "[A-Za-z0-9-]{2,20}";

type Role = "ADMIN" | "MANAGER" | "HOUSEKEEPER";
const STAFF: Role[] = ["ADMIN", "MANAGER", "HOUSEKEEPER"];

const RULES: ReadonlyArray<
  readonly [method: string, pattern: RegExp, roles: Role[]]
> = [
  ["GET", new RegExp(`^properties$`), ["ADMIN", "MANAGER", "HOUSEKEEPER"]],
  ["GET", new RegExp(`^properties/${ID}/housekeepers$`), STAFF],
  ["GET", new RegExp(`^properties/${ID}/board$`), ["ADMIN", "MANAGER"]],
  ["GET", new RegExp(`^properties/${ID}/housekeepers/${CODE}/tasks$`), STAFF],
  ["POST", new RegExp(`^turnovers/${ID}/transitions$`), STAFF],
  ["GET", new RegExp(`^turnovers/${ID}$`), STAFF],
  ["POST", new RegExp(`^turnovers/${ID}/assignee$`), ["ADMIN", "MANAGER"]],
  ["POST", new RegExp(`^turnovers/${ID}/status$`), ["ADMIN", "MANAGER"]],
  ["POST", new RegExp(`^turnovers/bulk/status$`), ["ADMIN", "MANAGER"]],
  ["POST", new RegExp(`^turnovers/bulk/transitions$`), ["HOUSEKEEPER"]],
  [
    "GET",
    new RegExp(`^properties/${ID}/housekeepers/contacts$`),
    ["ADMIN", "MANAGER"],
  ],
  [
    "POST",
    new RegExp(`^properties/${ID}/assignments/repeat$`),
    ["ADMIN", "MANAGER"],
  ],
  ["POST", new RegExp(`^properties/${ID}/housekeepers$`), ["ADMIN", "MANAGER"]],
  [
    "DELETE",
    new RegExp(`^properties/${ID}/housekeepers/${ID}$`),
    ["ADMIN", "MANAGER"],
  ],
  ["GET", new RegExp(`^properties/${ID}/events$`), ["ADMIN", "MANAGER"]],
];

export function isAllowed(
  method: string,
  path: string,
  role: Role = "MANAGER",
): boolean {
  if (path.includes("..") || /%2f|%5c|%2e/i.test(path) || path.includes("\\"))
    return false;
  return RULES.some(
    ([m, re, roles]) => m === method && re.test(path) && roles.includes(role),
  );
}

export function isKnownPath(method: string, path: string): boolean {
  return RULES.some(([m, re]) => m === method && re.test(path));
}

export function roleFrom(raw: string | undefined): Role {
  return raw === "ADMIN" || raw === "MANAGER" || raw === "HOUSEKEEPER"
    ? raw
    : "MANAGER";
}

export const FORWARDED_REQUEST_HEADERS = ["content-type", "accept"] as const;
export const FORWARDED_RESPONSE_HEADERS = ["content-type"] as const;
