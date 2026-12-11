"""외부(PMS export·API 응답)에서 온 문자열을 다룰 때의 안전 처리.

바이브 코딩에서 자주 빠지는 세 가지를 한곳에 모았다.
- CSV 수식 주입: 셀이 = + - @ 로 시작하면 엑셀이 수식으로 실행한다 (예: =HYPERLINK(...))
- 터미널 제어문자 주입: 오류 메시지에 섞인 ESC 시퀀스가 운영자 터미널을 조작한다
- 마크다운 표 깨짐: 셀 안의 | 와 줄바꿈이 리포트 표를 깨거나 내용을 위조한다
"""

from __future__ import annotations

import re

_FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")
_CONTROL = re.compile(r"[\x00-\x08\x0b-\x1f\x7f-\x9f]")


def csv_cell(value: object) -> str:
    """CSV 로 내보낼 셀. 수식으로 해석될 수 있으면 앞에 ' 를 붙여 텍스트로 만든다 (OWASP 권고)."""
    s = "" if value is None else str(value)
    return "'" + s if s.startswith(_FORMULA_PREFIXES) else s


def terminal(value: object) -> str:
    """터미널에 출력할 문자열. 줄바꿈을 제외한 제어문자(ESC 등)를 제거한다."""
    return _CONTROL.sub("", str(value))


def md_cell(value: object) -> str:
    """마크다운 표 셀. 제어문자·줄바꿈을 없애고 | 를 이스케이프한다."""
    s = _CONTROL.sub("", str(value)).replace("\r", " ").replace("\n", " ")
    return s.replace("|", "\\|")
