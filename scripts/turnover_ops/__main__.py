"""CLI.

python -m turnover_ops sample   --property GANGNAM --date 2026-12-14 --out out/pms-export.csv
python -m turnover_ops load     out/pms-export.csv
python -m turnover_ops simulate --property GANGNAM --date 2026-12-14 --strategy board
python -m turnover_ops compare  --property GANGNAM --date 2026-12-14
python -m turnover_ops report   --property GANGNAM --date 2026-12-14
"""

from __future__ import annotations

import argparse
import os
import sys
from datetime import date, datetime
from pathlib import Path

from . import KST, pms_csv, report, sample_data
from .api import ApiError, TurnoverApi
from .safety import terminal
from .simulate import STRATEGIES, DaySimulation


def _api(args) -> TurnoverApi:
    return TurnoverApi(base_url=args.api)


def _today() -> date:
    return datetime.now(KST).date()


def cmd_sample(args) -> int:
    api = _api(args)
    prop = api.property_by_code(args.property)
    rooms = api.rooms(prop["id"])
    rows = sample_data.generate_day(args.property, rooms, args.date, seed=args.seed)
    pms_csv.write(rows, Path(args.out))
    print(f"{len(rows)}건 → {args.out}")
    return 0


def cmd_load(args) -> int:
    parsed = pms_csv.parse_file(Path(args.csv))
    for e in parsed.errors:
        print(f"  ✗ 파싱 오류 {terminal(e)}", file=sys.stderr)
    if not parsed.rows:
        print("적재할 행이 없습니다.", file=sys.stderr)
        return 1
    if args.dry_run:
        print(f"[dry-run] 유효 {len(parsed.rows)}건, 오류 {len(parsed.errors)}건")
        return 0 if not parsed.errors else 2
    result = _api(args).import_reservations(parsed.rows)
    print(
        f"적재: 신규 {result['created']} · 변경 {result['updated']} · "
        f"동일 {result['unchanged']} · 거절 {len(result['rejected'])}"
    )
    for r in result["rejected"]:
        print(f"  ✗ {terminal(r['externalId'])}: {terminal(r['reason'])}", file=sys.stderr)
    return 0 if not (parsed.errors or result["rejected"]) else 2


def _seed_day(api: TurnoverApi, code: str, day: date, seed: int) -> dict:
    prop = api.property_by_code(code)
    api.reset(prop["id"])
    rows = sample_data.generate_day(code, api.rooms(prop["id"]), day, seed=seed)
    result = api.import_reservations(rows)
    print(f"예약 적재: {result['created']}건 (거절 {len(result['rejected'])})")
    return prop


def cmd_simulate(args) -> int:
    api = _api(args)
    if not args.keep:
        _seed_day(api, args.property, args.date, args.seed)
    sim = DaySimulation(
        api,
        args.property,
        args.date,
        strategy=args.strategy,
        seed=args.seed,
        housekeepers=args.housekeepers,
        end=args.until,
        verbose=not args.quiet,
    )
    sim.run()
    return 0


def _parse_seeds(spec: str | None, default: int) -> list[int]:
    if not spec:
        return [default]
    if "-" in spec:
        a, b = map(int, spec.split("-"))
        return list(range(a, b + 1))
    return [int(x) for x in spec.split(",")]


