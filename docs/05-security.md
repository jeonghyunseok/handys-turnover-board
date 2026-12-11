# 05. 보안 점검

> 작은 과제라도 **운영에 그대로 올라갔을 때 사고가 나지 않는가**를 기준으로 다섯 바퀴 점검했다.
> 각 바퀴는 "AI 가 생성한 코드가 기본값으로 놓치기 쉬운 것"을 찾는 데 집중했고,
> 고친 항목마다 **어디서 막는지(코드)** 와 **막히는지 확인하는 방법(테스트·명령)** 을 함께 남겼다.

## 한눈에

| 바퀴 | 범위 | 대표 발견 → 조치 |
|---|---|---|
| 1 | API 경계 | 인증 없음 → 서비스 토큰(상수 시간 비교) · DB 컬럼보다 긴 값이 500 → 400 · 오류에 내부 클래스명 노출 → errorId |
| 2 | 데이터·출력 | CSV 수식 주입, 터미널 이스케이프, 마크다운 표 깨기, 행위자 헤더 줄바꿈으로 이력 위조 → 모두 중화 |
| 3 | 프런트 | 브라우저가 모든 백엔드 API 를 호출 가능 → BFF 허용 목록 · 토큰은 서버에만 · CSP 등 보안 헤더 |
| 4 | 인프라 | HTTP 평문 · 무제한 egress · 쓰기 가능한 루트 FS · DB 평문 연결 → HTTPS 강제, egress 443/5432, read-only FS, `rds.force_ssl` |
| 5 | 공급망·CI | 태그로 고정된 Actions · CI 토큰 쓰기 권한 · 설치 스크립트 실행 · 취약 의존성 → SHA 고정, `contents: read`, `--ignore-scripts`, audit, gitleaks |

## 1바퀴 — API 경계

| 위협 | 놓치기 쉬운 이유 | 조치 (코드) | 확인 |
|---|---|---|---|
| 누구나 API 호출 | 데모라 인증을 빼먹고, 나중에 붙이려다 잊음 | `X-Api-Token` 서비스 토큰, `MessageDigest.isEqual` 상수 시간 비교 (`common/ApiSecurity.kt` `ApiTokenFilter`) | `ApiSecurityTest` "토큰 없이 API 를 직접 호출하면 401", "틀린 토큰이면 401, 맞는 토큰이면 200" |
| 운영에 데모 설정 그대로 배포 | 환경변수 하나 빠져도 앱은 잘 뜸 | `SECURITY_REQUIRED=true` 면 토큰 없음·데모 시계·기본 DB 비밀번호일 때 **기동 거부** (`ProductionSafetyGuard`) | `ProductionSafetyGuardTest` 3건 |
| 시계 조작 API 가 운영에 열림 | 테스트용 엔드포인트가 프로필과 무관하게 등록됨 | `CLOCK_MODE=demo` 일 때만 빈 등록 | `DemoEndpointDisabledTest` "운영 모드에서는 데모 시계 API 가 404" |
| 긴 입력 → DB 오류 500 | `@Size` 를 DB 컬럼 길이와 맞추지 않음 | 요청 DTO `@Size` 를 마이그레이션 컬럼 길이와 일치 (`api/Controllers.kt` `ImportRowRequest`) | "DB 컬럼보다 긴 값은 500 이 아니라 400 으로 막는다" |
| 거대 본문으로 메모리 소모 | 기본 설정은 본문 크기 무제한에 가까움 | 5MB 초과는 파싱 전에 413 (`RequestSizeLimitFilter`), 폼 1MB | "5MB 가 넘는 본문은 파싱 전에 413" |
| 오류 메시지로 내부 구조 노출 | Spring 기본 오류·예외 메시지를 그대로 반환 | `include-message/stacktrace: never`, 알 수 없는 예외는 `errorId` 만 응답하고 상세는 로그 (`common/Errors.kt`) | "잘못된 JSON 이나 enum 은 내부 클래스명을 노출하지 않는다" |
| 헬스체크로 내부 정보 노출 | actuator 기본값이 DB 상태 등 상세를 보여줌 | `show-details: never`, `info.env` 끔 | "헬스체크는 토큰 없이도 열려 있고 상세 정보는 숨긴다" |
| 다른 지점 하우스키퍼에게 배정 | 존재 여부만 보고 소속은 안 봄 (IDOR 류) | 배정 대상이 그 지점 소속인지 검사 → 400 | `TurnoverFlowIntegrationTest` "없는 지점은 … 404, 다른 지점 하우스키퍼는 배정할 수 없다" |
| 동시 변경으로 상태 덮어쓰기 | 현장 2명이 같은 방을 동시에 누름 | JPA `@Version` 낙관적 잠금 → 409 | "버전이 다르면 동시 변경으로 보고 거절한다" |
| 비정상적인 숙박 기간 | 1년 넘는 예약 하나가 계산을 오염 | 366일 상한 (`ReservationService.MAX_STAY`) | 적재 시 거절 행으로 보고 |
| SQL 주입 | — | JPA 파생 쿼리·JPQL 파라미터 바인딩만 사용, 문자열로 만든 SQL 없음 | 코드 검색으로 확인 |

