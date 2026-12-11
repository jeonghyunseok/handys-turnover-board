"""일일 SLA 리포트 (마크다운).

매일 아침 전날 실적을 운영 채널에 올리는 용도. 숫자 나열보다 "다음에 무엇을 바꿀지"가 보이도록
청소 표준시간 보정 제안을 함께 낸다.
"""

from __future__ import annotations

from datetime import date, datetime

from . import KST
from .safety import md_cell

CALIBRATION_THRESHOLD = 0.15  # 실측이 표준 대비 ±15% 를 넘으면 보정 제안
MIN_SAMPLES = 3


def _pct(v: float | None) -> str:
    return "-" if v is None else f"{v * 100:.1f}%"


def _min(v: float | None) -> str:
    return "-" if v is None else f"{v:.0f}분"


def _hhmm(iso: str | None) -> str:
    return "-" if not iso else datetime.fromisoformat(iso).astimezone(KST).strftime("%H:%M")


def calibration_suggestions(
    metrics: dict, threshold: float = CALIBRATION_THRESHOLD, min_samples: int = MIN_SAMPLES
) -> list[str]:
    out = []
    for c in metrics["cleanTimeByType"]:
        actual, standard, n = c["actualAvgMinutes"], c["standardMinutes"], c["samples"]
        if actual is None or n < min_samples:
            continue
        diff = (actual - standard) / standard
        if abs(diff) >= threshold:
            direction = "늘리는" if diff > 0 else "줄이는"
            out.append(
                f"{c['label']}: 실측 평균 {actual:.0f}분 vs 표준 {standard}분({diff:+.0%}, n={n}) "
                f"→ 표준을 {round(actual)}분으로 {direction} 것을 검토"
            )
    return out


def render(property_name: str, day: date, metrics: dict, board: dict) -> str:
    late = [t for t in board["turnovers"] if t["risk"]["readyLate"] or t["risk"]["level"] == "BREACHED"]
    lines = [
        f"# {md_cell(property_name)} 턴오버 SLA 리포트 · {day:%Y-%m-%d}",
        "",
        "## 요약",
        "",
        "| 지표 | 값 |",
        "|---|---|",
        f"| 정시 준비율 | **{_pct(metrics['onTimeRate'])}** ({metrics['onTime']}/{metrics['decided']}) |",
        f"| SLA 위반 | {metrics['late']}건 |",
        f"| 평균 조기 경보 리드타임 | {_min(metrics['avgEarlyWarningLeadMinutes'])} |",
        f"| 평균 퇴실→입실 가능 | {_min(metrics['avgCheckoutToReadyMinutes'])} |",
        f"| 점검 반려 / 이슈 보고 | {metrics['inspectionRejects']}건 / {metrics['issuesReported']}건 |",
        "",
        "## SLA 위반 객실",
        "",
    ]
    if late:
        lines += ["| 객실 | 타입 | 마감 | 입실 가능 | 담당 |", "|---|---|---|---|---|"]
        for t in sorted(late, key=lambda t: t["room"]["number"]):
            lines.append(
                f"| {md_cell(t['room']['number'])} | {md_cell(t['room']['typeLabel'])} "
                f"| {_hhmm(t['risk']['deadline'])} | {_hhmm(t['readyAt'])} | {md_cell(t['assignee'] or '-')} |"
            )
    else:
        lines.append("없음 🎉")

    lines += ["", "## 청소 실측 vs 표준", "", "| 타입 | 표준 | 실측 평균 | 표본 |", "|---|---|---|---|"]
    for c in metrics["cleanTimeByType"]:
        lines.append(
            f"| {md_cell(c['label'])} | {c['standardMinutes']}분 | {_min(c['actualAvgMinutes'])} | {c['samples']} |"
        )

    suggestions = calibration_suggestions(metrics)
    lines += ["", "## 다음 액션 제안", ""]
    lines += [f"- {s}" for s in suggestions] or ["- 표준시간 보정 필요 없음"]
    lines.append("")
    return "\n".join(lines)
