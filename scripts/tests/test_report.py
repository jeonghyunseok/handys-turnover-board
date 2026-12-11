from datetime import date

from turnover_ops import report


def _metrics(**over):
    m = {
        "onTimeRate": 0.875,
        "onTime": 14,
        "decided": 16,
        "late": 2,
        "avgEarlyWarningLeadMinutes": 72.4,
        "avgCheckoutToReadyMinutes": 64.0,
        "inspectionRejects": 1,
        "issuesReported": 1,
        "cleanTimeByType": [
            {"roomType": "STUDIO", "label": "스튜디오", "standardMinutes": 40, "actualAvgMinutes": 49.0, "samples": 10},
            {"roomType": "DOUBLE", "label": "더블", "standardMinutes": 50, "actualAvgMinutes": 52.0, "samples": 4},
            {
                "roomType": "PENTHOUSE",
                "label": "펜트하우스",
                "standardMinutes": 120,
                "actualAvgMinutes": 90.0,
                "samples": 2,
            },
            {"roomType": "FAMILY", "label": "패밀리", "standardMinutes": 80, "actualAvgMinutes": None, "samples": 0},
        ],
    }
    m.update(over)
    return m


def test_표준과_15퍼센트_이상_차이나고_표본이_충분할_때만_보정을_제안한다():
    s = report.calibration_suggestions(_metrics())
    assert len(s) == 1  # 스튜디오 +22.5% (n=10). 더블 +4% 는 제외, 펜트하우스는 표본 부족
    assert "스튜디오" in s[0] and "49분" in s[0] and "늘리는" in s[0]


def test_리포트에_위반_객실과_요약이_들어간다():
    board = {
        "turnovers": [
            {
                "room": {"number": "801", "typeLabel": "펜트하우스"},
                "risk": {"readyLate": True, "level": "READY", "deadline": "2026-12-14T04:45:00Z"},
                "readyAt": "2026-12-14T05:10:00Z",
                "assignee": "김하늘",
            },
            {
                "room": {"number": "301", "typeLabel": "스튜디오"},
                "risk": {"readyLate": False, "level": "READY", "deadline": None},
                "readyAt": "2026-12-14T03:00:00Z",
                "assignee": "이도윤",
            },
        ]
    }
    md = report.render("어반스테이 강남", date(2026, 12, 14), _metrics(), board)
    assert "**87.5%** (14/16)" in md
    assert "| 801 | 펜트하우스 | 13:45 | 14:10 | 김하늘 |" in md
    assert "| 301 |" not in md
    assert "표준을 49분으로" in md


def test_위반이_없으면_없음으로_표시():
    md = report.render("X", date(2026, 12, 14), _metrics(late=0, cleanTimeByType=[]), {"turnovers": []})
    assert "없음" in md
    assert "보정 필요 없음" in md
