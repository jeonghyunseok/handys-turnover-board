"""턴오버 API 클라이언트 (표준 라이브러리만 사용)."""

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
    # 서비스 토큰. 코드·인자에 적지 않고 환경변수로만 받는다 (셸 히스토리·프로세스 목록 노출 방지)
    token: str | None = None

    def __post_init__(self) -> None:
        if self.token is None:
            self.token = os.environ.get("TURNOVER_API_TOKEN") or None
        url = urllib.parse.urlparse(self.base_url)
        if url.scheme not in ("http", "https"):
            raise ValueError("API 주소는 http(s) 여야 합니다")
        # 토큰을 평문 HTTP 로 외부 호스트에 보내지 않는다
        if self.token and url.scheme == "http" and url.hostname not in _LOOPBACK:
            raise ValueError("토큰은 HTTPS 로만 보낼 수 있습니다 (localhost 제외)")

    def _request(self, method: str, path: str, body: Any | None = None, actor: str | None = None) -> Any:
        data = json.dumps(body, ensure_ascii=False, default=_json_default).encode() if body is not None else None
        req = urllib.request.Request(  # noqa: S310 — 생성자에서 http(s)만 허용
            self.base_url.rstrip("/") + path,
            data=data,
            method=method,
            headers={
                "Content-Type": "application/json",
                "Accept": "application/json",
                # HTTP 헤더는 latin-1 만 허용 → 한글 이름은 퍼센트 인코딩
                "X-Actor": urllib.parse.quote(actor or self.actor),
                **({"X-Api-Token": self.token} if self.token else {}),
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as res:  # noqa: S310 — 생성자에서 http(s)만 허용
                raw = res.read()
                return json.loads(raw) if raw else None
        except urllib.error.HTTPError as e:
            raw = e.read().decode(errors="replace")
            try:
                detail = json.loads(raw).get("detail", raw)
            except json.JSONDecodeError:
                detail = raw
            raise ApiError(e.code, detail) from None

    # --- 지점 ---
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

    def metrics(self, property_id: int, start: date, end: date) -> dict:
        return self._request("GET", f"/api/properties/{property_id}/metrics?from={start}&to={end}")

    # --- 예약 ---
    IMPORT_BATCH = 1000  # 서버 상한(5,000건/요청)보다 작게 나눠 보낸다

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

    def schedule_impact(
        self, reservation_id: int, check_in_at: datetime | None = None, check_out_at: datetime | None = None
    ) -> dict:
        params = {}
        if check_in_at:
            params["checkInAt"] = _iso(check_in_at)
        if check_out_at:
            params["checkOutAt"] = _iso(check_out_at)
        return self._request(
            "GET", f"/api/reservations/{reservation_id}/schedule-impact?{urllib.parse.urlencode(params)}"
        )

    def reschedule(
        self,
        reservation_id: int,
        check_in_at: datetime | None = None,
        check_out_at: datetime | None = None,
        actor: str | None = None,
    ) -> dict:
        body = {k: _iso(v) for k, v in (("checkInAt", check_in_at), ("checkOutAt", check_out_at)) if v}
        return self._request("PATCH", f"/api/reservations/{reservation_id}/schedule", body, actor=actor)

    # --- 턴오버 ---
    def transition(self, turnover_id: int, action: str, actor: str, note: str | None = None) -> dict:
        return self._request(
            "POST", f"/api/turnovers/{turnover_id}/transitions", {"action": action, "note": note}, actor=actor
        )

    def assign(self, turnover_id: int, assignee: str | None, actor: str) -> dict:
        return self._request("PUT", f"/api/turnovers/{turnover_id}/assignee", {"assignee": assignee}, actor=actor)

    def events(self, turnover_id: int) -> list[dict]:
        return self._request("GET", f"/api/turnovers/{turnover_id}/events")

    # --- 데모 ---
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