## 2바퀴 — 데이터·개인정보·출력

| 위협 | 놓치기 쉬운 이유 | 조치 (코드) | 확인 |
|---|---|---|---|
| CSV 수식 주입 | 게스트 이름이 `=HYPERLINK(...)` 이면 엑셀에서 실행됨. 출력 쪽은 거의 검사하지 않음 | 셀이 `= + - @ \t \r` 로 시작하면 `'` 를 붙임 (`scripts/turnover_ops/safety.py` `csv_cell`) | `test_csv_formula_injection_is_neutralized`, `test_written_csv_does_not_start_cells_with_formula` |
| 터미널 이스케이프 주입 | 예약 데이터를 CLI 에 그대로 출력하면 터미널 제어 문자가 실행됨 | 출력 전에 제어 문자 제거 (`safety.terminal`) | `test_terminal_escape_sequences_are_stripped` |
| 리포트 표 깨기 | 이름의 `\|` 나 줄바꿈이 마크다운 표를 조작 | `safety.md_cell` 로 이스케이프 | `test_markdown_cell_cannot_break_report_table`, `test_report_escapes_untrusted_names` |
| 이력·로그 위조 | `X-Actor` 헤더에 줄바꿈을 넣어 가짜 로그 줄 생성 | 디코드 후 제어 문자 제거, 50자 제한 (`decodeActor`) | "행위자 헤더의 줄바꿈 등 제어문자는 제거한다" |
| 게스트 개인정보 노출 | 운영 화면에 실명 전체가 필요하지 않음 | 응답에는 마스킹 이름만 (`홍*동`, `Reservation.maskedGuestName`), 연락처 등은 받지 않음 | `TurnoverFlowIntegrationTest` "게스트 이름은 마스킹해서 노출" |
| 거대 CSV 로 메모리 소모 | 로컬 스크립트라 검사를 생략함 | 20MB 상한, 1,000건 단위 분할 전송 (`pms_csv.py`, `api.py`) | — |
| 토큰을 평문으로 원격 전송 | 환경변수만 넣으면 `http://` 로도 보냄 | localhost 가 아닌 곳에는 HTTPS 일 때만 토큰 전송, `file:` 등 다른 스킴 거부 (`api.py`) | `test_refuses_to_send_token_over_plain_http_to_remote_host`, `test_rejects_non_http_schemes` |

## 3바퀴 — 프런트엔드

