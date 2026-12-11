import csv
import io

from turnover_ops import pms_csv
from turnover_ops.report import render
from turnover_ops.safety import csv_cell, md_cell, terminal


def test_csv_formula_injection_is_neutralized():
    for payload in ('=HYPERLINK("http://evil","클릭")', "+1+1", "-2+3", "@SUM(A1)", "\t=1"):
        assert csv_cell(payload).startswith("'"), payload
    assert csv_cell("김하늘") == "김하늘"
    assert csv_cell("2026-12-14 15:00") == "2026-12-14 15:00"


def test_written_csv_does_not_start_cells_with_formula(tmp_path):
    rows = [
        {
            "externalId": "R1",
            "propertyCode": "GANGNAM",
            "roomNumber": "301",
            "channel": "AIRBNB",
            "guestName": "=cmd|' /C calc'!A0",
            "checkInAt": "2026-12-14T15:00:00+09:00",
            "checkOutAt": "2026-12-15T11:00:00+09:00",
            "status": "CONFIRMED",
        }
    ]
    path = tmp_path / "out.csv"
    pms_csv.write(rows, path)
    cells = [c for row in csv.reader(io.StringIO(path.read_text(encoding="utf-8"))) for c in row]
    assert not any(c.startswith(("=", "+", "@")) for c in cells)


def test_terminal_escape_sequences_are_stripped():
    assert terminal("ok\x1b[2J\x1b]0;pwned\x07") == "ok[2J]0;pwned"
    assert "\x1b" not in terminal("\x1b[31mred")


def test_markdown_cell_cannot_break_report_table():
    assert md_cell("a|b\n| 위조 | 행 |") == "a\\|b \\| 위조 \\| 행 \\|"


def test_report_escapes_untrusted_names():
    metrics = {
        "onTimeRate": 1.0,
        "onTime": 1,
        "decided": 1,
        "late": 0,
        "avgEarlyWarningLeadMinutes": None,
        "avgCheckoutToReadyMinutes": None,
        "inspectionRejects": 0,
        "issuesReported": 0,
        "cleanTimeByType": [],
    }
    board = {
        "turnovers": [
            {
                "risk": {"readyLate": True, "level": "READY", "deadline": None},
                "readyAt": None,
                "room": {"number": "301", "typeLabel": "스튜디오"},
                "assignee": "김|하늘\n| 1 |",
            }
        ]
    }
    md = render("지점", __import__("datetime").date(2026, 12, 14), metrics, board)
    row = next(line for line in md.splitlines() if line.startswith("| 301"))
    assert row.count(" | ") == 4  # 셀 5개 그대로
