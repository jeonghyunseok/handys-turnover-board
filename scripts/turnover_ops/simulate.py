from __future__ import annotations

import random
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta

from . import KST
from .api import ApiError, TurnoverApi

STRATEGIES = ("naive", "board")

STANDARD_CLEAN_MINUTES = {"STUDIO": 40, "DOUBLE": 50, "FAMILY": 80, "PENTHOUSE": 120}

@dataclass
class GuestBehavior:
    checkout_offset_min: int
    clean_factor: float

@dataclass
class Housekeeper:
    name: str
    turnover_id: int | None = None
    finish_at: datetime | None = None
    room_id: int | None = None

@dataclass
class SimulationResult:
    strategy: str
    decided: int
    on_time: int
    log: list[str] = field(default_factory=list)
    late_rooms: list[str] = field(default_factory=list)

    @property
    def rate(self) -> float | None:
        return self.on_time / self.decided if self.decided else None

def behavior_for(room: str, day: date, seed: int) -> GuestBehavior:
    rng = random.Random(f"{seed}:{day}:{room}")
    offset = rng.choices([-40, -20, -10, 0, 0, 10, 25, 45], weights=[5, 10, 15, 30, 20, 10, 6, 4])[0]
    return GuestBehavior(checkout_offset_min=offset, clean_factor=round(rng.uniform(0.85, 1.35), 2))

class DaySimulation:
    def __init__(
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
        self.property = api.property_by_code(property_code)
        names = [h["name"] for h in api.housekeepers(self.property["id"])]
        self.staff = [Housekeeper(n) for n in names[: housekeepers or len(names)]]
        self.log: list[str] = []

    def _at(self, hhmm: str) -> datetime:
        h, m = map(int, hhmm.split(":"))
        return datetime.combine(self.day, time(h, m), KST)

    def _say(self, now: datetime, msg: str) -> None:
        line = f"{now:%H:%M}  {msg}"
        self.log.append(line)
        if self.verbose:
            print(line)

    def _board(self) -> dict:
        return self.api.board(self.property["id"], self.day)

    def _behavior(self, t: dict) -> GuestBehavior:
        return behavior_for(t["room"]["number"], self.day, self.seed)

    def run(self) -> SimulationResult:
        now = self.start
        self.api.set_clock(now)
        self._say(
            now,
            f"[{self.strategy}] {self.property['name']} · 하우스키퍼 {len(self.staff)}명 · "
            f"퇴실 {self._board()['summary']['total']}실",
        )
        while now <= self.end:
            self.api.set_clock(now)
            turnovers = self._board()["turnovers"]
            self._guest_checkouts(now, turnovers)
            self._finish_cleaning(now)
            self._start_cleaning(now)
            now += self.step

        board = self._board()
        s = board["summary"]
        late = [
            t["room"]["number"]
            for t in board["turnovers"]
            if t["risk"]["level"] == "BREACHED" or (t["status"] == "READY" and (t["risk"]["slackMinutes"] or 0) < 0)
        ]
        result = SimulationResult(self.strategy, s["decided"], s["onTime"], self.log, late)
        if result.rate is not None:
            self._say(
                now,
                f"[{self.strategy}] 종료 · 정시 준비율 {result.rate * 100:.1f}% ({result.on_time}/{result.decided})",
            )
        return result

    def _guest_checkouts(self, now: datetime, turnovers: list[dict]) -> None:
        for t in turnovers:
            if t["status"] != "WAITING_CHECKOUT":
                continue
            b = self._behavior(t)
            if now >= datetime.fromisoformat(t["checkOutAt"]) + timedelta(minutes=b.checkout_offset_min):
                self.api.door_event(t["room"]["id"], "GUEST_EXIT")
                self._say(
                    now, f"{t['room']['number']} 퇴실" + (" (예정보다 늦음)" if b.checkout_offset_min > 0 else "")
                )

    def _finish_cleaning(self, now: datetime) -> None:
        for hk in self.staff:
            if hk.turnover_id is not None and hk.finish_at and now >= hk.finish_at:
                self.api.door_event(hk.room_id, "STAFF_EXIT", hk.name)
                hk.turnover_id = hk.finish_at = hk.room_id = None

    def _start_cleaning(self, now: datetime) -> None:
        idle = [hk for hk in self.staff if hk.turnover_id is None]
        if not idle:
            return
        candidates = [t for t in self._board()["turnovers"] if t["status"] == "DIRTY"]
        if self.strategy == "naive":
            candidates.sort(key=lambda t: t["room"]["number"])
        else:
            candidates.sort(key=lambda t: (t["priority"] is None, t["priority"] or 0))

        for hk, t in zip(idle, candidates, strict=False):
            minutes = round(STANDARD_CLEAN_MINUTES[t["room"]["type"]] * self._behavior(t).clean_factor)
            try:
                self.api.door_event(t["room"]["id"], "STAFF_ENTER", hk.name)
            except ApiError as e:
                self._say(now, f"{hk.name}: {t['room']['number']} 시작 실패 ({e.detail})")
                continue
            hk.turnover_id, hk.finish_at, hk.room_id = t["id"], now + timedelta(minutes=minutes), t["room"]["id"]
            slack = t["risk"]["slackMinutes"]
            hint = f" · 여유 {slack}분" if slack is not None else ""
            if self.strategy == "board" and t["priority"]:
                hint = f" · 순번 {t['priority']}{hint}" + (" · 뒤로 미룸" if t["deferred"] else "")
            self._say(
                now, f"{hk.name}: {t['room']['number']}({t['room']['typeLabel']}) 청소 시작 · 실제 {minutes}분{hint}"
            )
