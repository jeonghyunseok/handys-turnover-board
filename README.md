# 핸디즈 ERP: 객실 입실 가능 시각 예측

**목표: 객실이 늘어도 사람을 늘리지 않는다.**

숙박은 날짜로 팔리지만 게스트에게는 "15:00 입실"이라는 시각으로 약속된다.
퇴실과 입실 사이 방 상태는 시스템 밖에 있어서, 무인 운영에서는 미준비를 게스트가 문을 열 때 처음 알게 된다.

**기능 하나: 방마다 입실 가능 시각을 예측한다.**

| 사용자 | 화면 | 쓰는 방법 |
|---|---|---|
| 지점 매니저 | 객실 준비 현황 | 마감보다 늦을 방과 원인을 미리 보고 담당을 바꾼다 |
| 하우스키퍼 | 청소 작업 | 작업 순번대로 치운다. 상태는 도어락 기록으로 자동 반영된다 |
| 게스트 | 이른 입실 문의 | "1시에 들어가도 되나요?"에 같은 예측으로 바로 답을 받는다 |

## 실행

필요한 것: Docker Desktop

```bash
docker compose up --build
```

첫 빌드는 3~5분 걸린다. 데모 데이터(2026-12-14 12:20 시점)는 `seed` 컨테이너가 자동으로 넣는다.

| 주소 | 내용 |
|---|---|
| http://localhost:3000/board | 객실 준비 현황 |
| http://localhost:3000/settings/architecture | 문제 정의, 근거, 시스템 구조, 데이터 설계 |
| http://localhost:3000/settings/api | API 문서 (Swagger) |
| http://localhost:3000/settings/design | 디자인 시스템 |
| http://localhost:3000/guest | 게스트 이른 입실 문의 |

상단 오른쪽 사용자 선택으로 역할(본사 운영, 지점 매니저, 하우스키퍼, 게스트)을 바꿀 수 있다. 역할마다 메뉴와 API 권한이 다르다.

종료와 초기화:

```bash
docker compose down -v
```

## 구조

```
브라우저 ─ Next.js (BFF: 역할 확인, 서비스 토큰) ─ Spring Boot (@Allow 권한, 예측 계산) ─ PostgreSQL
도어락 이벤트 ─┘                       PMS 예약 ─┘
```

| 폴더 | 내용 |
|---|---|
| `backend/` | Kotlin 2.0, Spring Boot 3.4, JPA, Flyway, PostgreSQL 16, springdoc |
| `frontend/` | Next.js 15, React 19, TypeScript strict, CSS Modules |
| `scripts/` | Python 3.11+ 표준 라이브러리만 사용. PMS CSV 적재, 하루 재생 시뮬레이션 |
| `infra/terraform/` | VPC, ECR, RDS, ECS Fargate, ALB |
| `docs/` | 문제 정의, 아키텍처, 시뮬레이션, 지표와 규모, 데이터 설계, 보안, 디자인 시스템 |

핵심 계산:

```
마감       = 다음 입실 − 15분
예상 완료  = max(지금, 퇴실) + 인력 대기 + 남은 청소 (객실 타입별 표준)
여유       = 마감 − 예상 완료        (음수: 늦음, 60분 이하: 빠듯함)
작업 순번  = 마감 순 배분, 못 맞출 방이 생기면 가장 긴 방을 뒤로 (Moore–Hodgson)
```

마감과 예상 완료는 저장하지 않고 조회할 때 계산한다. 예약 변경이 동기화 코드 없이 바로 반영된다.

현장 실수와 출입 예외(비품 가지러 잠깐 나옴, 완료 후 재입실, 게스트 퇴실 기록 누락, 퇴실 전 직원 입실, 미등록 코드, 배정 외 입실, 중복 신호)는 도어락 처리에서 막거나 기록한다. 목록은 `/settings/architecture` 의 예외 상황 대응 표. 시뮬레이터는 `--mistakes` 로 이런 실수를 섞어 재생한다.

## 검증

같은 하루를 청소 순서만 바꿔 20번 재생했다. 정시 준비율 76.8%(객실 번호순) → 91.8%(작업 순번), 19번 개선, 악화 0번. [시뮬레이션](docs/03-simulation.md)

## 테스트

| 영역 | 명령 |
|---|---|
| 백엔드 (57) | `cd backend && ./gradlew test` (PostgreSQL `turnover_test` 필요) |
| 프런트 (11) | `cd frontend && npm ci && npm run lint && npm test` |
| Python (13) | `cd scripts && python3 -m pytest -q` |

## 문서

1. [서비스 분석](docs/00-service-analysis.md)
2. [문제 정의](docs/01-problem-definition.md)
3. [아키텍처](docs/02-architecture.md)
4. [시뮬레이션](docs/03-simulation.md)
5. [지표와 규모 추정](docs/04-metrics-and-load.md)
6. [데이터 설계](docs/05-data-model.md)
7. [보안](docs/06-security.md)
8. [디자인 시스템](docs/07-design-system.md)

데이터는 모두 가상이다.
