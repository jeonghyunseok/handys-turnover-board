"""PMS 예약 export(CSV) 파싱·검증.

PMS 마다 export 형식이 다르다는 가정 하에, 이 모듈이 "외부 형식 → 내부 적재 형식" 경계를 맡는다.
실제 PMS API 로 바꿀 때 이 모듈만 교체하면 된다.

기대 형식 (헤더 한글, 지점 로컬 시각):
    예약번호,지점코드,객실번호,채널,투숙객,체크인,체크아웃,상태
    HX-1001,GANGNAM,301,에어비앤비,홍길동,2026-12-13 15:00,2026-12-14 11:00,확정
"""

from __future__ import annotations

import csv
import io
from dataclasses import dataclass, field
from datetime import datetime, tzinfo
from pathlib import Path

from . import KST
from .safety import csv_cell, terminal

HEADERS = ["예약번호", "지점코드", "객실번호", "채널", "투숙객", "체크인", "체크아웃", "상태"]

CHANNELS = {
    "에어비앤비": "AIRBNB",
    "airbnb": "AIRBNB",
    "아고다": "AGODA",
    "agoda": "AGODA",
    "부킹닷컴": "BOOKING",
    "booking": "BOOKING",
    "booking.com": "BOOKING",
    "야놀자": "YANOLJA",
    "yanolja": "YANOLJA",
    "자사": "DIRECT",
    "direct": "DIRECT",
    "자사앱": "DIRECT",
}

STATUSES = {
    "확정": "CONFIRMED",
    "confirmed": "CONFIRMED",
    "취소": "CANCELLED",
    "cancelled": "CANCELLED",
    "canceled": "CANCELLED",
}

DATETIME_FORMATS = ("%Y-%m-%d %H:%M", "%Y-%m-%d %H:%M:%S", "%Y/%m/%d %H:%M", "%Y.%m.%d %H:%M")


@dataclass
class ParseError:
    line: int
    external_id: str
    message: str

    def __str__(self) -> str:
        return f"{self.line}행 [{self.external_id or '-'}] {self.message}"


@dataclass
class ParseResult:
    rows: list[dict] = field(default_factory=list)
    errors: list[ParseError] = field(default_factory=list)


def parse_datetime(value: str, tz: tzinfo = KST) -> datetime:
    value = value.strip()
    for fmt in DATETIME_FORMATS:
        try:
            return datetime.strptime(value, fmt).replace(tzinfo=tz)
        except ValueError:
            continue
    try:  # ISO 8601 (오프셋 포함 가능)
        dt = datetime.fromisoformat(value)
        return dt if dt.tzinfo else dt.replace(tzinfo=tz)
    except ValueError:
        raise ValueError(f"시각 형식을 알 수 없음: '{value}'") from None


def parse(text: str, tz: tzinfo = KST) -> ParseResult:
    """CSV 텍스트를 적재용 dict 목록으로 변환한다. 행 단위로 검증해 잘못된 행만 오류로 모은다."""
    result = ParseResult()
    reader = csv.DictReader(io.StringIO(text.lstrip("﻿")))  # 엑셀 저장 시 붙는 BOM 제거
    missing = [h for h in HEADERS if h not in (reader.fieldnames or [])]
    if missing:
        result.errors.append(ParseError(1, "", f"필수 헤더 누락: {', '.join(missing)}"))
        return result

    seen: dict[str, int] = {}
    for line_no, raw in enumerate(reader, start=2):
        rec = {k: terminal(v or "").strip() for k, v in raw.items() if k}
        ext_id = rec["예약번호"]
        try:
            if not ext_id:
                raise ValueError("예약번호 없음")
            if ext_id in seen:
                raise ValueError(f"예약번호 중복 ({seen[ext_id]}행과 동일)")
            for col in ("지점코드", "객실번호", "투숙객"):
                if not rec[col]:
                    raise ValueError(f"{col} 없음")
            check_in = parse_datetime(rec["체크인"], tz)
            check_out = parse_datetime(rec["체크아웃"], tz)
            if check_in >= check_out:
                raise ValueError("체크인이 체크아웃보다 늦거나 같음")
            status = STATUSES.get(rec["상태"].lower() or "확정")
            if status is None:
                raise ValueError(f"알 수 없는 상태 '{rec['상태']}'")
        except ValueError as e:
            result.errors.append(ParseError(line_no, ext_id, str(e)))
            continue

        seen[ext_id] = line_no
        result.rows.append(
            {
                "externalId": ext_id,
                "propertyCode": rec["지점코드"],
                "roomNumber": rec["객실번호"],
                "channel": CHANNELS.get(rec["채널"].lower(), "OTHER"),
                "guestName": rec["투숙객"],
                "checkInAt": check_in.isoformat(),
                "checkOutAt": check_out.isoformat(),
                "status": status,
            }
        )
    return result


MAX_FILE_BYTES = 20 * 1024 * 1024  # 하루치 export 는 수백 KB. 잘못된 파일로 메모리를 소진하지 않게


def parse_file(path: Path, tz: tzinfo = KST) -> ParseResult:
    size = path.stat().st_size
    if size > MAX_FILE_BYTES:
        raise ValueError(f"파일이 너무 큽니다 ({size // 1024 // 1024}MB > {MAX_FILE_BYTES // 1024 // 1024}MB)")
    return parse(path.read_text(encoding="utf-8-sig"), tz)


def write(rows: list[dict], path: Path) -> None:
    """적재 형식 dict 를 다시 PMS export 형식 CSV 로 쓴다 (샘플 데이터 생성용)."""
    reverse_channel = {
        "AIRBNB": "에어비앤비",
        "AGODA": "아고다",
        "BOOKING": "부킹닷컴",
        "YANOLJA": "야놀자",
        "DIRECT": "자사",
    }
    reverse_status = {"CONFIRMED": "확정", "CANCELLED": "취소"}
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow(HEADERS)
        for r in rows:
            w.writerow(
                [
                    csv_cell(v)
                    for v in (
                        r["externalId"],
                        r["propertyCode"],
                        r["roomNumber"],
                        reverse_channel.get(r["channel"], "기타"),
                        r["guestName"],
                        datetime.fromisoformat(r["checkInAt"]).astimezone(KST).strftime("%Y-%m-%d %H:%M"),
                        datetime.fromisoformat(r["checkOutAt"]).astimezone(KST).strftime("%Y-%m-%d %H:%M"),
                        reverse_status[r["status"]],
                    )
                ]
            )
