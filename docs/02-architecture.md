# 02. 아키텍처

## 구성

```
                 ┌───────────── Vercel ─────────────┐
 운영 매니저 ──▶ │ Next.js  /board  /metrics         │
 하우스키퍼  ──▶ │          /housekeeper (모바일)    │── /api/* BFF ──────┐
                 └───────────────────────────────────┘                    │
                                                                          ▼
                 ┌──────────────── AWS (ap-northeast-2) ───────────────────────┐
                 │  ALB ──▶ ECS Fargate: Spring Boot (Kotlin)  ──▶  RDS PostgreSQL │
                 │                 │  RiskMonitor (@Scheduled, 30초)                │
                 │                 └─▶ TurnoverBecameCritical 이벤트 (알림 연동 지점) │
                 └──────────────────────────────────────────────────────────────┘
                                                                          ▲
 PMS 예약 export(CSV) ──▶ Python turnover_ops (load / simulate / report) ──┘ REST
```

| 레이어 | 기술 | 선택 이유 |
|---|---|---|
| Backend | Kotlin 2.0, Spring Boot 3.4, JPA, Flyway | 공고 스택. 도메인 규칙(상태 머신, 위험도 계산)을 프레임워크와 분리해 순수 단위 테스트 |
| DB | PostgreSQL 16 | 공고 스택. 낙관적 잠금(`version`)으로 현장 동시 변경 충돌 처리 |
| Frontend | Next.js 15 (App Router), React 19, CSS Modules | 공고 스택. 디자인 토큰은 핸디즈 공식 사이트 CSS 에서 추출 (`styles/tokens.css`) |
| 자동화 | Python 3.13 (표준 라이브러리만) | PMS 데이터 적재·시뮬레이션·리포트. 의존성 없이 운영 서버/크론 어디서나 실행 |
| 인프라 | Terraform, ECS Fargate, ALB, RDS, ECR / Vercel | 공고 스택. `terraform validate` 까지 검증, apply 는 하지 않음 |

## 백엔드 패키지

```
com.handys.turnover
├── property/        지점·객실·하우스키퍼 (기준 데이터)
├── reservation/     예약 적재(upsert, 오버부킹 거절), 일정 변경, 영향 미리보기
├── turnover/
│   ├── domain/      ← 프레임워크 의존 최소. 단위 테스트 대상
│   │   ├── Turnover          상태 머신 (허용되지 않은 전이는 도메인에서 거부)
│   │   ├── RiskCalculator    deadline · slack · 위험 등급 (순수 함수)
│   │   └── CapacityPlanner   인원 수 반영 작업 순번 / 예상 지각 / 필요 인원
│   └── application/ 조립(Assembler), 하루 계획, 명령·조회, RiskMonitor, 지표
├── api/             REST 컨트롤러 (+ 데모 시계 컨트롤러: demo 모드에서만 빈 생성)
└── common/          에러 매핑, Clock, CORS
```

### 핵심 설계 결정

| 결정 | 이유 | 대가 |
|---|---|---|
| deadline·inbound 를 **저장하지 않고** 조회 때마다 현재 예약에서 계산 | 얼리 체크인·당일 예약·취소가 동기화 코드 없이 반영. "두 군데 값이 달라지는" 버그가 원천적으로 없음 | 조회마다 계산. 지점 단위(수십 실)라 비용 무시 가능. 수천 실 단위면 캐시 필요 |
| 지표용으로 READY 시점의 deadline 만 스냅샷 (`deadlineAtReady`) | 나중에 예약이 바뀌어도 "그때 정시였나"는 바뀌면 안 됨 | 스냅샷 필드 1개 |
| `Clock` 주입 + 데모용 `MutableClock` | 시간 의존 로직을 테스트·시뮬레이션에서 결정적으로 재현 | 운영에서는 `systemUTC` |
| 상태 전이에 `expectedVersion` | 하우스키퍼 둘이 같은 방을 동시에 시작하는 경우 409 로 거부 | 클라이언트가 최신 버전을 들고 있어야 함 |
| 모든 전이·경보를 `turnover_event` 에 기록 | 지표(청소 실측, 리드타임)와 감사 이력의 원천. 메신저 기록을 대체 | 이벤트 테이블 증가 → 보존 정책 필요 |
| 매니저 보드는 위험 순, 하우스키퍼는 작업 순번 | 매니저는 "어디가 위험한가", 현장은 "다음에 뭘 하나"가 질문이 다름 | 두 정렬을 설명해야 함 (화면에 순번 표시) |

