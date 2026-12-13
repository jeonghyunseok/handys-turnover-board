from __future__ import annotations

import json
import os
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass
from datetime import date, datetime
from typing import Any


class ApiError(RuntimeError):
    def __init__(self, status: int, detail: str):
        super().__init__(f"HTTP {status}: {detail}")
        self.status = status
        self.detail = detail


_LOOPBACK = {"localhost", "127.0.0.1", "::1"}


@dataclass
class TurnoverApi:
    base_url: str = "http://localhost:8080"
    actor: str = "ops-script"
    timeout: float = 30.0
    token: str | None = None

    def __post_init__(self) -> None:
        if self.token is None:
            self.token = os.environ.get("TURNOVER_API_TOKEN") or None
        url = urllib.parse.urlparse(self.base_url)
        if url.scheme not in ("http", "https"):
            raise ValueError("API 주소는 http(s) 여야 합니다")
        internal = os.environ.get("TURNOVER_INTERNAL_HOST")
        if self.token and url.scheme == "http" and url.hostname not in _LOOPBACK and url.hostname != internal:
            raise ValueError("토큰은 HTTPS 로만 보낼 수 있습니다 (localhost 제외)")

    def _request(
        self, method: str, path: str, body: Any | None = None, actor: str | None = None, role: str | None = None
    ) -> Any:
        data = json.dumps(body, ensure_ascii=False, default=_json_default).encode() if body is not None else None
        req = urllib.request.Request(
            self.base_url.rstrip("/") + path,
            data=data,
            method=method,
            headers={
                "Content-Type": "application/json",
                "Accept": "application/json",
                "X-Actor": urllib.parse.quote(actor or self.actor),
                **({"X-Api-Token": self.token} if self.token else {}),
                **({"X-Actor-Role": role} if role else {}),
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as res:
                raw = res.read()
                return json.loads(raw) if raw else None
        except urllib.error.HTTPError as e:
            raw = e.read().decode(errors="replace")
            try:
                detail = json.loads(raw).get("detail", raw)
            except json.JSONDecodeError:
                detail = raw
            raise ApiError(e.code, detail) from None

    def get(self, path: str, role: str = "MANAGER", actor: str | None = None) -> Any:
        return self._request("GET", path, actor=actor, role=role)

    def properties(self) -> list[dict]:
        return self._request("GET", "/api/properties")

    def property_by_code(self, code: str) -> dict:
        for p in self.properties():
            if p["code"] == code:
                return p
        raise ApiError(404, f"지점 코드 {code} 없음")

    def housekeepers(self, property_id: int) -> list[dict]:
        return self._request("GET", f"/api/properties/{property_id}/housekeepers")

    def rooms(self, property_id: int) -> list[dict]:
        return self._request("GET", f"/api/properties/{property_id}/rooms")

    def board(self, property_id: int, day: date | None = None) -> dict:
        q = f"?date={day.isoformat()}" if day else ""
        return self._request("GET", f"/api/properties/{property_id}/board{q}")

    IMPORT_BATCH = 1000

    def import_reservations(self, rows: list[dict]) -> dict:
        total = {"created": 0, "updated": 0, "unchanged": 0, "rejected": []}
        for i in range(0, len(rows), self.IMPORT_BATCH):
            r = self._request(
                "POST", "/api/reservations/import", {"reservations": rows[i : i + self.IMPORT_BATCH]}, actor="pms-sync"
            )
            for k in ("created", "updated", "unchanged"):
                total[k] += r[k]
            total["rejected"] += r["rejected"]
        return total

    def transition(self, turnover_id: int, action: str, actor: str) -> dict:
        return self._request("POST", f"/api/turnovers/{turnover_id}/transitions", {"action": action}, actor=actor)

    def assign(self, turnover_id: int, code: str, manager: str = "지점 매니저") -> dict:
        body = {"assigneeCode": code, "reason": "아침 배정"}
        return self._request("POST", f"/api/turnovers/{turnover_id}/assignee", body, actor=manager, role="MANAGER")

    def door_event(self, room_id: int, kind: str, staff_code: str | None = None) -> dict:
        return self._request("POST", "/api/doorlock/events", {"roomId": room_id, "kind": kind, "staffCode": staff_code})

    def arrivals(self, property_id: int, day: date) -> list[dict]:
        return self._request("GET", f"/api/demo/properties/{property_id}/arrivals?date={day.isoformat()}")

    def quote(self, reservation_code: str, hhmm: str) -> dict:
        return self._request(
            "POST", "/api/guest/early-checkin/quote", {"reservationCode": reservation_code, "time": hhmm}
        )

    def set_clock(self, now: datetime) -> dict:
        return self._request("PUT", "/api/demo/clock", {"now": _iso(now)})

    def reset(self, property_id: int) -> dict:
        return self._request("POST", f"/api/demo/properties/{property_id}/reset")


def _iso(dt: datetime) -> str:
    if dt.tzinfo is None:
        raise ValueError("timezone-aware datetime 이 필요합니다")
    return dt.isoformat()


def _json_default(o: Any) -> str:
    if isinstance(o, datetime):
        return _iso(o)
    if isinstance(o, date):
        return o.isoformat()
    raise TypeError(type(o))
