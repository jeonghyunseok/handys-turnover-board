# 02. 아키텍처

## 문제 정의가 구조를 정한 곳

[01. 문제 정의](01-problem-definition.md)의 문장 한 줄에서 구조 결정이 나왔다. 기술 선택보다 이 표가 먼저다.

| 문제 정의에서 | 구조 결정 | 대가 |
|---|---|---|
| "판매된 입실 시각" — 예약은 수시로 바뀐다 (얼리 체크인, 당일 예약, 취소) | 마감과 다음 예약을 **저장하지 않는다.** 조회할 때마다 현재 예약에서 계산 | 조회마다 계산. 지점 단위(수십 실)라 무시 가능. 수천 실이면 캐시 |
| "늦기 전에 판단" — 판단 규칙이 틀리면 전부 틀린다 | 위험 계산(`RiskCalculator`)과 작업 계획(`CapacityPlanner`)은 **DB·스프링 없는 순수 함수** | 조립 코드(`TurnoverAssembler`)가 한 층 더 생긴다 |
| "되돌려 놓을 수 있는지" — 한 방의 여유는 다른 방에 달려 있다 | 방 하나가 아니라 **하루 전체를 한 번에 계획**하고, 그 결과로 방마다 예상 완료를 낸다 | 방 하나를 볼 때도 하루치를 계산 |
| "시스템에 없다" — 현장 입력이 유일한 진실 | 상태 전이를 **도메인에서 강제** (청소 없이 입실 가능 불가). 모든 전이를 `turnover_event` 에 기록 | 이벤트 테이블 증가 → 보존 정책 필요 |
| 현장 두 사람이 같은 방을 동시에 누를 수 있다 | 전이에 `expectedVersion` (낙관적 잠금, 충돌 시 409) | 클라이언트가 최신 버전을 들고 있어야 한다 |
| 정시 준비율은 "그때" 기준이어야 한다 | 입실 가능이 된 순간의 마감만 스냅샷 (`deadlineAtReady`) | 저장하지 않는다는 원칙의 유일한 예외. 필드 1개 |
| 같은 하루를 순서만 바꿔 비교해야 검증이 된다 | `Clock` 주입. 데모 모드에서는 시뮬레이터가 서버 시계를 옮긴다 | 데모 API 는 `CLOCK_MODE=demo` 일 때만 생성 |

## 구성

```
 운영 매니저 ─▶ Next.js  /board          ─┐
 하우스키퍼  ─▶ Next.js  /housekeeper    ─┤ /api/* BFF (허용 목록 + 서비스 토큰)
                                          ▼
                   Spring Boot (Kotlin) ──▶ PostgreSQL 16
                          ▲
 PMS 예약 CSV ─▶ Python turnover_ops (적재 · 시뮬레이션) ── REST + 토큰
```

| 레이어 | 기술 | 선택 이유 |
|---|---|---|
| Backend | Kotlin 2, Spring Boot 3.4, JPA, Flyway | 공고 스택. 도메인 규칙을 프레임워크와 분리해 순수 단위 테스트 |
| DB | PostgreSQL 16 | 공고 스택. 낙관적 잠금(`version`) |
| Frontend | Next.js 15 (App Router), React 19, CSS Modules | 공고 스택. 디자인 시스템은 [06](07-design-system.md) |
| 자동화 | Python 3.11+ (표준 라이브러리만) | PMS 데이터 적재·시뮬레이션. 의존성 없이 어디서나 실행 |
| 인프라 | Terraform, ECS Fargate, ALB, RDS, ECR / Vercel | 공고 스택. `terraform validate` 까지 검증, apply 는 하지 않음 |

## 백엔드 패키지

```
com.handys.turnover
├── property/        지점·객실·하우스키퍼 (기준 데이터)
├── reservation/     PMS 예약 적재 (upsert, 멱등, 오버부킹 거절)
├── turnover/
│   ├── domain/      ← 순수 로직. 단위 테스트 대상
│   │   ├── TurnoverStatus   상태 4개 · 전이 3개
│   │   ├── Turnover         상태 머신 (허용되지 않은 전이는 거부)
│   │   ├── RiskCalculator   마감 · 예상 완료 · 여유 · 위험 등급
│   │   └── CapacityPlanner  인원 수를 반영한 작업 순번 (마감 순 + 늦을 긴 작업 뒤로)
│   └── application/ 조립, 하루 계획, 명령(전이), 조회(보드·작업 목록)
├── api/             REST 컨트롤러 (+ 데모 시계: demo 모드에서만)
└── common/          서비스 토큰, 에러 매핑, Clock
```

### 상태 머신

```
 WAITING_CHECKOUT ──퇴실 확인──▶ DIRTY ──청소 시작──▶ CLEANING ──청소 완료──▶ READY
   (퇴실 대기)                  (청소 대기)          (청소 중)              (입실 가능)
```

처음에는 점검·이슈·반려까지 7개 전이였다. 현장이 누를 버튼이 늘수록 입력이 빠지고, 입력이 빠지면 보드가 틀린다. 그래서 문제 정의에 필요한 3개만 남겼다.

