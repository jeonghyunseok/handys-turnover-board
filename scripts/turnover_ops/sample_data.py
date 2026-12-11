"""데모용 하루치 예약 생성.

현실적인 하루를 재현한다:
- 대부분 11:00 체크아웃 / 15:00 체크인
- 일부 레이트 체크아웃(12:00), 얼리 체크인(13:00~14:00), 연박(오늘 턴오버 없음), 후속 예약 없음
- 펜트하우스처럼 청소가 긴 객실에 이른 체크인이 걸리면 위험해진다
seed 가 같으면 항상 같은 데이터가 나온다.
"""

from __future__ import annotations

import random
from datetime import date, datetime, time, timedelta

from . import KST

SURNAMES = "김이박최정강조윤장임한오서신권황안송류홍"
GIVEN = [
    "민준",
    "서연",
    "도윤",
    "하은",
    "지호",
    "수아",
    "예준",
    "지우",
    "하준",
    "서윤",
    "주원",
    "채원",
    "시우",
    "지민",
    "은우",
    "유나",
]
CHANNEL_WEIGHTS = [("AIRBNB", 40), ("AGODA", 20), ("BOOKING", 15), ("YANOLJA", 15), ("DIRECT", 10)]


def _at(day: date, hhmm: str) -> datetime:
    h, m = map(int, hhmm.split(":"))
    return datetime.combine(day, time(h, m), KST)


def _guest(rng: random.Random) -> str:
    return rng.choice(SURNAMES) + rng.choice(GIVEN)


def _channel(rng: random.Random) -> str:
    return rng.choices([c for c, _ in CHANNEL_WEIGHTS], weights=[w for _, w in CHANNEL_WEIGHTS])[0]


def generate_day(property_code: str, rooms: list[dict], day: date, seed: int = 7, prefix: str = "PMS") -> list[dict]:
    """객실 목록과 날짜로 예약 행(적재 형식)을 만든다.

    rooms: [{"number": "301", "type": "STUDIO"}, ...]
    """
    rng = random.Random(f"{seed}:{property_code}:{day}")
    rows: list[dict] = []
    seq = 0

    def add(room: str, check_in: datetime, check_out: datetime) -> None:
        nonlocal seq
        seq += 1
        rows.append(
            {
                "externalId": f"{prefix}-{day:%m%d}-{property_code}-{seq:03d}",
                "propertyCode": property_code,
                "roomNumber": room,
                "channel": _channel(rng),
                "guestName": _guest(rng),
                "checkInAt": check_in.isoformat(),
                "checkOutAt": check_out.isoformat(),
                "status": "CONFIRMED",
            }
        )

    for room in sorted(rooms, key=lambda r: r["number"]):
        number, room_type = room["number"], room["type"]
        roll = rng.random()

        if roll < 0.12:  # 연박: 오늘 턴오버 없음
            add(number, _at(day - timedelta(days=1), "15:00"), _at(day + timedelta(days=1), "11:00"))
            continue

        checkout = "12:00" if rng.random() < 0.12 else "11:00"  # 레이트 체크아웃 승인분
        nights_before = rng.choice([1, 1, 2, 3])
        add(number, _at(day - timedelta(days=nights_before), "15:00"), _at(day, checkout))

        if roll < 0.22:  # 오늘 후속 예약 없음 (공실)
            continue

        if room_type in ("PENTHOUSE", "FAMILY"):
            check_in = rng.choice(["14:00", "15:00", "15:00"])
        else:
            check_in = rng.choices(["13:00", "14:00", "15:00", "16:00"], weights=[10, 20, 55, 15])[0]
        add(number, _at(day, check_in), _at(day + timedelta(days=rng.choice([1, 1, 2])), "11:00"))

    return rows
