import csv
import io

from turnover_ops import pms_csv
from turnover_ops.safety import csv_cell, terminal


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
