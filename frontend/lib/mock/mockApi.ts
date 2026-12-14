import {
  isCompanyName,
  isPersonName,
  isPhone,
  phoneDigits,
} from "../inputRules.ts";
import type {
  Board,
  BulkResult,
  EventItem,
  Housekeeper,
  HousekeeperContact,
  Turnover,
  TurnoverAction,
  TurnoverDetail,
  TurnoverStatus,
} from "../types";

export type MockResponse = { status: number; body: unknown };
type Snapshot = Record<string, unknown>;

function changedLabel(status: TurnoverStatus) {
  const label = STATUS_LABEL[status];
  const code = label.charCodeAt(label.length - 1) - 0xac00;
  const final = code >= 0 && code < 11172 ? code % 28 : 0;
  return `${label}${final === 0 || final === 8 ? "로" : "으로"} 변경`;
}

const STATUS_LABEL: Record<TurnoverStatus, string> = {
  WAITING_CHECKOUT: "퇴실 대기",
  DIRTY: "청소 대기",
  CLEANING: "청소 중",
  READY: "입실 가능",
};

const ACTIONS: Record<
  TurnoverAction,
  { label: string; from: TurnoverStatus; to: TurnoverStatus }
> = {
  CHECK_OUT: { label: "퇴실 확인", from: "WAITING_CHECKOUT", to: "DIRTY" },
  START_CLEANING: { label: "청소 시작", from: "DIRTY", to: "CLEANING" },
  FINISH_CLEANING: { label: "청소 완료", from: "CLEANING", to: "READY" },
  REOPEN: { label: "청소 재개", from: "READY", to: "CLEANING" },
};

const ok = (body: unknown): MockResponse => ({ status: 200, body });
const fail = (status: number, detail: string): MockResponse => ({
  status,
  body: { detail },
});

export function availableActions(status: TurnoverStatus) {
  return (Object.keys(ACTIONS) as TurnoverAction[])
    .filter((a) => ACTIONS[a].from === status)
    .map((action) => ({ action, label: ACTIONS[action].label }));
}

const REOPEN_MINUTES = 20;

export function tasksFor(board: Board, code: string): Turnover[] {
  const bucket = (t: Turnover) =>
    t.assigneeCode === code && t.risk.level !== "READY"
      ? 0
      : t.risk.level === "READY"
        ? 2
        : 1;
  return board.turnovers
    .filter((t) => t.assigneeCode === null || t.assigneeCode === code)
    .map((t, i) => ({ t, i }))
    .sort(
      (a, b) =>
        bucket(a.t) - bucket(b.t) ||
        (a.t.priority ?? Infinity) - (b.t.priority ?? Infinity) ||
        a.i - b.i,
    )
    .map(({ t }) => t);
}

function emptyBoard(template: Board, date: string): Board {
  return {
    ...template,
    date,
    turnovers: [],
    summary: {
      ...template.summary,
      total: 0,
      ready: 0,
      attention: 0,
      projectedLate: 0,
      decided: 0,
      onTime: 0,
      inquiries: 0,
      inquiriesByBot: 0,
      inquiriesHandoff: 0,
    },
  };
}

export class MockServer {
  private nextEventId = 1_000_000;
  private nextStaffId = 1_000_000;

  private data: Snapshot;

  constructor(data: Snapshot) {
    this.data = data;
  }