| 위협 | 놓치기 쉬운 이유 | 조치 (코드) | 확인 |
|---|---|---|---|
| 토큰이 브라우저 번들에 포함 | rewrite 는 요청에 헤더를 붙일 수 없어 `NEXT_PUBLIC_` 토큰으로 브라우저에 넘기기 쉬움 | Next.js Route Handler 가 서버에서만 토큰을 붙이는 BFF (`app/api/[...path]/route.ts`) | 페이지 HTML·JS 에 토큰 문자열 없음을 E2E 로 확인 |
| 브라우저에서 모든 API 호출 가능 | 프록시가 `/api/*` 를 통째로 넘김 → 적재·데모 API 까지 노출 | 화면이 쓰는 메서드·경로만 허용 목록으로 통과, 나머지 404 (`lib/proxyPolicy.ts`) | `proxyPolicy.test.ts` 3건 |
| 경로 조작으로 허용 목록 우회 | `..`, `%2f`, `\` 로 다른 경로를 만들 수 있음 | 해당 패턴은 무조건 거절, 세그먼트 재인코딩 | "메서드가 다르거나 경로 조작이면 거절" |
| 백엔드 응답 헤더·오류가 그대로 노출 | 프록시가 헤더를 전부 복사 | `content-type` 만 돌려주고 `no-store`, 백엔드 장애는 상세 없이 502, 15초 타임아웃, 1MB 본문 제한 | — |
| 클릭재킹·XSS 피해 확대 | 보안 헤더는 기본으로 없음 | CSP(`frame-ancestors 'none'`, 외부 스크립트 금지), `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, HSTS (`next.config.ts`) | Playwright 로 CSP 적용 상태에서 콘솔 오류 0건 |
| XSS 싱크 | — | `dangerouslySetInnerHTML`·`eval` 미사용, React 기본 이스케이프 | 코드 검색으로 확인 |
| 외부 폰트 CDN 의존 | CDN 이 바뀌면 그대로 실행 | Pretendard 를 패키지로 받아 `next/font/local` 로 자체 호스팅 | — |

## 4바퀴 — 인프라 (Terraform, apply 하지 않음)

| 위협 | 놓치기 쉬운 이유 | 조치 (`infra/terraform/modules`) |
|---|---|---|
| HTTP 평문 | 인증서는 "나중에" | `certificate_arn` 필수, 80 은 항상 443 으로 301 |
| 헤더 스머글링 | ALB 기본값 | `drop_invalid_header_fields = true`, 삭제 보호 |
| 봇·대량 요청 | WAF 는 비용·설정 부담으로 생략 | WAFv2: AWS 공통 규칙 + KnownBadInputs + IP 당 요청 수 제한 |
| 컨테이너 탈취 후 외부 통신 | 보안 그룹 egress 기본값이 전체 허용 | 태스크 egress 는 443 과 VPC 내부 5432 만 |
| 컨테이너 안 파일 변조 | 기본은 쓰기 가능 | `readonlyRootFilesystem`, `/tmp` 만 별도 볼륨, Linux capability 전부 제거 |
| DB 평문 연결·외부 노출 | 기본 파라미터 그룹은 SSL 선택 | `rds.force_ssl = 1`, JDBC `sslmode=require`, `publicly_accessible = false` |
| 비밀번호가 tfstate 에 남음 | `random_password` 를 쓰면 state 에 평문 | RDS 관리형 비밀번호(Secrets Manager 자동 생성·회전), API 토큰 값은 CLI 로 넣고 Terraform 은 빈 시크릿만 생성 |
| 침해 흔적 없음 | 로그는 비용이라 끔 | VPC Flow Logs (REJECT) |
| 운영에 데모 설정 | — | 태스크 환경변수 `SECURITY_REQUIRED=true` → 1바퀴의 기동 거부 가드와 연결 |

확인: `terraform fmt -check -recursive`, `terraform validate` (CI `terraform` 작업)

## 5바퀴 — 공급망·CI

