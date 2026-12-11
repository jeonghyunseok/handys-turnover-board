<p>
  <img src="frontend/public/brand/handys-logo-brown.svg" alt="handys" height="28" />
</p>

# 턴오버 보드 — 체크인 시각에 방이 준비돼 있도록

> **가정한 문제**: 무인 운영 숙소에서 가장 치명적인 실패는 *게스트가 도착했는데 방이 준비되지 않은 것*이다.
> 원인은 청소 속도보다 **"어느 방을 언제까지, 어떤 순서로 끝내야 하는지"가 시스템에 없다**는 데 있다.
>
> **만든 것**: 예약 데이터로 객실별 준비 마감과 여유시간을 계산하고, 하우스키퍼 인원을 반영한 작업 순서를 제안하고,
> 얼리 체크인을 **승인하기 전에** 영향을 보여주는 운영 보드.
>
> **결과**: 같은 하루를 운영 방식만 바꿔 20일치 재생 → 정시 준비율 **70.1% → 86.2%**, 20일 모두 개선.

![턴오버 보드](docs/images/board.png)

| 하우스키퍼 (모바일) | 상세 · 판단 근거 · 이력 | SLA 지표 |
|---|---|---|
| <img src="docs/images/housekeeper.png" width="220" /> | <img src="docs/images/drawer.png" width="420" /> | <img src="docs/images/metrics.png" width="420" /> |

---

## 1. 왜 이 문제인가

[핸디즈 서비스 분석](docs/00-service-analysis.md)에서 출발했다.

- **운영 구조**: 150실을 5인이 무인으로 운영한다(보도). 현장에 직원이 없어서 "방 미준비"는 바로 클레임·환불·OTA 평점 하락이 된다.
- **회사가 밝힌 방향**: Plott OS 현장 실행 모듈 — "민원·청소·출입·소모품 전 과정을 **SLA로 관리**".
- **공고 주요 업무**: "반복적인 수기 업무, **확인 업무**, 운영 병목을 줄이기 위한 기능과 자동화", "주요 **지표를 정의**".
- **단순하게 풀린다**: AI·ML 없이 *시각 계산 + 상태 전이 + 정렬*로 풀린다. 효과는 **정시 준비율** 하나로 말할 수 있다.

**Plott 제품과의 연결** (공식 사이트 원문 대조):

| 제품 | 이 과제가 닿는 지점 |
|---|---|
| Plott AX 현장 실행 모듈 | 청소 SLA 관리를 작게 구현 |
| 플라트 스테이 / 라이프 | 체크인·입주 시각에 방이 준비되는가 |
| 오너스 데스크 (월간 보고서·정산 자동화) | 정시 준비율·SLA 위반 = 오너 보고서에 넣을 운영 품질 지표 |
| 스마트 체크인 (도어락) | 퇴실 이벤트 → 자동 `퇴실 확인` (연동 지점만 정의) |

채널 재고 대사, 오너 정산 검증도 후보였지만 뺐다. 외부 연동을 목업으로 채우거나 규칙을 지어내야 하기 때문이다. → [문제 정의](docs/01-problem-definition.md)

## 2. 무엇을 하나

| 현장의 문제 (가정) | 기능 |
|---|---|
| 아무 방부터 치운다 | **작업 순번**: 마감이 빠른 순으로 하되, 하우스키퍼 N명이 동시에 할 수 있는 만큼만 계산한다. 늦을 수밖에 없는 긴 작업은 뒤로 미루고, 그 사실을 표시한다 |
| 늦는 걸 게스트가 와서야 안다 | **위험 등급** (정상 / 주의 / 개입 필요 / SLA 위반)과 **예외 큐**. 30초마다 다시 평가하고 처음 위험해진 시각을 기록한다 (조기 경보 리드타임) |
| 사람이 모자란지 알 수 없다 | **"하우스키퍼 N명 추가하면 해결"** 안내. 인력으로는 못 구하는 방은 따로 "객실 변경·게스트 안내"로 안내한다 |
| 얼리 체크인을 감으로 승인한다 | 승인 **전** 영향 미리보기: 그 방의 위험도 변화, 그리고 인력을 나눠 쓰는 **다른 방이 새로 늦어지는지**. 안 되면 가능한 시각을 역제안한다 |
| 사진 보고 매니저가 상태를 옮긴다 | 하우스키퍼가 모바일에서 직접 상태를 바꾼다 (시작 → 완료 → 점검 → 입실 가능). 허용되지 않은 전이(청소 없이 입실 가능 등)는 도메인에서 거부한다 |
| 얼마나 자주 늦는지 모른다 | **SLA 지표**: 정시 준비율, 위반 수, 리드타임, 퇴실→입실 가능 소요, 객실 타입별 청소 **실측 vs 표준** (표준시간 보정 근거) |
| PMS 데이터를 손으로 옮긴다 | Python: PMS 예약 CSV 검증·적재(멱등, 오버부킹 거절), 일일 SLA 리포트 + 표준시간 보정 제안 |

