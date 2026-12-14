export const GA_ID = process.env.NEXT_PUBLIC_GA_ID ?? "";

export type EventName =
  | "bulk_status_change"
  | "bulk_cleaning_record"
  | "repeat_assignment"
  | "manual_record"
  | "reopen_cleaning"
  | "language_change"
  | "board_focus"
  | "housekeeper_register";

type Value = string | number | boolean;
export type EventParams = Partial<{
  role: string;
  action: string;
  status: string;
  lang: string;
  focus: string;
  count: number;
  failed: number;
  skipped: number;
  property_id: number;
  past_date: boolean;
  has_company: boolean;
}>;

const ENUM = /^[A-Za-z_]{1,40}$/;

export function cleanParams(params: EventParams): Record<string, Value> {
  const out: Record<string, Value> = {};
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === "number" && Number.isFinite(value)) out[key] = value;
    else if (typeof value === "boolean") out[key] = value;
    else if (typeof value === "string" && ENUM.test(value)) out[key] = value;
  }
  return out;
}

type Gtag = (...args: unknown[]) => void;

export function track(name: EventName, params: EventParams = {}) {
  if (typeof window === "undefined") return;
  const gtag = (window as unknown as { gtag?: Gtag }).gtag;
  if (GA_ID && gtag) gtag("event", name, cleanParams(params));
}
