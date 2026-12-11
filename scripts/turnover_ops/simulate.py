"""하루 운영 시뮬레이터.

데모 시계(app.clock.mode=demo)를 옮기며 실제 API 로 하루를 재생한다.
게스트 퇴실 시각, 청소 실제 소요, 이슈·점검 반려는 예약번호 기반 seed 로 고정해서
**같은 하루를 운영 방식만 바꿔** 비교할 수 있다.

전략 (두 가지 변화 — 작업 순서, 얼리 체크인 승인 — 의 효과를 분리하기 위해 3단계)
- naive: 현재 방식 가정. 아침에 공유한 목록(객실 번호순)대로 청소, 얼리 체크인은 확인 없이 승인
- order: 보드의 작업 순번(인력 경합 반영)대로 청소, 얼리 체크인은 여전히 확인 없이 승인
- board: order + 얼리 체크인은 영향 미리보기 후 승인/역제안
"""

from __future__ import annotations

import random
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta

from . import KST
from .api import ApiError, TurnoverApi

STRATEGIES = ("naive", "order", "board")

INSPECTION_MINUTES = 10


@dataclass
class GuestBehavior:
    checkout_offset_min: int
    clean_factor: float
    has_issue: bool
    rejected_once: bool


@dataclass
class Housekeeper:
    name: str
    turnover_id: int | None = None
    external_id: str | None = None
    finish_at: datetime | None = None
    started_at: datetime | None = None


@dataclass
class SimulationResult:
    strategy: str
    metrics: dict
    log: list[str] = field(default_factory=list)
    late_rooms: list[str] = field(default_factory=list)


def behavior_for(external_id: str, seed: int, issue_ids: set[str], reject_ids: set[str]) -> GuestBehavior:
    rng = random.Random(f"{seed}:{external_id}")
    offset = rng.choices([-40, -20, -10, 0, 0, 10, 25, 45], weights=[5, 10, 15, 30, 20, 10, 6, 4])[0]
    return GuestBehavior(
        checkout_offset_min=offset,
        clean_factor=round(rng.uniform(0.85, 1.35), 2),
        has_issue=external_id in issue_ids,
        rejected_once=external_id in reject_ids,
    )


