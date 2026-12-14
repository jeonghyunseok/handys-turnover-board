from __future__ import annotations

import argparse
import json
from datetime import date, timedelta
from pathlib import Path
from urllib.parse import quote

from .api import TurnoverApi

DAYS_BEFORE = 2
DAYS_AFTER = 1


def day_range(today: date) -> list[date]:
    return [today + timedelta(days=n) for n in range(-DAYS_BEFORE, DAYS_AFTER + 1)]


def record(api: TurnoverApi) -> dict:
    snapshot: dict[str, object] = {}

    def keep(path: str, role: str = "MANAGER", actor: str | None = None) -> object:
        snapshot[path] = api.get(path, role=role, actor=actor)
        return snapshot[path]

    properties = keep("/api/properties")
    turnover_ids: set[int] = set()
    for prop in properties:
        base = f"/api/properties/{prop['id']}"
        staff = keep(f"{base}/housekeepers")
        keep(f"{base}/housekeepers/contacts")
        today = date.fromisoformat(keep(f"{base}/board")["date"])
        keep(f"{base}/events")
        for day in day_range(today):
            board = keep(f"{base}/board?date={day.isoformat()}")
            keep(f"{base}/events?date={day.isoformat()}")
            turnover_ids.update(t["id"] for t in board["turnovers"])
        for person in staff:
            keep(f"{base}/housekeepers/{quote(person['code'])}/tasks", role="HOUSEKEEPER", actor=person["code"])
    for turnover_id in sorted(turnover_ids):
        keep(f"/api/turnovers/{turnover_id}")
    return snapshot


def main() -> int:
    parser = argparse.ArgumentParser(description="실행 중인 서버 응답을 목업 데이터로 저장")
    parser.add_argument("--api", default="http://localhost:8080")
    parser.add_argument("--out", default="../frontend/public/mock/snapshot.json")
    args = parser.parse_args()
    snapshot = record(TurnoverApi(base_url=args.api, actor="mock-recorder"))
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(snapshot, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"응답 {len(snapshot)}개 → {out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
