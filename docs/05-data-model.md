# 05. 데이터 구조

원칙 하나: **바뀌는 것은 저장하지 않고 계산한다. 나중에 "그때 맞았나"를 따질 값만 그 순간에 찍어 둔다.**

```mermaid
erDiagram
  property ||--o{ room : has
  property ||--o{ housekeeper : has
  room ||--o{ reservation : booked
  reservation ||--o| turnover : "outbound (나가는 예약)"
  turnover ||--o{ turnover_event : history
  reservation ||--o{ early_checkin_inquiry : asks

  reservation {
    string external_id UK "PMS 예약번호 (upsert 기준)"
    timestamptz check_in_at
    timestamptz check_out_at
    string status "CONFIRMED | CANCELLED"
    long version
  }
  turnover {
    date business_date "나가는 날 (지점 로컬)"
    string status "WAITING_CHECKOUT > DIRTY > CLEANING > READY"
    string assignee_code "담당 하우스키퍼 사번"
    timestamptz checked_out_at
    timestamptz cleaning_started_at
    timestamptz ready_at
    timestamptz deadline_at_ready "스냅샷: 정시 판정"
    timestamptz predicted_ready_at_checkout "스냅샷: 예측 오차"
    long version "낙관적 잠금"
  }
  early_checkin_inquiry {
    timestamptz asked_at
    timestamptz requested_at
    string answer "AVAILABLE | LATER | REGULAR | HANDOFF"
    timestamptz offered_at
    timestamptz predicted_ready_at
    string handled_by "BOT | STAFF"
  }
```

## 하우스키퍼 (V9)

| 컬럼 | 규칙 | 이유 |
|---|---|---|
| `phone` | `01`로 시작하는 숫자 10~11자리. 지점 안에서 활성 직원끼리 중복 불가 | 외주·단기 인력은 이름이 겹치고 자주 바뀐다. 연락과 본인 구분은 번호로 |
| `company` | 선택, 40자 | 외주 업체명. 업체 단위 배정·정산의 기준 |

- 전화번호는 매니저·본사 목록(`/housekeepers/contacts`)에서만 내려가고, 하우스키퍼끼리 보는 목록에는 없다.
- 이름은 한글과 영문을 받는다. 외국인 인력이 많기 때문이다.
- 지난 날짜에 입실 가능으로 끝난 방은 바꿀 수 없다(기록으로만 남김). 지난 날짜에 못 끝낸 방은 오늘 계획에 이어서 들어온다.
- `turnover (property_id, room_id, business_date)` 인덱스로 전날 같은 방 담당을 찾는다.

## 저장 vs 계산

| 값 | 저장? | 이유 |
|---|---|---|
| 다음 입실 시각(inbound) | 계산 | 얼리 체크인·당일 예약·취소로 계속 바뀐다. 저장하면 두 곳이 어긋난다 |
| 마감 = 입실 − 15분 | 계산 | 위와 같다 |
| 입실 가능 예상 시각·여유·순번 | 계산 | 지금 시각과 인원에 따라 매번 바뀐다 |
| READY 순간의 마감 | **스냅샷** | 나중에 예약이 바뀌어도 "그때 정시였나"는 바뀌면 안 된다 |
| 퇴실 확인 순간의 예측 | **스냅샷** | 예측이 맞았는지(오차)를 재려면 그때 낸 값이 남아야 한다 |
| 이른 입실 문의와 답 | **기록** | 하루 몇 건인지, 사람 없이 끝난 비율이 몇인지 — 가정을 실측으로 바꾸는 데이터 |

## 인덱스와 양

- `turnover(property_id, business_date)` — 보드는 항상 "지점·하루" 단위로 읽는다.
- `reservation(room_id, check_in_at)` — 방마다 다음 입실 하나를 찾는다.
- `early_checkin_inquiry(property_id, asked_at)` — 하루 문의 집계.
- 하루 턴오버 1,600건 · 이벤트 4,800건 · 문의 약 110건 → 1년 약 250만 행, 1–2GB. 파티셔닝 없이 RDS 하나로 충분 ([04](04-metrics-and-load.md)).