class DaySimulation:
    def __init__(  # noqa: PLR0913 — 시나리오 설정값. 키워드 전용이라 호출부가 읽힌다
        self,
        api: TurnoverApi,
        property_code: str,
        day: date,
        *,
        strategy: str = "board",
        seed: int = 7,
        step_minutes: int = 5,
        start: str = "09:00",
        end: str = "17:00",
        housekeepers: int | None = None,
        early_checkin_request: tuple[str, str] | None = ("11:30", "13:00"),
        verbose: bool = True,
    ):
        if strategy not in STRATEGIES:
            raise ValueError(f"strategy 는 {' | '.join(STRATEGIES)}")
        self.api = api
        self.day = day
        self.strategy = strategy
        self.seed = seed
        self.step = timedelta(minutes=step_minutes)
        self.start = self._at(start)
        self.end = self._at(end)
        self.verbose = verbose
        self.early_checkin_request = early_checkin_request
        self.property = api.property_by_code(property_code)
        names = [h["name"] for h in api.housekeepers(self.property["id"])]
        self.staff = [Housekeeper(n) for n in names[: housekeepers or len(names)]]
        self.behaviors: dict[str, GuestBehavior] = {}
        self.blocked_until: dict[int, datetime] = {}
        self.rejected: set[int] = set()
        self.issue_done: set[int] = set()
        self.cs_done = False
        self.log: list[str] = []

    def _at(self, hhmm: str) -> datetime:
        h, m = map(int, hhmm.split(":"))
        return datetime.combine(self.day, time(h, m), KST)

    def _say(self, now: datetime, msg: str) -> None:
        line = f"{now:%H:%M}  {msg}"
        self.log.append(line)
        if self.verbose:
            print(line)

    def _board(self) -> list[dict]:
        return self.api.board(self.property["id"], self.day)["turnovers"]

    def _prepare_behaviors(self, turnovers: list[dict]) -> None:
        ids = sorted(t["outbound"]["externalId"] for t in turnovers)
        rng = random.Random(f"{self.seed}:incidents:{self.day}")
        issue_ids = set(rng.sample(ids, k=min(1, len(ids))))
        reject_ids = set(rng.sample([i for i in ids if i not in issue_ids], k=min(2, max(len(ids) - 1, 0))))
        self.behaviors = {i: behavior_for(i, self.seed, issue_ids, reject_ids) for i in ids}

    # ------------------------------------------------------------------

    def run(self) -> SimulationResult:
        now = self.start
        self.api.set_clock(now)
        self._prepare_behaviors(self._board())
        self._say(
            now,
            f"[{self.strategy}] {self.property['name']} 시뮬레이션 시작 · "
            f"하우스키퍼 {len(self.staff)}명 · 턴오버 {len(self.behaviors)}건",
        )

        while now <= self.end:
            self.api.set_clock(now)
            self._guest_checkouts(now)
            self._housekeeping_progress(now)
            self._inspections(now)
            self._resolve_issues(now)
            self._customer_service(now)
            self._assign_idle(now)
            now += self.step

        metrics = self.api.metrics(self.property["id"], self.day, self.day)
        late = [
            f"{t['room']['number']}({t['room']['typeLabel']})"
            for t in self._board()
            if t["risk"]["readyLate"] or t["risk"]["level"] == "BREACHED"
        ]
        rate = metrics["onTimeRate"]
        self._say(
            now,
            f"[{self.strategy}] 종료 · 정시 준비율 {rate * 100:.1f}% ({metrics['onTime']}/{metrics['decided']})"
            if rate is not None
            else "종료",
        )
        return SimulationResult(self.strategy, metrics, self.log, late)

    # ------------------------------------------------------------------

    def _guest_checkouts(self, now: datetime) -> None:
        for t in self._board():
            if t["status"] != "WAITING_CHECKOUT":
                continue
            b = self.behaviors.get(t["outbound"]["externalId"])
            scheduled = datetime.fromisoformat(t["outbound"]["checkOutAt"])
            if b and now >= scheduled + timedelta(minutes=b.checkout_offset_min):
                self.api.transition(t["id"], "CHECK_OUT", actor="도어락")
                late = " (예정보다 늦음)" if b.checkout_offset_min > 0 else ""
                self._say(now, f"{t['room']['number']} 퇴실{late}")

    def _housekeeping_progress(self, now: datetime) -> None:
        for hk in self.staff:
            if hk.turnover_id is None:
                continue
            b = self.behaviors[hk.external_id]
            if b.has_issue and hk.turnover_id not in self.issue_done and now >= hk.started_at + timedelta(minutes=15):
                self.issue_done.add(hk.turnover_id)
                self.api.transition(hk.turnover_id, "REPORT_ISSUE", actor=hk.name, note="욕실 배수 불량")
                self.blocked_until[hk.turnover_id] = now + timedelta(minutes=30)
                self._say(now, f"{hk.name}: 이슈 보고(욕실 배수 불량) → 시설팀 호출")
                hk.turnover_id = hk.external_id = hk.finish_at = hk.started_at = None
                continue
            if hk.finish_at and now >= hk.finish_at:
                self.api.transition(hk.turnover_id, "FINISH_CLEANING", actor=hk.name)
                hk.turnover_id = hk.external_id = hk.finish_at = hk.started_at = None

    def _inspections(self, now: datetime) -> None:
        for t in self._board():
            if t["status"] != "INSPECTING":
                continue
            finished = datetime.fromisoformat(t["cleaningFinishedAt"])
            if now < finished + timedelta(minutes=INSPECTION_MINUTES):
                continue
            b = self.behaviors[t["outbound"]["externalId"]]
            if b.rejected_once and t["id"] not in self.rejected:
                self.rejected.add(t["id"])
                self.api.transition(t["id"], "REJECT_INSPECTION", actor="점검매니저", note="침구 얼룩")
                self._say(now, f"{t['room']['number']} 점검 반려(침구 얼룩) → 재청소")
            else:
                self.api.transition(t["id"], "PASS_INSPECTION", actor="점검매니저")
                late = " ⚠ 마감 초과" if t["risk"]["level"] == "BREACHED" else ""
                self._say(now, f"{t['room']['number']} 입실 가능{late}")

    def _resolve_issues(self, now: datetime) -> None:
        for tid, until in list(self.blocked_until.items()):
            if now >= until:
                self.api.transition(tid, "RESOLVE_ISSUE", actor="시설팀")
                del self.blocked_until[tid]

    def _customer_service(self, now: datetime) -> None:
        """CS 이벤트: 오후 체크인 게스트 한 명이 얼리 체크인을 요청한다."""
        if self.cs_done or not self.early_checkin_request:
            return
        at, wanted = self.early_checkin_request
        if now < self._at(at):
            return
        self.cs_done = True
        target = next(
            (
                t
                for t in sorted(self._board(), key=lambda t: t["room"]["number"])
                if t["inbound"]
                and datetime.fromisoformat(t["inbound"]["checkInAt"]) >= self._at("15:00")
                and t["status"] != "READY"
            ),
            None,
        )
        if target is None:
            return
        room, inbound = target["room"]["number"], target["inbound"]
        wanted_at = self._at(wanted)

        if self.strategy in ("naive", "order"):
            self.api.reschedule(inbound["reservationId"], check_in_at=wanted_at, actor="CS")
            self._say(now, f"CS: {room} 얼리 체크인 {wanted} 요청 → 확인 없이 승인")
            return

        impact = self.api.schedule_impact(inbound["reservationId"], check_in_at=wanted_at)
        if impact["safe"]:
            self.api.reschedule(inbound["reservationId"], check_in_at=wanted_at, actor="CS")
            self._say(now, f"CS: {room} 얼리 체크인 {wanted} → 영향 확인 후 승인")
            return
        # 안전한 가장 이른 시각을 30분 단위로 찾아 역제안
        candidate = wanted_at
        while candidate < datetime.fromisoformat(inbound["checkInAt"]):
            candidate += timedelta(minutes=30)
            if self.api.schedule_impact(inbound["reservationId"], check_in_at=candidate)["safe"]:
                break
        after = impact["inboundTurnover"]["after"]
        self._say(
            now,
            f"CS: {room} 얼리 체크인 {wanted} 요청 → 미리보기 결과 '{after['label']}' → {candidate:%H:%M} 으로 역제안",
        )
        if candidate < datetime.fromisoformat(inbound["checkInAt"]):
            self.api.reschedule(inbound["reservationId"], check_in_at=candidate, actor="CS")

    def _assign_idle(self, now: datetime) -> None:
        idle = [hk for hk in self.staff if hk.turnover_id is None]
        if not idle:
            return
        busy = {hk.turnover_id for hk in self.staff if hk.turnover_id}
        candidates = [t for t in self._board() if t["status"] == "DIRTY" and t["id"] not in busy]
        if self.strategy == "naive":
            candidates.sort(key=lambda t: t["room"]["number"])
        else:
            # 보드가 계산한 작업 순번(인력 경합 반영)을 따른다
            candidates.sort(key=lambda t: (t["priority"] is None, t["priority"] or 0))

        # 놀고 있는 인원 수만큼만 배정한다 (길이가 다른 것이 정상)
        for hk, t in zip(idle, candidates, strict=False):
            b = self.behaviors[t["outbound"]["externalId"]]
            standard = t["risk"]["remainingWorkMinutes"] - INSPECTION_MINUTES
            rework = t["inspectionRejectCount"] > 0
            minutes = round(standard * b.clean_factor * (0.5 if rework else 1.0))
            try:
                self.api.assign(t["id"], hk.name, actor="운영매니저")
                self.api.transition(t["id"], "START_CLEANING", actor=hk.name)
            except ApiError as e:
                self._say(now, f"{hk.name}: {t['room']['number']} 시작 실패 ({e.detail})")
                continue
            hk.turnover_id, hk.external_id = t["id"], t["outbound"]["externalId"]
            hk.started_at, hk.finish_at = now, now + timedelta(minutes=minutes)
            slack = t["risk"]["slackMinutes"]
            hint = f" · 여유 {slack}분" if slack is not None else ""
            if self.strategy != "naive" and t["priority"]:
                hint = f" · 순번 {t['priority']}{hint}" + (" · 후순위 조정" if t["deferred"] else "")
            self._say(
                now, f"{hk.name}: {t['room']['number']}({t['room']['typeLabel']}) 청소 시작 · 예상 {minutes}분{hint}"
            )
