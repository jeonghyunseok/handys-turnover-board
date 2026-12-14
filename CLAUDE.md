# CLAUDE.md

## Product

- One feature only: predict each room's ready-for-check-in time. Do not add features unless the user asks.
- Users: ADMIN (본사 운영), MANAGER (지점 매니저), HOUSEKEEPER, GUEST, SYSTEM (PMS, door lock).
- Room state changes come from door-lock events (GUEST_EXIT, STAFF_ENTER, STAFF_EXIT). Manual buttons exist only as a correction path with a reason.

## Naming

- Never invent product or feature names. Use the Handys logo and plain Korean nouns (객실 준비 현황, 청소 작업, 변경 기록).
- UI labels are short nouns (수정자, 수동 변경, 문제점). No sentence-style labels, no "한 장으로"-style taglines.

## Design

- Layout: dark left menu, white top bar, gray-header tables, status tags, summary stat cards. Type weight and buttons: urbanstay.co.kr.
- Colors: white/gray surfaces, #111 ink. Color only inside tags. No orange, no red text, no colored side edges, no gradients, no hover scale, no pulsing dots.
- Every visual value comes from `frontend/styles/tokens.css`. New components go on `/settings/design`.
- Motion only on change (reorder, status change, number change). Respect `prefers-reduced-motion`.
- `word-break: keep-all` stays global. Check 390px, 1024px and 1440px widths.

## Code

- No comments in code. Names carry the meaning.
- Backend: domain logic in `turnover/domain` stays pure and unit-tested. Every endpoint has `@Allow`. Schema changes are new Flyway files only; never edit an applied migration.
- Frontend: browser calls go through `app/api/[...path]` (BFF). Add the route to `lib/proxyPolicy.ts` with roles. Tokens and actor headers are set on the server, never by the browser.
- Python scripts: standard library only.

## Commands

```bash
docker compose up --build            # full stack + seed data
docker compose down -v               # reset
cd backend && ./gradlew test         # needs PostgreSQL turnover_test
cd frontend && npm run lint && npm test
cd scripts && python3 -m pytest -q
```

## Before finishing

- Run backend tests, frontend typecheck/tests and Python tests for the parts you touched.
- Rebuild with compose and open the changed screen.
- Commit and push to origin. No force push. No AI attribution lines in commits.