def cmd_compare(args) -> int:
    api = _api(args)
    seeds = _parse_seeds(args.seeds, args.seed)
    totals = {k: [0, 0] for k in STRATEGIES}
    per_seed = []
    last = {}
    for seed in seeds:
        rates = {}
        for strategy in STRATEGIES:
            if len(seeds) == 1:
                print(f"\n=== {strategy} ===")
            _seed_day(api, args.property, args.date, seed) if len(seeds) == 1 else _seed_day_quiet(
                api, args.property, args.date, seed
            )
            sim = DaySimulation(
                api,
                args.property,
                args.date,
                strategy=strategy,
                seed=seed,
                housekeepers=args.housekeepers,
                verbose=args.verbose,
            )
            r = sim.run()
            last[strategy] = r
            totals[strategy][0] += r.metrics["onTime"]
            totals[strategy][1] += r.metrics["decided"]
            rates[strategy] = r.metrics
        per_seed.append((seed, rates))

    def pct(on, dec):
        return "-" if not dec else f"{on / dec * 100:.1f}%"

    print("\n같은 예약·같은 인력·같은 게스트 행동. 다른 것은 운영 방식뿐")
    print(
        "naive = 객실 번호순 + 얼리 체크인 무조건 승인 / "
        "order = 보드 작업 순번 + 무조건 승인 / "
        "board = 보드 작업 순번 + 미리보기 후 승인\n"
    )
    if len(seeds) == 1:
        print("| 전략 | 정시 준비율 | SLA 위반 | 평균 경보 리드타임 | 위반 객실 |")
        print("|---|---|---|---|---|")
        for r in last.values():
            m = r.metrics
            lead = "-" if m["avgEarlyWarningLeadMinutes"] is None else f"{m['avgEarlyWarningLeadMinutes']:.0f}분"
            print(
                f"| {r.strategy} | {pct(m['onTime'], m['decided'])} ({m['onTime']}/{m['decided']}) "
                f"| {m['late']} | {lead} | {', '.join(r.late_rooms) or '-'} |"
            )
    else:
        print("| seed | naive | order | board | board - naive (건) |")
        print("|---|---|---|---|---|")
        better = worse = 0
        for seed, m in per_seed:
            diff = m["board"]["onTime"] - m["naive"]["onTime"]
            better += diff > 0
            worse += diff < 0
            cells = " | ".join(pct(m[k]["onTime"], m[k]["decided"]) for k in STRATEGIES)
            print(f"| {seed} | {cells} | {diff:+d} |")
        cells = " | ".join(f"**{pct(*totals[k])}** ({totals[k][0]}/{totals[k][1]})" for k in STRATEGIES)
        print(f"| **합계** | {cells} | 개선 {better} · 동일 {len(seeds) - better - worse} · 악화 {worse} |")
    print("\n※ 마지막 실행(board) 결과가 보드에 남아 있습니다.")
    return 0


def _seed_day_quiet(api: TurnoverApi, code: str, day: date, seed: int) -> None:
    prop = api.property_by_code(code)
    api.reset(prop["id"])
    api.import_reservations(sample_data.generate_day(code, api.rooms(prop["id"]), day, seed=seed))


def cmd_report(args) -> int:
    api = _api(args)
    prop = api.property_by_code(args.property)
    metrics = api.metrics(prop["id"], args.date, args.date)
    board = api.board(prop["id"], args.date)
    md = report.render(prop["name"], args.date, metrics, board)
    out = Path(args.out or f"out/sla-report-{args.property}-{args.date}.md")
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(md, encoding="utf-8")
    print(md)
    print(f"→ {out}")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="turnover-ops", description="턴오버 보드 운영 자동화")
    parser.add_argument("--api", default=os.environ.get("TURNOVER_API_URL", "http://localhost:8080"))
    sub = parser.add_subparsers(dest="command", required=True)

    def common(p, need_property=True):
        if need_property:
            p.add_argument("--property", default="GANGNAM", help="지점 코드")
        p.add_argument("--date", type=date.fromisoformat, default=_today(), help="영업일 (YYYY-MM-DD, 기본: 오늘 KST)")
        p.add_argument("--seed", type=int, default=7)

    p = sub.add_parser("sample", help="PMS export 형식 샘플 CSV 생성")
    common(p)
    p.add_argument("--out", default="out/pms-export.csv")
    p.set_defaults(func=cmd_sample)

    p = sub.add_parser("load", help="PMS export CSV 검증 후 적재")
    p.add_argument("csv")
    p.add_argument("--dry-run", action="store_true")
    p.set_defaults(func=cmd_load)

    p = sub.add_parser("simulate", help="하루 운영 시뮬레이션 (데모 모드 필요)")
    common(p)
    p.add_argument("--strategy", choices=list(STRATEGIES), default="board")
    p.add_argument("--housekeepers", type=int)
    p.add_argument("--keep", action="store_true", help="초기화·샘플 적재 없이 현재 데이터로 실행")
    p.add_argument("--until", default="17:00", help="이 시각(HH:MM)에서 멈춤. 화면 데모용으로 하루 중간에 세울 때 사용")
    p.add_argument("--quiet", action="store_true")
    p.set_defaults(func=cmd_simulate)

    p = sub.add_parser("compare", help="naive vs board 전략 비교 (데모 모드 필요)")
    common(p)
    p.add_argument("--seeds", help="여러 시나리오 반복: 1-20 또는 1,3,5")
    p.add_argument("--housekeepers", type=int)
    p.add_argument("--verbose", action="store_true")
    p.set_defaults(func=cmd_compare)

    p = sub.add_parser("report", help="일일 SLA 리포트(마크다운)")
    common(p)
    p.add_argument("--out")
    p.set_defaults(func=cmd_report)

    args = parser.parse_args(argv)
    try:
        return args.func(args)
    except ApiError as e:
        print(f"API 오류: {terminal(e)}", file=sys.stderr)
        return 1
    except OSError as e:
        print(f"연결 실패({args.api}): {e}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
