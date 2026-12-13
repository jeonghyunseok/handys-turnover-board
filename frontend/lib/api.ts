import type {
  Board,
  EventItem,
  Housekeeper,
  Property,
  Turnover,
  TurnoverAction,
  TurnoverStatus,
  TurnoverDetail,
} from "./types";
import { MOCK, asset } from "./runtime";
import type { MockServer } from "./mock/mockApi";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

function headers(actor?: string): HeadersInit {
  const h: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json",
  };
  if (actor) h["X-Actor"] = encodeURIComponent(actor);
  return h;
}

function cookieActor(): string | undefined {
  const m = document.cookie.match(/(?:^|; )actor=([^;]+)/);
  return m?.[1] ? decodeURIComponent(m[1]) : undefined;
}

let mockServer: Promise<MockServer> | null = null;

function mock(): Promise<MockServer> {
  mockServer ??= Promise.all([
    import("./mock/mockApi"),
    fetch(asset("/mock/snapshot.json")).then((r) => r.json()),
  ]).then(([m, data]) => new m.MockServer(data));
  return mockServer;
}

async function request<T>(
  path: string,
  init?: RequestInit & { actor?: string },
): Promise<T> {
  if (MOCK) {
    const server = await mock();
    const res = server.handle(
      init?.method ?? "GET",
      path,
      typeof init?.body === "string" ? init.body : undefined,
      cookieActor(),
    );
    const body = res.body as { detail?: string } | null;
    if (res.status >= 400)
      throw new ApiError(
        res.status,
        body?.detail ?? `요청 실패 (${res.status})`,
      );
    return structuredClone(res.body) as T;
  }
  const res = await fetch(path, {
    ...init,
    headers: headers(init?.actor),
    cache: "no-store",
  });
  const text = await res.text();
  const body = text ? JSON.parse(text) : null;
  if (!res.ok)
    throw new ApiError(res.status, body?.detail ?? `요청 실패 (${res.status})`);
  return body as T;
}

const qs = (params: Record<string, string | undefined | null>) => {
  const entries = Object.entries(params).filter(([, v]) => v) as [
    string,
    string,
  ][];
  return entries.length ? `?${new URLSearchParams(entries)}` : "";
};

export const api = {
  properties: () => request<Property[]>("/api/properties"),
  housekeepers: (propertyId: number) =>
    request<Housekeeper[]>(`/api/properties/${propertyId}/housekeepers`),
  board: (propertyId: number, date?: string) =>
    request<Board>(`/api/properties/${propertyId}/board${qs({ date })}`),
  tasks: (propertyId: number, code: string, date?: string) =>
    request<Turnover[]>(
      `/api/properties/${propertyId}/housekeepers/${encodeURIComponent(code)}/tasks${qs({ date })}`,
    ),

  transition: (
    turnoverId: number,
    action: TurnoverAction,
    expectedVersion?: number,
    reason?: string,
  ) =>
    request<Turnover>(`/api/turnovers/${turnoverId}/transitions`, {
      method: "POST",
      body: JSON.stringify({ action, expectedVersion, reason }),
    }),
  detail: (turnoverId: number) =>
    request<TurnoverDetail>(`/api/turnovers/${turnoverId}`),
  setStatus: (
    turnoverId: number,
    status: TurnoverStatus,
    reason: string,
    expectedVersion: number,
    assigneeCode?: string | null,
  ) =>
    request<Turnover>(`/api/turnovers/${turnoverId}/status`, {
      method: "POST",
      body: JSON.stringify({
        status,
        reason,
        expectedVersion,
        assigneeCode: assigneeCode || undefined,
      }),
    }),
  assign: (
    turnoverId: number,
    assigneeCode: string | null,
    reason: string,
    expectedVersion: number,
  ) =>
    request<Turnover>(`/api/turnovers/${turnoverId}/assignee`, {
      method: "POST",
      body: JSON.stringify({ assigneeCode, reason, expectedVersion }),
    }),
  registerHousekeeper: (propertyId: number, name: string, code?: string) =>
    request<Housekeeper>(`/api/properties/${propertyId}/housekeepers`, {
      method: "POST",
      body: JSON.stringify({ name, code: code || undefined }),
    }),
  removeHousekeeper: (propertyId: number, id: number) =>
    request<null>(`/api/properties/${propertyId}/housekeepers/${id}`, {
      method: "DELETE",
    }),
  staff: async (propertyId: number): Promise<Housekeeper[]> => {
    if (MOCK) return api.housekeepers(propertyId);
    const res = await fetch(`/demo-users?propertyId=${propertyId}`);
    return res.json();
  },
  events: (propertyId: number, date?: string) =>
    request<EventItem[]>(`/api/properties/${propertyId}/events${qs({ date })}`),
};
