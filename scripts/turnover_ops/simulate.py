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
    missed_exit: bool = False
    supply_run: bool = False
    reopen: bool = False


@dataclass
class Housekeeper:
    name: str
    code: str = ""
    turnover_id: int | None = None
    finish_at: datetime | None = None
    room_id: int | None = None
    supply_at: datetime | None = None
    room_number: str = ""
    busy_until: datetime | None = None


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


def behavior_for(room: str, day: date, seed: int, *, mistakes: bool = False) -> GuestBehavior:
    rng = random.Random(f"{seed}:{day}:{room}")
    offset = rng.choices([-40, -20, -10, 0, 0, 10, 25, 45], weights=[5, 10, 15, 30, 20, 10, 6, 4])[0]
    factor = round(rng.uniform(0.85, 1.35), 2)
    if not mistakes:
        return GuestBehavior(checkout_offset_min=offset, clean_factor=factor)
    return GuestBehavior(
        checkout_offset_min=offset,
        clean_factor=factor,
        missed_exit=rng.random() < 0.1,
        supply_run=rng.random() < 0.2,
        reopen=rng.random() < 0.1,
    )


MORNING_ROOMS_PER_PERSON = 3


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
        mistakes: bool = False,
        assign: bool = False,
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
        people = api.housekeepers(self.property["id"])
        self.staff = [Housekeeper(h["name"], h["code"]) for h in people[: housekeepers or len(people)]]
        self.log: list[str] = []
        self.mistakes = mistakes
        self.reopens: list[tuple[datetime, str, int, Housekeeper, str]] = []
        self.assign = assign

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
        return behavior_for(t["room"]["number"], self.day, self.seed, mistakes=self.mistakes)

    def run(self) -> SimulationResult:
        now = self.start
        self.api.set_clock(now)
        self._say(
            now,
            f"[{self.strategy}] {self.property['name']} · 하우스키퍼 {len(self.staff)}명 · "
            f"퇴실 {self._board()['summary']['total']}실",
        )
        if self.assign:
            self._morning_assignment(now)
        while now <= self.end:
            self.api.set_clock(now)
            turnovers = self._board()["turnovers"]
            if now == self._at("10:30"):
                self._guest_questions(now)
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

    def _morning_assignment(self, now: datetime) -> None:
        todo = sorted(
            (t for t in self._board()["turnovers"] if t["status"] != "READY"),
            key=lambda t: (t["priority"] is None, t["priority"] or 0),
        )
        first = todo[: len(self.staff) * MORNING_ROOMS_PER_PERSON]
        for i, t in enumerate(first):
            hk = self.staff[i % len(self.staff)]
            self.api.assign(t["id"], hk.code)
        self._say(
            now,
            f"아침 배정: {len(first)}실을 {len(self.staff)}명에게 작업 순번대로 나눔, "
            f"{len(todo) - len(first)}실은 미배정",
        )

    def _guest_questions(self, now: datetime) -> None:
        arrivals = [
            a
            for a in self.api.arrivals(self.property["id"], self.day)
            if datetime.fromisoformat(a["checkInAt"]).astimezone(KST).hour >= 14
        ]
        rng = random.Random(f"{self.seed}:{self.day}:ask")
        for a in rng.sample(arrivals, min(5, len(arrivals))):
            wanted = rng.choice(["12:30", "13:00", "13:30"])
            q = self.api.quote(a["reservationCode"], wanted)
            self._say(
                now,
                f"{a['roomNumber']} 이른 입실 {wanted} 문의 → {q.get('answer')} {(q.get('offeredAt') or '')[11:16]}",
            )

    def _guest_checkouts(self, now: datetime, turnovers: list[dict]) -> None:
        for t in turnovers:
            if t["status"] != "WAITING_CHECKOUT":
                continue
            b = self._behavior(t)
            if now >= datetime.fromisoformat(t["checkOutAt"]) + timedelta(minutes=b.checkout_offset_min):
                if b.missed_exit:
                    continue
                self.api.door_event(t["room"]["id"], "GUEST_EXIT")
                self._say(
                    now, f"{t['room']['number']} 퇴실" + (" (예정보다 늦음)" if b.checkout_offset_min > 0 else "")
                )

    def _finish_cleaning(self, now: datetime) -> None:
        for hk in self.staff:
            if hk.supply_at and now >= hk.supply_at and hk.room_id is not None:
                out = self.api.door_event(hk.room_id, "STAFF_EXIT", hk.code)
                self.api.door_event(hk.room_id, "STAFF_ENTER", hk.code)
                self._say(now, f"{hk.name}: 비품 가지러 잠깐 나감 → {out.get('ignored') or out.get('applied')}")
                hk.supply_at = None
            if hk.turnover_id is not None and hk.finish_at and now >= hk.finish_at:
                self.api.door_event(hk.room_id, "STAFF_EXIT", hk.code)
                if self.mistakes and behavior_for(hk.room_number, self.day, self.seed, mistakes=True).reopen:
                    self.reopens.append((now + self.step, "STAFF_ENTER", hk.room_id, hk, hk.room_number))
                    self.reopens.append((now + self.step * 2, "STAFF_EXIT", hk.room_id, hk, hk.room_number))
                    hk.busy_until = now + self.step * 2
                hk.turnover_id = hk.finish_at = hk.room_id = None
        for item in [r for r in self.reopens if now >= r[0]]:
            _, kind, room_id, person, number = item
            out = self.api.door_event(room_id, kind, person.code)
            what = "완료 후 다시 들어감" if kind == "STAFF_ENTER" else "다시 나옴"
            self._say(now, f"{person.name}: {number} {what} → {out.get('applied') or out.get('ignored')}")
            self.reopens.remove(item)

    def _start_cleaning(self, now: datetime) -> None:
        idle = [hk for hk in self.staff if hk.turnover_id is None and (hk.busy_until is None or now > hk.busy_until)]
        if not idle:
            return
        candidates = [
            t
            for t in self._board()["turnovers"]
            if t["status"] == "DIRTY"
            or (
                t["status"] == "WAITING_CHECKOUT"
                and self._behavior(t).missed_exit
                and now
                >= datetime.fromisoformat(t["checkOutAt"]) + timedelta(minutes=self._behavior(t).checkout_offset_min)
            )
        ]
        if self.strategy == "naive":
            candidates.sort(key=lambda t: t["room"]["number"])
        else:
            candidates.sort(key=lambda t: (t["priority"] is None, t["priority"] or 0))

        pairs: list[tuple[Housekeeper, dict]] = []
        taken: set[int] = set()
        for hk in idle:
            own = [
                t
                for t in candidates
                if t["id"] not in taken and (not self.assign or t.get("assigneeCode") in (hk.code, None))
            ]
            own.sort(key=lambda t: t.get("assigneeCode") != hk.code)
            if own:
                taken.add(own[0]["id"])
                pairs.append((hk, own[0]))
        for hk, t in pairs:
            minutes = round(STANDARD_CLEAN_MINUTES[t["room"]["type"]] * self._behavior(t).clean_factor)
            try:
                out = self.api.door_event(t["room"]["id"], "STAFF_ENTER", hk.code)
                if out.get("ignored"):
                    self._say(now, f"{hk.name}: {t['room']['number']} 입실 → {out['ignored']}")
                    continue
                if t["status"] == "WAITING_CHECKOUT":
                    self._say(now, f"{t['room']['number']} 게스트 퇴실 기록 누락 → 직원 입실로 퇴실 처리")
            except ApiError as e:
                self._say(now, f"{hk.name}: {t['room']['number']} 시작 실패 ({e.detail})")
                continue
            hk.turnover_id, hk.finish_at, hk.room_id = t["id"], now + timedelta(minutes=minutes), t["room"]["id"]
            hk.room_number = t["room"]["number"]
            if self._behavior(t).supply_run:
                hk.supply_at = now + timedelta(minutes=10)
            slack = t["risk"]["slackMinutes"]
            hint = f" · 여유 {slack}분" if slack is not None else ""
            if self.strategy == "board" and t["priority"]:
                hint = f" · 순번 {t['priority']}{hint}" + (" · 뒤로 미룸" if t["deferred"] else "")
            self._say(
                now, f"{hk.name}: {t['room']['number']}({t['room']['typeLabel']}) 청소 시작 · 실제 {minutes}분{hint}"
            )