### 작업 순번 (`CapacityPlanner`)

1. 청소 중인 방은 그 사람이 끝날 때까지 자리를 차지한다.
2. 남은 방을 **마감이 빠른 순**으로 줄 세우고, 하우스키퍼 N명에게 손이 비는 순서대로 나눈다.
3. 그렇게 해도 늦는 방이 생기면, 그때까지 줄에 있던 방 중 **가장 오래 걸리는 방을 맨 뒤로** 보낸다 (Moore–Hodgson). 늦는 방의 개수를 최소로 만든다.
4. 뒤로 보낸 방은 `deferred` 로 표시해 보드에 "다른 방을 지키려고 뒤로 미뤘다"고 드러낸다. 숨기지 않는다.

3번이 없던 첫 버전(여유가 적은 방부터)은 객실 번호순보다도 나빴다. 펜트하우스 두 개에 인력이 묶였기 때문이다. → [03](03-simulation.md)

## API

| Method | Path | 용도 | 화면 |
|---|---|---|---|
| GET | `/api/properties` | 지점 목록 | ✓ |
| GET | `/api/properties/{id}/board?date=` | 위험 순 턴오버 + 요약 (정시 준비율, 늦을 방) | 보드 |
| GET | `/api/properties/{id}/housekeepers` | 하우스키퍼 목록 | 하우스키퍼 |
| GET | `/api/properties/{id}/housekeepers/{name}/tasks?date=` | 작업 순번대로 내 할 일 | 하우스키퍼 |
| POST | `/api/turnovers/{id}/transitions` | 상태 전이 `{action, expectedVersion}`. 청소 시작은 그 지점 하우스키퍼만 | 하우스키퍼 |
| POST | `/api/turnovers/{id}/status` | 상태 직접 변경 `{status, reason, assigneeCode?, expectedVersion}`. 순서와 상관없이 바꾸고 사유를 이력에 남김 | 매니저, 본사 |
| GET | `/api/properties/{id}/rooms` | 객실 목록 | 스크립트 |
| POST | `/api/reservations/import` | PMS 예약 upsert. 취소도 `status: CANCELLED` 로 같은 길 | 스크립트 |
| POST | `/api/properties/{id}/turnovers/generate?date=` | 당일 턴오버 재생성 | 스크립트 |
| GET/PUT | `/api/demo/clock` · POST `/api/demo/properties/{id}/reset` | (demo 모드 전용) 시뮬레이터 시계·초기화 | 스크립트 |

브라우저는 "화면" 열의 API 만 호출할 수 있다 (BFF 허용 목록, `frontend/lib/proxyPolicy.ts`).
행위자(`X-Actor`)는 인증 대신 헤더로 단순화했다.

## 인프라 (`infra/terraform`)

```
modules/
  network       VPC, 2 AZ, 퍼블릭(ALB)/프라이빗(ECS·RDS) 서브넷, NAT 1개
  ecr           이미지 저장소 (불변 태그, 스캔, 최근 20개 유지)
  database      RDS PostgreSQL. 비밀번호는 RDS 가 Secrets Manager 에 생성·회전 (tfstate 에 안 남음)
  ecs-service   Fargate 서비스 + ALB, 헬스체크 /actuator/health, 배포 실패 시 자동 롤백
envs/prod       위 모듈 조합. 출력값 api_url → Vercel 의 API_BASE_URL
```

| 트레이드오프 | 현재 | 운영 전환 시 |
|---|---|---|
| ECS 태스크 수 | 1개 (변수 검증). 주기 작업을 없애서 이제 여러 개도 안전하다 | 변수 검증을 풀고 오토스케일 |
| NAT | 1개 (비용) | AZ 별 NAT |
| RDS | Single-AZ, `db.t4g.micro` | `db_multi_az = true` |
| 상태 파일 | 로컬 (`backend "s3"` 주석) | S3 + 잠금 |
| HTTPS | `certificate_arn` 필수, 80→443 리다이렉트, WAF 연결 | — |

프런트엔드는 Vercel: `API_BASE_URL` 과 `API_TOKEN` 을 서버 환경변수로 둔다. `/api/*` 는 Next.js Route Handler(BFF)가 받아 **화면이 쓰는 API 만 허용 목록으로 통과**시키고, 서버에서 서비스 토큰을 붙여 ALB 로 넘긴다. 브라우저는 같은 출처로만 호출하므로 CORS 가 필요 없고, 백엔드 주소와 토큰이 번들에 노출되지 않는다. 보안 설계 전체는 [05. 보안 점검](06-security.md).

CI (`.github/workflows/ci.yml`): 백엔드 테스트(PostgreSQL 서비스 컨테이너) · 프런트 타입체크/테스트/빌드/audit · Python ruff/테스트 · `terraform fmt/validate` · gitleaks. 모든 Action 은 커밋 SHA 로 고정하고 워크플로 권한은 읽기 전용.