### 핵심 계산

```
deadline = 다음 게스트 체크인 − 안전 여유 15분
예상 완료 = max(지금, 퇴실) + 인력 대기 + 남은 청소(객실 타입별 표준) + 점검 10분
slack    = deadline − 예상 완료
```

deadline 은 **저장하지 않는다.** 조회할 때마다 현재 예약에서 계산하므로, 얼리 체크인·당일 예약·취소가 동기화 코드 없이 반영된다.

## 3. 검증: 정말 나아지는가

`scripts/turnover_ops compare` 가 실제 API 로 같은 하루(예약·인력·게스트 행동을 seed 로 고정)를 운영 방식만 바꿔 재생한다.

| | naive (객실 번호순 + 무조건 승인) | order (작업 순번 + 무조건 승인) | **board** (작업 순번 + 미리보기 승인) |
|---|---|---|---|
| 정시 준비율 (20일, 341건) | 70.1% | 83.6% | **86.2%** |

**처음 방식은 더 나빴다.** "여유시간 적은 방부터"는 객실 번호순보다 못했다 (75.0% → 68.8%). 인력 경합을 무시했고, 펜트하우스 같은 긴 작업에 인력이 묶였기 때문이다. 인원 수를 반영한 작업 계획으로 바꾸고 나서야 나아졌다.
얼리 체크인 미리보기도 처음에는 효과가 0이었다. '주의' 등급을 승인해 주고 있었기 때문이다. → [시뮬레이션 상세와 한계](docs/03-simulation.md)

## 4. 구현 범위 판단

| 한 것 | 하지 않은 것 (이유) |
|---|---|
| 위험 계산, 상태 머신, 작업 순번, 승인 미리보기, 지표 | **실제 PMS/OTA 연동**: 내부 API 를 모른다. CSV/REST 경계만 두고 어댑터는 교체 가능하게 |
| 하우스키퍼 모바일 뷰 | **개인별 자동 배정·동선 최적화**: 숙련도·동선 데이터 없이 만든 최적화는 검증할 수 없다 |
| 하루 시뮬레이터, 일일 리포트 | **AI 청소시간 예측**: 실측 이력이 쌓인 다음 단계. 지금은 실측을 기록하고 표준과 비교만 한다 |
| 배포 구조 (Docker, Terraform, CI) | **인증/권한**: 행위자 헤더로 단순화. **알림톡·도어락**: 이벤트(`TurnoverBecameCritical`)만 발행 |
| | **실제 AWS apply**: 구조와 `terraform validate` 까지 |

## 5. 아키텍처

```
브라우저 ─▶ Next.js (Vercel) ─BFF: 허용 목록 + 서비스 토큰─▶ WAF · ALB(HTTPS) ─▶ ECS Fargate: Spring Boot (Kotlin) ─▶ RDS PostgreSQL (SSL)
                                               └ RiskMonitor (30초) → TurnoverBecameCritical
Python turnover_ops ──REST + 토큰──▶ (PMS CSV 적재 · 시뮬레이션 · 리포트)
```

| | |
|---|---|
| `backend/` | Kotlin 2.0 · Spring Boot 3.4 · JPA · Flyway · PostgreSQL 16. 도메인(`turnover/domain`)은 순수 로직이라 단위 테스트한다 |
| `frontend/` | Next.js 15 · React 19 · CSS Modules. 디자인 토큰은 핸디즈 공식 사이트 CSS 에서 추출했다 (`styles/tokens.css`) |
| `scripts/` | Python 3.13, 표준 라이브러리만 사용 (`turnover_ops`) |
| `infra/terraform/` | VPC · ECR · RDS · ECS Fargate + ALB 모듈, `envs/prod` |
| `.github/workflows/ci.yml` | 백엔드(PostgreSQL 서비스) · 프런트(audit 포함) · Python(ruff 포함) · Terraform · 비밀값 스캔(gitleaks). Action 은 SHA 고정 |

설계 결정과 트레이드오프, API 목록 → [아키텍처](docs/02-architecture.md)

## 6. 실행

### Docker (가장 간단)

```bash
docker compose up --build
```

브라우저에서 http://localhost:3000 을 연다. 데모 데이터로 하루를 재생하려면 아래 명령을 실행한다.

```bash
cd scripts && TURNOVER_API_TOKEN=local-dev-token python3 -m turnover_ops simulate --property GANGNAM --date 2026-12-14 --until 12:20
```