  handle(
    method: string,
    url: string,
    rawBody?: string,
    actor?: string,
  ): MockResponse {
    const [path = "", query = ""] = url.split("?");
    const params = new URLSearchParams(query);
    const date = params.get("date");
    const body = rawBody ? JSON.parse(rawBody) : {};

    if (method === "GET") return this.get(path, date);

    if (
      method === "POST" &&
      path === "/api/turnovers/bulk/status" &&
      !String(body.reason ?? "").trim()
    )
      return fail(400, "사유를 적어 주세요");

    if (method === "POST" && path === "/api/turnovers/bulk/status")
      return this.bulk(body.ids, (id) =>
        this.setStatus(
          id,
          body.status,
          String(body.reason ?? "").trim(),
          body.assigneeCode ? String(body.assigneeCode) : null,
        ),
      );

    if (method === "POST" && path === "/api/turnovers/bulk/transitions")
      return this.bulk(body.ids, (id) => this.advance(id, body.action, actor));

    const repeat = path.match(/^\/api\/properties\/(\d+)\/assignments\/repeat$/);
    if (method === "POST" && repeat)
      return this.repeat(Number(repeat[1]), date);

    const transition = path.match(/^\/api\/turnovers\/(\d+)\/transitions$/);
    if (method === "POST" && transition)
      return this.transition(Number(transition[1]), body.action, actor);

    const status = path.match(/^\/api\/turnovers\/(\d+)\/status$/);
    if (method === "POST" && status)
      return this.setStatus(
        Number(status[1]),
        body.status,
        String(body.reason ?? "").trim(),
        body.assigneeCode ? String(body.assigneeCode) : null,
      );

    const assign = path.match(/^\/api\/turnovers\/(\d+)\/assignee$/);
    if (method === "POST" && assign)
      return this.assign(
        Number(assign[1]),
        body.assigneeCode ?? null,
        body.reason,
      );

    const staff = path.match(/^\/api\/properties\/(\d+)\/housekeepers$/);
    if (method === "POST" && staff)
      return this.register(
        Number(staff[1]),
        String(body.name ?? ""),
        body.code ? String(body.code) : undefined,
        String(body.phone ?? ""),
        body.company ? String(body.company) : null,
      );

    const remove = path.match(
      /^\/api\/properties\/(\d+)\/housekeepers\/(\d+)$/,
    );
    if (method === "DELETE" && remove)
      return this.deactivate(Number(remove[1]), Number(remove[2]));

    return fail(404, "목업에 없는 요청");
  }

  private get(path: string, date: string | null): MockResponse {
    const tasks = path.match(
      /^\/api\/properties\/(\d+)\/housekeepers\/([^/]+)\/tasks$/,
    );
    if (tasks) {
      const board = this.board(Number(tasks[1]), date);
      return board
        ? ok(tasksFor(board, decodeURIComponent(tasks[2] ?? "")))
        : fail(404, "지점 없음");
    }
    const board = path.match(/^\/api\/properties\/(\d+)\/board$/);
    if (board) {
      const found = this.board(Number(board[1]), date);
      return found ? ok(found) : fail(404, "지점 없음");
    }
    const events = path.match(/^\/api\/properties\/(\d+)\/events$/);
    if (events) {
      const key = date ? `${path}?date=${date}` : path;
      return ok((this.data[key] as EventItem[] | undefined) ?? []);
    }
    const detail = path.match(/^\/api\/turnovers\/(\d+)$/);
    if (detail) {
      const found = this.data[path] as TurnoverDetail | undefined;
      if (!found) return fail(404, "객실 준비 없음");
      const turnover = this.find(Number(detail[1]))[0] ?? found.turnover;
      return ok({ ...found, turnover });
    }
    return path in this.data
      ? ok(this.data[path])
      : fail(404, "목업에 없는 요청");
  }

  private board(propertyId: number, date: string | null): Board | null {
    const base = `/api/properties/${propertyId}/board`;
    const today = this.data[base] as Board | undefined;
    if (!today) return null;
    if (!date || date === today.date) return today;
    const day = this.data[`${base}?date=${date}`] as Board | undefined;
    return day ?? emptyBoard(today, date);
  }

  private boards(): Board[] {
    return Object.keys(this.data)
      .filter((k) => /\/board(\?|$)/.test(k))
      .map((k) => this.data[k] as Board);
  }

  private find(id: number): Turnover[] {
    return this.boards().flatMap((b) => b.turnovers.filter((t) => t.id === id));
  }

