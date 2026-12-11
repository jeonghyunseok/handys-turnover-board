import itertools
from datetime import date, datetime, UTC

from turnover_ops import KST, pms_csv, sample_data

HEADER = "예약번호,지점코드,객실번호,채널,투숙객,체크인,체크아웃,상태\n"


def test_정상_행은_UTC_오프셋이_붙은_ISO_로_변환된다():
    result = pms_csv.parse(HEADER + "HX-1,GANGNAM,301,에어비앤비,홍길동,2026-12-13 15:00,2026-12-14 11:00,확정\n")
    assert result.errors == []
    row = result.rows[0]
    assert row["channel"] == "AIRBNB"
    assert row["status"] == "CONFIRMED"
    assert datetime.fromisoformat(row["checkOutAt"]).astimezone(UTC).hour == 2  # 11:00 KST = 02:00 UTC


def test_엑셀_BOM_과_다양한_날짜_형식을_허용한다():
    text = "﻿" + HEADER + "HX-1,GANGNAM,301,Agoda,홍길동,2026/12/13 15:00,2026.12.14 11:00,confirmed\n"
    result = pms_csv.parse(text)
    assert result.errors == []
    assert result.rows[0]["channel"] == "AGODA"


def test_잘못된_행만_골라내고_나머지는_적재한다():
    text = (
        HEADER
        + "\n".join(
            [
                "HX-1,GANGNAM,301,자사,홍길동,2026-12-13 15:00,2026-12-14 11:00,확정",
                "HX-2,GANGNAM,302,자사,김철수,2026-12-14 15:00,2026-12-14 11:00,확정",  # 역전
                "HX-1,GANGNAM,303,자사,이영희,2026-12-13 15:00,2026-12-14 11:00,확정",  # 중복
                "HX-4,GANGNAM,304,자사,박민수,내일 오후,2026-12-15 11:00,확정",  # 형식
                "HX-5,GANGNAM,305,자사,최지우,2026-12-13 15:00,2026-12-14 11:00,보류",  # 상태
                # 상태가 비면 확정, 채널을 모르면 OTHER
                "HX-6,GANGNAM,306,모름채널,정하늘,2026-12-13 15:00,2026-12-14 11:00,",
            ]
        )
        + "\n"
    )
    result = pms_csv.parse(text)
    assert [r["externalId"] for r in result.rows] == ["HX-1", "HX-6"]
    assert result.rows[1]["channel"] == "OTHER"
    assert [e.line for e in result.errors] == [3, 4, 5, 6]
    assert "중복" in result.errors[1].message
    assert "2행" in result.errors[1].message


def test_필수_헤더가_없으면_전체를_거절한다():
    result = pms_csv.parse("id,room\n1,301\n")
    assert result.rows == []
    assert "필수 헤더 누락" in result.errors[0].message


def test_샘플_데이터를_CSV_로_썼다가_다시_읽어도_같다(tmp_path):
    rooms = [{"number": f"{f}0{n}", "type": "STUDIO"} for f in range(3, 6) for n in range(1, 5)]
    rows = sample_data.generate_day("GANGNAM", rooms, date(2026, 12, 14))
    path = tmp_path / "export.csv"
    pms_csv.write(rows, path)
    parsed = pms_csv.parse_file(path)
    assert parsed.errors == []
    assert [r["externalId"] for r in parsed.rows] == [r["externalId"] for r in rows]
    assert [datetime.fromisoformat(r["checkInAt"]) for r in parsed.rows] == [
        datetime.fromisoformat(r["checkInAt"]) for r in rows
    ]


def test_샘플_데이터는_seed_가_같으면_같고_객실별로_겹치지_않는다():
    rooms = [
        {"number": f"{f}0{n}", "type": t}
        for f in range(3, 9)
        for n, t in enumerate(["STUDIO", "STUDIO", "STUDIO", "DOUBLE"], 1)
    ]
    day = date(2026, 12, 14)
    a = sample_data.generate_day("GANGNAM", rooms, day, seed=1)
    assert a == sample_data.generate_day("GANGNAM", rooms, day, seed=1)
    assert a != sample_data.generate_day("GANGNAM", rooms, day, seed=2)

    by_room: dict[str, list[tuple[datetime, datetime]]] = {}
    for r in a:
        by_room.setdefault(r["roomNumber"], []).append(
            (datetime.fromisoformat(r["checkInAt"]), datetime.fromisoformat(r["checkOutAt"]))
        )
    for stays in by_room.values():
        stays.sort()
        for (_, out), (nxt_in, _) in itertools.pairwise(stays):
            assert out <= nxt_in, "같은 객실 예약이 겹치면 안 된다"

    checkouts_today = [r for r in a if datetime.fromisoformat(r["checkOutAt"]).astimezone(KST).date() == day]
    assert len(checkouts_today) >= len(rooms) * 0.7
