import type { Board, Housekeeper, Property, ScheduleImpact, SlaMetrics, Turnover, TurnoverAction, TurnoverEvent } from "./types";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/** HTTP 헤더는 latin-1 만 허용 → 한글 이름은 퍼센트 인코딩 (백엔드가 디코딩) */
function headers(actor?: string): HeadersInit {
  const h: Record<string, string> = { "Content-Type": "application/json", Accept: "application/json" };
  if (actor) h["X-Actor"] = encodeURIComponent(actor);
  return h;
}

async function request<T>(path: string, init?: RequestInit & { actor?: string }): Promise<T> {
  const res = await fetch(path, { ...init, headers: headers(init?.actor), cache: "no-store" });
  const text = await res.text();
  const body = text ? JSON.parse(text) : null;
  if (!res.ok) throw new ApiError(res.status, body?.detail ?? `요청 실패 (${res.status})`);
  return body as T;
}

const qs = (params: Record<string, string | undefined | null>) => {
  const entries = Object.entries(params).filter(([, v]) => v) as [string, string][];
  return entries.length ? `?${new URLSearchParams(entries)}` : "";
};

export const api = {
  properties: () => request<Property[]>("/api/properties"),
  housekeepers: (propertyId: number) => request<Housekeeper[]>(`/api/properties/${propertyId}/housekeepers`),
  board: (propertyId: number, date?: string) => request<Board>(`/api/properties/${propertyId}/board${qs({ date })}`),
  tasks: (propertyId: number, name: string, date?: string) =>
    request<Turnover[]>(`/api/properties/${propertyId}/housekeepers/${encodeURIComponent(name)}/tasks${qs({ date })}`),
  metrics: (propertyId: number, from?: string, to?: string) =>
    request<SlaMetrics>(`/api/properties/${propertyId}/metrics${qs({ from, to })}`),
  events: (turnoverId: number) => request<TurnoverEvent[]>(`/api/turnovers/${turnoverId}/events`),
  transition: (turnoverId: number, action: TurnoverAction, actor: string, note?: string, expectedVersion?: number) =>
    request<Turnover>(`/api/turnovers/${turnoverId}/transitions`, {
      method: "POST",
      actor,
      body: JSON.stringify({ action, note, expectedVersion }),
    }),
  assign: (turnoverId: number, assignee: string | null, actor: string) =>
    request<Turnover>(`/api/turnovers/${turnoverId}/assignee`, { method: "PUT", actor, body: JSON.stringify({ assignee }) }),
  scheduleImpact: (reservationId: number, change: { checkInAt?: string; checkOutAt?: string }) =>
    request<ScheduleImpact>(`/api/reservations/${reservationId}/schedule-impact${qs(change)}`),
  reschedule: (reservationId: number, change: { checkInAt?: string; checkOutAt?: string }, actor: string) =>
    request(`/api/reservations/${reservationId}/schedule`, { method: "PATCH", actor, body: JSON.stringify(change) }),
};
