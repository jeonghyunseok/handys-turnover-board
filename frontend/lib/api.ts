import type {
  Board,
  EventItem,
  Housekeeper,
  Property,
  Turnover,
  TurnoverAction,
  TurnoverDetail,
} from "./types";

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

async function request<T>(
  path: string,
  init?: RequestInit & { actor?: string },
): Promise<T> {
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
  events: (propertyId: number, date?: string) =>
    request<EventItem[]>(`/api/properties/${propertyId}/events${qs({ date })}`),
};