  private update(
    id: number,
    change: (t: Turnover) => Turnover,
  ): Turnover | null {
    let result: Turnover | null = null;
    for (const board of this.boards()) {
      board.turnovers = board.turnovers.map((t) => {
        if (t.id !== id) return t;
        result = change(t);
        return result;
      });
      board.summary = {
        ...board.summary,
        ready: board.turnovers.filter((t) => t.status === "READY").length,
      };
    }
    return result;
  }

  private record(
    t: Turnover,
    type: EventItem["type"],
    label: string,
    from: TurnoverStatus,
    to: TurnoverStatus,
    note: string | null,
  ) {
    const board = this.boards().find((b) =>
      b.turnovers.some((x) => x.id === t.id),
    );
    if (!board) return;
    const event: EventItem = {
      id: this.nextEventId++,
      turnoverId: t.id,
      roomNumber: t.room.number,
      type,
      label,
      fromStatus: from,
      toStatus: to,
      actor: "목업 사용자",
      source: "MANUAL",
      sourceLabel: "수동 변경",
      note,
      at: board.now,
    };
    const key = `/api/properties/${board.propertyId}/events`;
    this.data[key] = [event, ...((this.data[key] as EventItem[]) ?? [])];
    const detail = this.data[`/api/turnovers/${t.id}`] as
      TurnoverDetail | undefined;
    if (detail) detail.events = [...detail.events, event];
  }

  private transition(
    id: number,
    action: TurnoverAction,
    actor?: string,
  ): MockResponse {
    const rule = ACTIONS[action];
    const current = this.find(id)[0];
    if (!rule || !current) return fail(404, "객실 준비 없음");
    if (current.status !== rule.from)
      return fail(409, `${current.statusLabel} 상태에서는 ${rule.label} 불가`);
    if (action === "REOPEN" && !current.reopenable)
      return fail(
        409,
        `완료 후 ${REOPEN_MINUTES}분이 지나 되돌릴 수 없습니다. 매니저에게 요청하세요`,
      );
    const board = this.boards().find((b) =>
      b.turnovers.some((x) => x.id === id),
    );
    const staff = board
      ? this.staff(board.propertyId).find((h) => h.code === actor)
      : undefined;
    if (action === "START_CLEANING" && !staff)
      return fail(400, "이 지점 하우스키퍼의 사번이 아닙니다");
    const now = this.boards()[0]?.now ?? new Date().toISOString();
    const until = new Date(
      new Date(now).getTime() + REOPEN_MINUTES * 60_000,
    ).toISOString();
    const takesOver =
      staff && (action === "START_CLEANING" || action === "REOPEN");
    const next = this.update(id, (t) => ({
      ...t,
      assigneeCode: takesOver ? staff.code : t.assigneeCode,
      assignee: takesOver ? staff.name : t.assignee,
      reopenable: rule.to === "READY",
      reopenUntil: rule.to === "READY" ? until : null,
      status: rule.to,
      statusLabel: STATUS_LABEL[rule.to],
      availableActions: availableActions(rule.to),
      cleaningStartedAt: rule.to === "CLEANING" ? now : t.cleaningStartedAt,
      readyAt: rule.to === "READY" ? now : null,
      risk:
        rule.to === "READY"
          ? {
              ...t.risk,
              level: "READY",
              label: "입실 가능",
              projectedReadyAt: now,
            }
          : t.risk,
      version: t.version + 1,
    }));
    if (next) this.record(next, action, rule.label, rule.from, rule.to, null);
    return ok(next);
  }

