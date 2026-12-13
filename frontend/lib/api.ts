import type {
  Board,
  EventItem,
  Housekeeper,
  Property,
  Turnover,
  TurnoverAction,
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
  tasks: (propertyId: number, name: string, date?: string) =>
    request<Turnover[]>(
      `/api/properties/${propertyId}/housekeepers/${encodeURIComponent(name)}/tasks${qs({ date })}`,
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
  assign: (
    turnoverId: number,
    assignee: string | null,
    reason: string,
    expectedVersion: number,
  ) =>
    request<Turnover>(`/api/turnovers/${turnoverId}/assignee`, {
      method: "POST",
      body: JSON.stringify({ assignee, reason, expectedVersion }),
    }),
  registerHousekeeper: (propertyId: number, name: string) =>
    request<Housekeeper>(`/api/properties/${propertyId}/housekeepers`, {
      method: "POST",
      body: JSON.stringify({ name }),
    }),
  removeHousekeeper: (propertyId: number, id: number) =>
    request<null>(`/api/properties/${propertyId}/housekeepers/${id}`, {
      method: "DELETE",
    }),
  staffNames: async (propertyId: number): Promise<string[]> => {
    if (MOCK) return (await api.housekeepers(propertyId)).map((h) => h.name);
    const res = await fetch(`/demo-users?propertyId=${propertyId}`);
    return res.json();
  },
  events: (propertyId: number, date?: string) =>
    request<EventItem[]>(`/api/properties/${propertyId}/events${qs({ date })}`),
};