| 위협 | 놓치기 쉬운 이유 | 조치 |
|---|---|---|
| Action 태그가 바뀌어 악성 코드 실행 | `@v4` 처럼 태그로 쓰는 게 관례 | 모든 Action 을 커밋 SHA 로 고정 (`.github/workflows/ci.yml`) |
| CI 토큰으로 저장소 변조 | 워크플로 기본 권한이 넓음 | `permissions: contents: read`, `persist-credentials: false` |
| npm 설치 스크립트 실행 | `npm ci` 가 postinstall 을 실행 | `npm ci --ignore-scripts` |
| 취약 의존성 | 새로 생긴 취약점은 코드 변경 없이 생김 | `npm audit --omit=dev --audit-level=high` 를 CI 에서 실패 조건으로, Dependabot(gradle·npm·actions·docker·terraform) |
| 이미 알려진 취약점 방치 | 하위 의존성이라 직접 버전을 안 봄 | Next.js 가 끌어오는 `postcss` 를 `overrides` 로 패치 버전 고정 → audit 0건 |
| 비밀값 커밋 | `.env` 나 테스트 토큰이 섞임 | gitleaks 를 전체 이력에 대해 CI 에서 실행 (`.gitleaks.toml` 은 테스트용 값만 허용) |
| Gradle wrapper 바꿔치기 | `gradle-wrapper.jar` 는 바이너리라 리뷰에서 안 보임 | `gradle/actions/wrapper-validation` |
| Python 보안 실수 | 표준 라이브러리만 써서 검사기를 안 돌림 | `ruff` 의 bandit(S)·bugbear(B) 규칙을 CI 에서 실행, 예외는 사유와 함께 명시 |
| 로컬 포트 외부 노출 | `ports: "5432:5432"` 는 모든 인터페이스에 열림 | docker-compose 포트를 `127.0.0.1` 에만 바인딩, 비밀번호·토큰은 `.env` 로 |

## 직접 확인하는 방법

백엔드를 토큰과 함께 띄운 뒤 (`API_TOKEN=local-dev-token CLOCK_MODE=demo ./gradlew bootRun`):

```bash
curl -s -o /dev/null -w "%{http_code}\n" localhost:8080/api/properties
```
→ `401` (토큰 없이 직접 호출)

```bash
curl -s -o /dev/null -w "%{http_code}\n" localhost:3000/api/properties
```
→ `200` (BFF 가 서버에서 토큰을 붙임)

```bash
curl -s -o /dev/null -w "%{http_code}\n" -X POST localhost:3000/api/reservations/import
```
→ `404` (화면이 쓰지 않는 API 는 BFF 에서 차단)

```bash
SECURITY_REQUIRED=true ./gradlew bootRun
```
→ 기동 실패: "API 토큰 미설정, 로컬 기본 DB 비밀번호"

## 알고 있는 한계 (범위 밖으로 둔 것)

| 한계 | 이유 | 운영 전환 시 |
|---|---|---|
| 사용자 로그인 없음 (서비스 토큰 하나) | 과제 범위는 "준비 마감 계산"이고 인증은 회사 SSO 와 붙여야 의미가 있음 | 사내 SSO(OIDC) + 역할(매니저/하우스키퍼) 기반 권한 |
| `X-Actor` 는 자기 신고 | 위 이유로 사용자 식별이 없음 | 로그인 세션의 사용자로 대체 |
| `sslmode=require` (인증서 검증 안 함) | RDS CA 번들을 이미지에 넣는 작업이 필요 | `verify-full` + RDS CA 번들 |
| CSP 에 `'unsafe-inline'` (script) | Next.js 인라인 부트스트랩 스크립트 | 미들웨어에서 nonce 발급 |
| ECS 태스크 1개 | 위험 감시 스케줄러 중복 방지 | ShedLock 후 다중 태스크 |
| 감사 로그 별도 저장소 없음 | 상태 변경 이력은 DB 에 남음 | CloudWatch/S3 로 불변 보관 |