  private setStatus(
    id: number,
    target: TurnoverStatus,
    reason: string,
    code: string | null,
  ): MockResponse {
    const current = this.find(id)[0];
    if (!current || !STATUS_LABEL[target]) return fail(404, "객실 준비 없음");
    if (!reason) return fail(400, "사유를 적어 주세요");
    if (current.status === target)
      return fail(409, `이미 '${current.statusLabel}' 상태입니다`);
    const board = this.boards().find((b) =>
      b.turnovers.some((x) => x.id === id),
    );
    const person = code
      ? board && this.staff(board.propertyId).find((h) => h.code === code)
      : null;
    if (code && !person)
      return fail(400, `이 지점 하우스키퍼의 사번이 아닙니다: ${code}`);
    const owner = person ?? null;
    if (target === "CLEANING" && !owner && !current.assigneeCode)
      return fail(409, "청소 중으로 바꾸려면 담당 하우스키퍼가 필요합니다");
    const now = board?.now ?? new Date().toISOString();
    const until = new Date(
      new Date(now).getTime() + REOPEN_MINUTES * 60_000,
    ).toISOString();
    const ready = target === "READY";
    const next = this.update(id, (t) => ({
      ...t,
      assigneeCode: owner?.code ?? t.assigneeCode,
      assignee: owner?.name ?? t.assignee,
      reopenable: ready,
      reopenUntil: ready ? until : null,
      status: target,
      statusLabel: STATUS_LABEL[target],
      availableActions: availableActions(target),
      cleaningStartedAt:
        target === "CLEANING" || ready ? (t.cleaningStartedAt ?? now) : null,
      readyAt: ready ? now : null,
      risk: ready
        ? {
            ...t.risk,
            level: "READY",
            label: "입실 가능",
            projectedReadyAt: now,
          }
        : t.risk,
      version: t.version + 1,
    }));
    if (next)
      this.record(
        next,
        "STATUS_CHANGE",
        changedLabel(target),
        current.status,
        target,
        reason,
      );
    return ok(next);
  }

  private assign(
    id: number,
    code: string | null,
    reason?: string,
  ): MockResponse {
    const current = this.find(id)[0];
    if (!current) return fail(404, "객실 준비 없음");
    const board = this.boards().find((b) =>
      b.turnovers.some((x) => x.id === id),
    );
    const person = code
      ? board && this.staff(board.propertyId).find((h) => h.code === code)
      : null;
    if (code && !person)
      return fail(400, `이 지점 하우스키퍼의 사번이 아닙니다: ${code}`);
    const next = this.update(id, (t) => ({
      ...t,
      assigneeCode: person?.code ?? null,
      assignee: person?.name ?? null,
      version: t.version + 1,
    }));
    if (next)
      this.record(
        next,
        "ASSIGN",
        "담당 변경",
        current.status,
        current.status,
        reason ?? null,
      );
    return ok(next);
  }

  private staff(propertyId: number): Housekeeper[] {
    return (
      (this.data[
        `/api/properties/${propertyId}/housekeepers`
      ] as Housekeeper[]) ?? []
    );
  }

  private allStaff(): Housekeeper[] {
    return Object.keys(this.data)
      .filter((k) => /\/housekeepers$/.test(k))
      .flatMap((k) => this.data[k] as Housekeeper[]);
  }

  private nextCode(): string {
    const used = new Set([
      ...this.allStaff().map((h) => h.code),
      ...this.retired,
    ]);
    let n = 1;
    while (used.has(`HK${String(n).padStart(4, "0")}`)) n++;
    return `HK${String(n).padStart(4, "0")}`;
  }

  private retired = new Set<string>();

  private bulk(ids: unknown, op: (id: number) => MockResponse): MockResponse {
    if (!Array.isArray(ids) || ids.length === 0 || ids.length > 100)
      return fail(400, "객실을 1~100개 고르세요");
    const result: BulkResult = { done: [], failed: [] };
    for (const id of new Set(ids.map(Number))) {
      const res = op(id);
      if (res.status === 200) result.done.push(id);
      else
        result.failed.push({
          id,
          roomNumber: this.find(id)[0]?.room.number ?? null,
          message: (res.body as { detail?: string })?.detail ?? "처리 실패",
        });
    }
    return ok(result);
  }

