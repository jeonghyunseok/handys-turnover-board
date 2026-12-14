export type RiskLevel =
  "BREACHED" | "CRITICAL" | "AT_RISK" | "ON_TRACK" | "NO_DEADLINE" | "READY";
export type TurnoverStatus =
  "WAITING_CHECKOUT" | "DIRTY" | "CLEANING" | "READY";
export type TurnoverAction =
  "CHECK_OUT" | "START_CLEANING" | "FINISH_CLEANING" | "REOPEN";

export interface Property {
  id: number;
  code: string;
  name: string;
  timezone: string;
  roomCount: number;
}

export interface Housekeeper {
  id: number;
  code: string;
  name: string;
}

export interface HousekeeperContact extends Housekeeper {
  phone: string | null;
  company: string | null;
}

export interface BulkResult {
  done: number[];
  failed: { id: number; roomNumber: string | null; message: string }[];
}

export interface Risk {
  level: RiskLevel;
  label: string;

  deadline: string | null;

  projectedReadyAt: string;

  slackMinutes: number | null;
  checkoutOverdue: boolean;
}

export interface Turnover {
  id: number;
  room: {
    id: number;
    number: string;
    type: string;
    typeLabel: string;
    floor: number;
    cleanMinutes: number;
  };
  status: TurnoverStatus;
  statusLabel: string;
  assignee: string | null;
  assigneeCode: string | null;

  checkOutAt: string;
  nextCheckInAt: string | null;
  risk: Risk;
  readyAt: string | null;
  reopenUntil: string | null;
  reopenable: boolean;
  cleaningStartedAt: string | null;
  earlyRequest: {
    requestedAt: string;
    answer: string;
    answerLabel: string;
    offeredAt: string | null;
    handledBy: "BOT" | "STAFF";
  } | null;
  availableActions: { action: TurnoverAction; label: string }[];

  priority: number | null;
  queueDelayMinutes: number;
  deferred: boolean;
  version: number;
  previousAssignee?: string | null;
  previousAssigneeCode?: string | null;
  businessDate?: string;
}

export interface BoardSummary {
  total: number;
  ready: number;
  attention: number;
  projectedLate: number;
  staff: number;
  decided: number;
  onTime: number;
  predictionErrorMinutes: number | null;
  predictionSamples: number;
  inquiries: number;
  inquiriesByBot: number;
  inquiriesHandoff: number;
}

export interface Board {
  propertyId: number;
  propertyName: string;
  date: string;
  now: string;
  summary: BoardSummary;
  turnovers: Turnover[];
}

export type EarlyCheckInAnswer = "AVAILABLE" | "LATER" | "REGULAR" | "HANDOFF";

export interface EarlyCheckInQuote {
  answer: EarlyCheckInAnswer;
  roomNumber: string;
  requestedAt: string;
  offeredAt: string;
  regularCheckInAt: string;
  predictedReadyAt: string | null;
}

export interface EventItem {
  id: number;
  turnoverId: number;
  roomNumber: string;
  type: TurnoverAction | "ASSIGN" | "DOOR_ALERT" | "STATUS_CHANGE";
  label: string;
  fromStatus: TurnoverStatus;
  toStatus: TurnoverStatus;
  actor: string;
  source: "DOORLOCK" | "MANUAL";
  sourceLabel: string;
  note: string | null;
  at: string;
}

export interface ReservationBrief {
  code: string;
  channel: string;
  guestName: string;
  checkInAt: string;
  checkOutAt: string;
}

export interface TurnoverDetail {
  turnover: Turnover;
  outbound: ReservationBrief;
  inbound: ReservationBrief | null;
  predictedReadyAtCheckout: string | null;
  events: EventItem[];
  now: string;
}