백엔드 API 는 서비스 토큰이 있어야 열린다. 로컬 기본값은 `local-dev-token` 이고, 바꾸려면 `.env.example` 을 `.env` 로 복사해 수정한다.

`--until 12:20` 은 하루 중간에 멈춰서 보드에 위험한 방이 남아 있는 상태를 보여준다. 끝까지 돌리려면 이 옵션을 빼면 된다.

### 로컬 개발

준비물: JDK 21, Node 22, Python 3.11+, PostgreSQL 16 (DB/계정 `turnover`/`turnover`, 테스트용 DB `turnover_test`)

```bash
cd backend && CLOCK_MODE=demo ./gradlew bootRun
```

```bash
cd frontend && npm ci && npm run dev
```

```bash
cd scripts && python3 -m turnover_ops compare --property GANGNAM --date 2026-12-14 --seeds 1-20
```

`CLOCK_MODE=demo` 이면 시뮬레이터가 서버 시계를 옮길 수 있다. 운영(`system`)에서는 데모 API 자체가 만들어지지 않는다.
로컬 개발에서 `API_TOKEN` 을 비워 두면 토큰 검사를 생략한다. 운영(`SECURITY_REQUIRED=true`)에서는 토큰이 없으면 기동 자체를 거부한다.

### 테스트

| | 명령 | 결과 |
|---|---|---|
| 백엔드 | `cd backend && ./gradlew test` | 64 통과 (위험 계산 · 상태 머신 · 작업 계획 단위 테스트 + 실제 PostgreSQL 통합 테스트 + 보안 테스트) |
| 프런트 | `cd frontend && npm run lint && npm test && npm run build` | 타입체크(strict) · 10 통과 · 빌드 · `npm audit` 0건 |
| Python | `cd scripts && ruff check . && python3 -m pytest -q` | ruff 통과 · 18 통과 |
| Terraform | `cd infra/terraform && terraform fmt -check -recursive && terraform -chdir=envs/prod init -backend=false && terraform -chdir=envs/prod validate` | 통과 |

## 7. 보안

작은 과제라도 "운영에 그대로 올라가도 사고가 나지 않는가"를 기준으로 **다섯 바퀴** 점검했다. 항목마다 막는 코드와 확인하는 테스트를 짝지었다.

| 바퀴 | 놓치기 쉬운 것 → 조치 |
|---|---|
| API 경계 | 인증 없음 → 서비스 토큰 · 운영에 데모 설정 → **기동 거부** · DB 보다 긴 입력 500 → 400 · 오류에 내부 클래스명 → errorId |
| 데이터·출력 | 게스트 이름 `=HYPERLINK(...)` → CSV 수식 주입 차단 · 헤더 줄바꿈으로 이력 위조 차단 · 이름 마스킹 |
| 프런트 | 브라우저가 모든 API 호출 가능 → **BFF 허용 목록**, 토큰은 서버에만 · CSP 등 보안 헤더 |
| 인프라 | HTTPS 강제 · WAF · egress 443/5432 만 · read-only 컨테이너 · RDS SSL 강제 · 비밀값 tfstate 미보관 |
| 공급망·CI | Action SHA 고정 · CI 토큰 읽기 전용 · `--ignore-scripts` · npm audit · gitleaks · Dependabot |

위협별 코드 위치·테스트 이름·직접 확인하는 명령·알고 있는 한계 → [보안 점검](docs/05-security.md)

## 8. AI 활용과 검토

코딩 에이전트와 함께 만들었다. AI 가 낸 결과는 **원문 대조, 테스트, 시뮬레이션, 화면 확인**을 통과한 것만 남겼다.
위의 "처음 방식은 더 나빴다"와 "미리보기 효과 0"이 그 과정에서 걸러진 대표 사례다. → [AI 활용 및 검토 기록](docs/04-ai-collaboration-log.md)

## 9. 인터뷰에서 확인하고 싶은 것

1. 객실 준비 상태는 지금 어디서, 누가 관리하나? (PMS 상태값 / 외주 청소 시스템 / 메신저)
2. 실제 퇴실 시각을 도어락 이벤트로 받을 수 있나? → 퇴실 확인 자동 전이
3. 청소는 직영인가 외주인가? 외주라면 SLA 계약이 이미 있나?
4. 얼리 체크인 승인은 누가, 어떤 기준으로 하나?
5. 하우스키퍼 당일 추가 호출이 가능한가? → "N명 추가" 안내의 실효성

---

<sub>핸디즈 로고와 디자인 토큰은 과제 전형 제출물에 한해 공식 사이트(handys.co.kr)에서 가져와 사용했다. 데이터는 모두 가상이며 게스트 이름은 마스킹된 가상 값이다.</sub>