## API

| Method | Path | 용도 |
|---|---|---|
| GET | `/api/properties` | 지점 목록 |
| GET | `/api/properties/{id}/board?date=` | 보드: 위험 순 턴오버 + 요약(예상 지각, 필요 인원) |
| GET | `/api/properties/{id}/housekeepers/{name}/tasks?date=` | 하우스키퍼 작업 목록 (작업 순번) |
| GET | `/api/properties/{id}/metrics?from=&to=` | 정시 준비율, 리드타임, 청소 실측 vs 표준 |
| POST | `/api/properties/{id}/turnovers/generate?date=` | 당일 턴오버 생성 (예약 적재 시 자동, 수동 재생성용) |
| GET | `/api/turnovers/{id}` · `/events` | 상세, 이력 |
| POST | `/api/turnovers/{id}/transitions` | 상태 전이 `{action, expectedVersion, note}` |
| PUT | `/api/turnovers/{id}/assignee` | 담당자 지정 |
| POST | `/api/reservations/import` | PMS 예약 upsert (멱등, 오버부킹 행은 거절 목록으로 반환) |
| GET | `/api/reservations/{id}/schedule-impact?checkInAt=&checkOutAt=` | **승인 전** 영향 미리보기 (저장 안 함) |
| PATCH | `/api/reservations/{id}/schedule` | 얼리 체크인 / 레이트 체크아웃 반영 |
| POST | `/api/reservations/{id}/cancel` | 취소 |
| GET/PUT | `/api/demo/clock` | (demo 모드 전용) 시뮬레이터 시계 |

행위자(`X-Actor`)는 인증 대신 헤더로 단순화했다 (범위 판단: [01](01-problem-definition.md) §6).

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
| ECS 태스크 수 | **1개 고정** (변수 검증으로 강제) — RiskMonitor 가 태스크마다 돌면 경보가 중복 기록됨 | ShedLock(DB 락) 도입 후 2개 이상 + 오토스케일 |
| NAT | 1개 (비용) | AZ 별 NAT |
| RDS | Single-AZ, `db.t4g.micro` | `db_multi_az = true` |
| 상태 파일 | 로컬 (`backend "s3"` 주석) | S3 + 잠금 |
| HTTPS | `certificate_arn` 필수, 80→443 리다이렉트, WAF 연결 | — |

프런트엔드는 Vercel: `API_BASE_URL` 과 `API_TOKEN` 을 서버 환경변수로 둔다. `/api/*` 는 Next.js Route Handler(BFF)가 받아 **화면이 쓰는 API 만 허용 목록으로 통과**시키고, 서버에서 서비스 토큰을 붙여 ALB 로 넘긴다. 브라우저는 같은 출처로만 호출하므로 CORS 가 필요 없고, 백엔드 주소와 토큰이 번들에 노출되지 않는다. 보안 설계 전체는 [05. 보안 점검](05-security.md).

CI (`.github/workflows/ci.yml`): 백엔드 테스트(PostgreSQL 서비스 컨테이너) · 프런트 타입체크/테스트/빌드/audit · Python ruff/테스트 · `terraform fmt/validate` · gitleaks. 모든 Action 은 커밋 SHA 로 고정하고 워크플로 권한은 읽기 전용.