  private advance(
    id: number,
    action: TurnoverAction,
    actor?: string,
  ): MockResponse {
    const current = this.find(id)[0];
    if (!current) return fail(404, "객실 준비 없음");
    if (current.assigneeCode && current.assigneeCode !== actor)
      return fail(400, "다른 하우스키퍼 담당 객실");
    if (action === "FINISH_CLEANING" && current.status === "DIRTY") {
      const started = this.transition(id, "START_CLEANING", actor);
      if (started.status !== 200) return started;
    }
    return this.transition(id, action, actor);
  }

  private repeat(propertyId: number, date: string | null): MockResponse {
    const board = this.board(propertyId, date);
    if (!board) return fail(404, "현황 없음");
    const active = new Set(this.staff(propertyId).map((h) => h.code));
    const targets = board.turnovers.filter(
      (t) => !t.assigneeCode && t.status !== "READY",
    );
    let assigned = 0;
    for (const t of targets) {
      const code = t.previousAssigneeCode;
      if (!code || !active.has(code)) continue;
      if (this.assign(t.id, code, "전날 담당").status === 200) assigned++;
    }
    return ok({ assigned, skipped: targets.length - assigned });
  }

  private contacts(propertyId: number): HousekeeperContact[] {
    const key = `/api/properties/${propertyId}/housekeepers/contacts`;
    const list = this.data[key] as HousekeeperContact[] | undefined;
    if (list) return list;
    return this.staff(propertyId).map((h) => ({
      ...h,
      phone: null,
      company: null,
    }));
  }

  private register(
    propertyId: number,
    raw: string,
    rawCode: string | undefined,
    rawPhone: string,
    rawCompany: string | null,
  ): MockResponse {
    const name = raw.trim().replace(/\s+/g, " ");
    if (!isPersonName(name)) return fail(400, "이름은 한글 또는 영문 1~20자");
    const phone = phoneDigits(rawPhone);
    if (!isPhone(phone))
      return fail(400, "휴대폰 번호는 01로 시작하는 숫자 10~11자리");
    const company = rawCompany?.trim() || null;
    if (company && !isCompanyName(company))
      return fail(400, "소속은 한글, 영문, 숫자 1~40자");
    const twin = this.contacts(propertyId).find((h) => h.phone === phone);
    if (twin)
      return fail(409, `같은 전화번호로 등록된 사람: ${twin.name} (${twin.code})`);
    const code = rawCode?.trim().toUpperCase() || this.nextCode();
    if (!/^[A-Z0-9][A-Z0-9-]{1,19}$/.test(code))
      return fail(400, "사번은 영문 대문자, 숫자, - 로 2~20자");
    this.retired.delete(code);
    if (this.allStaff().some((h) => h.code === code))
      return fail(409, `이미 등록된 사번: ${code}`);
    const list = this.staff(propertyId);
    const added = { id: this.nextStaffId++, code, name };
    const byName = (a: Housekeeper, b: Housekeeper) =>
      a.name.localeCompare(b.name, "ko");
    const contacts = this.contacts(propertyId);
    this.data[`/api/properties/${propertyId}/housekeepers`] = [
      ...list,
      added,
    ].sort(byName);
    const contact = { ...added, phone, company };
    this.data[`/api/properties/${propertyId}/housekeepers/contacts`] = [
      ...contacts,
      contact,
    ].sort(byName);
    return ok(contact);
  }

  private deactivate(propertyId: number, id: number): MockResponse {
    const list = this.staff(propertyId);
    const person = list.find((h) => h.id === id);
    if (!person) return fail(404, "하우스키퍼 없음");
    const today = this.board(propertyId, null);
    const left =
      today?.turnovers.filter(
        (t) => t.assigneeCode === person.code && t.status !== "READY",
      ).length ?? 0;
    if (left)
      return fail(409, `배정된 객실 ${left}실, 담당을 먼저 바꿔야 합니다`);
    this.retired.add(person.code);
    this.data[`/api/properties/${propertyId}/housekeepers`] = list.filter(
      (h) => h.id !== id,
    );
    this.data[`/api/properties/${propertyId}/housekeepers/contacts`] =
      this.contacts(propertyId).filter((h) => h.id !== id);
    return ok(null);
  }
}
