export type RiskLevel = "BREACHED" | "CRITICAL" | "AT_RISK" | "ON_TRACK" | "NO_DEADLINE" | "READY";
export type TurnoverStatus = "WAITING_CHECKOUT" | "DIRTY" | "CLEANING" | "INSPECTING" | "READY" | "BLOCKED";
export type TurnoverAction =
  | "CHECK_OUT"
  | "START_CLEANING"
  | "FINISH_CLEANING"
  | "PASS_INSPECTION"
  | "REJECT_INSPECTION"
  | "REPORT_ISSUE"
  | "RESOLVE_ISSUE";

export interface Property {
  id: number;
  code: string;
  name: string;
  timezone: string;
  roomCount: number;
}

export interface Housekeeper {
  id: number;
  name: string;
}

export interface Stay {
  reservationId: number;
  externalId: string;
  guest: string;
  channel: string;
  channelLabel: string;
  checkInAt: string;
  checkOutAt: string;
}

export interface Risk {
  level: RiskLevel;
  label: string;
  rank: number;
  deadline: string | null;
  projectedReadyAt: string;
  slackMinutes: number | null;
  remainingWorkMinutes: number;
  checkoutOverdue: boolean;
  readyLate: boolean;
}

export interface Turnover {
  id: number;
  businessDate: string;
  room: { id: number; number: string; type: string; typeLabel: string; floor: number };
  status: TurnoverStatus;
  statusLabel: string;
  assignee: string | null;
  outbound: Stay;
  inbound: Stay | null;
  risk: Risk;
  checkedOutAt: string | null;
  cleaningStartedAt: string | null;
  cleaningFinishedAt: string | null;
  readyAt: string | null;
  blockedReason: string | null;
  inspectionRejectCount: number;
  availableActions: { action: TurnoverAction; label: string }[];
  priority: number | null;
  queueDelayMinutes: number;
  deferred: boolean;
  unsalvageable: boolean;
  version: number;
}

export interface BoardSummary {
  total: number;
  ready: number;
  inProgress: number;
  byLevel: Record<RiskLevel, number>;
  attention: number;
  unassigned: number;
  checkoutOverdue: number;
  staff: number;
  projectedLate: number;
  unsalvageable: number;
  extraStaffNeeded: number | null;
}

export interface Board {
  propertyId: number;
  propertyName: string;
  date: string;
  now: string;
  summary: BoardSummary;
  exceptions: Turnover[];
  turnovers: Turnover[];
}

export interface TurnoverEvent {
  id: number;
  type: "TRANSITION" | "ALERT" | "NOTE";
  action: TurnoverAction | null;
  fromStatus: TurnoverStatus | null;
  toStatus: TurnoverStatus | null;
  actor: string;
  message: string | null;
  occurredAt: string;
}

export interface RiskSnapshot {
  level: RiskLevel;
  label: string;
  deadline: string | null;
  projectedReadyAt: string;
  slackMinutes: number | null;
}

export interface ScheduleImpact {
  reservationId: number;
  inboundTurnover: TurnoverImpact | null;
  outboundTurnover: TurnoverImpact | null;
  conflict: string | null;
  safe: boolean;
}

export interface SlaMetrics {
  from: string;
  to: string;
  total: number;
  decided: number;
  onTime: number;
  late: number;
  onTimeRate: number | null;
  avgEarlyWarningLeadMinutes: number | null;
  avgCheckoutToReadyMinutes: number | null;
  inspectionRejects: number;
  issuesReported: number;
  cleanTimeByType: { roomType: string; label: string; standardMinutes: number; actualAvgMinutes: number | null; samples: number }[];
  daily: { date: string; decided: number; onTime: number; onTimeRate: number | null }[];
}

export interface TurnoverImpact {
  turnoverId: number;
  roomNumber: string;
  before: RiskSnapshot;
  after: RiskSnapshot;
  /** 이 변경 때문에 새로 마감을 넘기게 되는 다른 방 (인력 경합) */
  otherRoomsNewlyLate: string[];
}
