import styles from "./architecture.module.css";

type Col = [name: string, type: string, key?: "PK" | "FK" | "UQ" | "FK·UQ"];
type Table = { x: number; y: number; w: number; name: string; label: string; cols: Col[]; core?: boolean };

const ROW = 22;
const HEAD = 34;

const TABLES: Table[] = [
  {
    x: 10, y: 20, w: 210, name: "property", label: "지점",
    cols: [["id", "bigint", "PK"], ["code", "varchar", "UQ"], ["name", "varchar"], ["timezone", "varchar"]],
  },
  {
    x: 10, y: 200, w: 210, name: "housekeeper", label: "하우스키퍼",
    cols: [["id", "bigint", "PK"], ["property_id", "bigint", "FK"], ["name", "varchar"]],
  },
  {
    x: 250, y: 20, w: 230, name: "room", label: "객실",
    cols: [["id", "bigint", "PK"], ["property_id", "bigint", "FK"], ["number", "varchar"], ["room_type", "varchar"], ["floor", "int"]],
  },
  {
    x: 250, y: 210, w: 230, name: "reservation", label: "예약",
    cols: [
      ["id", "bigint", "PK"], ["external_id", "varchar", "UQ"], ["room_id", "bigint", "FK"], ["channel", "varchar"],
      ["guest_name", "varchar"], ["check_in_at", "timestamptz"], ["check_out_at", "timestamptz"], ["status", "varchar"], ["version", "bigint"],
    ],
  },
  {
    x: 520, y: 20, w: 290, name: "turnover", label: "객실 준비", core: true,
    cols: [
      ["id", "bigint", "PK"], ["room_id", "bigint", "FK"], ["outbound_reservation_id", "bigint", "FK·UQ"], ["business_date", "date"],
      ["status", "varchar"], ["assignee", "varchar"], ["checked_out_at", "timestamptz"], ["cleaning_started_at", "timestamptz"],
      ["ready_at", "timestamptz"], ["predicted_ready_at_checkout", ""], ["deadline_at_ready", "timestamptz"], ["version", "bigint"],
    ],
  },
  {
    x: 840, y: 20, w: 230, name: "turnover_event", label: "이력",
    cols: [
      ["id", "bigint", "PK"], ["turnover_id", "bigint", "FK"], ["action", "varchar"], ["from → to_status", "varchar"],
      ["actor", "varchar"], ["source", "DOORLOCK|MANUAL"], ["note", "varchar"], ["occurred_at", "timestamptz"],
    ],
  },
  {
    x: 840, y: 270, w: 230, name: "early_checkin_inquiry", label: "문의",
    cols: [
      ["id", "bigint", "PK"], ["reservation_id", "bigint", "FK"], ["asked_at", "timestamptz"], ["requested_at", "timestamptz"],
      ["answer", "varchar"], ["offered_at", "timestamptz"], ["handled_by", "BOT|STAFF"],
    ],
  },
];

const rowY = (t: Table, i: number) => t.y + HEAD + ROW * i + ROW / 2 + 4;
const T = Object.fromEntries(TABLES.map((t) => [t.name, t]));

const R = (t: Table) => t.x + t.w;
const LINKS: number[][] = [
  [T.room!.x, rowY(T.room!, 1), 235, rowY(T.room!, 1), 235, rowY(T.property!, 0), R(T.property!), rowY(T.property!, 0)],
  [115, 200, 115, 20 + HEAD + ROW * 4 + 8],
  [365, 210, 365, 20 + HEAD + ROW * 5 + 8],
  [T.turnover!.x, rowY(T.turnover!, 1), 497, rowY(T.turnover!, 1), 497, rowY(T.room!, 0), R(T.room!), rowY(T.room!, 0)],
  [T.turnover!.x, rowY(T.turnover!, 2), 505, rowY(T.turnover!, 2), 505, rowY(T.reservation!, 0), R(T.reservation!), rowY(T.reservation!, 0)],
  [T.turnover_event!.x, rowY(T.turnover_event!, 1), 825, rowY(T.turnover_event!, 1), 825, rowY(T.turnover!, 0), R(T.turnover!), rowY(T.turnover!, 0)],
  [T.early_checkin_inquiry!.x, rowY(T.early_checkin_inquiry!, 1), 490, rowY(T.early_checkin_inquiry!, 1), 490, rowY(T.reservation!, 1), R(T.reservation!), rowY(T.reservation!, 1)],
];

const STORED: [string, string][] = [
  ["상태, 담당", "현장에서 일어난 사실. 도어락이나 사람이 바꿉니다"],
  ["퇴실, 청소 시작, 준비 완료 시각", "실제로 걸린 시간을 재는 근거"],
  ["퇴실 때 낸 예측 (predicted_ready_at_checkout)", "나중에 실제와 비교해 예측 오차를 잽니다"],
  ["준비 완료 순간의 마감 (deadline_at_ready)", "정시였는지 판정. 그 뒤 예약이 바뀌어도 결과가 흔들리지 않게"],
  ["version", "두 사람이 같은 방을 동시에 바꾸면 나중 요청을 409 로 막습니다"],
];
const COMPUTED: [string, string][] = [
  ["마감", "같은 방의 다음 예약 입실 − 15분. 예약이 바뀌면 바로 따라갑니다"],
  ["예상 완료, 여유, 위험 등급", "지금 시각, 인원, 객실 유형별 청소 시간으로 매번 계산"],
  ["작업 순번", "그날 남은 방 전체를 마감 순으로 다시 배정 (지점 하루 수십 실이라 수 ms)"],
  ["이른 입실 가능 시각", "요청 시각을 마감으로 바꿔 하루 계획을 다시 돌려 판단"],
];

export function DataModel() {
  return (
    <section className={styles.card}>
      <h2>데이터 설계</h2>
      <p className={styles.note}>
        표 7개, PostgreSQL. 마이그레이션은 Flyway (V1~V5). 가운데 <b>객실 준비(turnover)</b>가 핵심이고, 나머지는 그것을 만들거나(예약) 설명한다(이력).
      </p>
      <div className={styles.scroll}>
        <svg viewBox="0 0 1080 490" className={styles.svg} role="img" aria-label="데이터 설계 ERD">
          <defs>
            <marker id="erd-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto">
              <path d="M0 0 8 4 0 8z" fill="#8c93a0" />
            </marker>
          </defs>
          {LINKS.map((pts, i) => (
            <polyline key={i} points={pts.join(" ")} fill="none" stroke="#a7adb8" strokeWidth="1.2" markerEnd="url(#erd-arrow)" />
          ))}
          {TABLES.map((t) => {
            const h = HEAD + ROW * t.cols.length + 8;
            return (
              <g key={t.name}>
                <rect x={t.x} y={t.y} width={t.w} height={h} rx="10" fill="#fff" stroke={t.core ? "#111" : "#d9dce1"} strokeWidth={t.core ? 1.6 : 1} />
                <path d={`M${t.x} ${t.y + 10} a10 10 0 0 1 10 -10 h${t.w - 20} a10 10 0 0 1 10 10 v${HEAD - 10} h${-t.w} z`} fill={t.core ? "#111" : "#f5f7fb"} />
                <text x={t.x + 12} y={t.y + 22} className={styles.erdName} fill={t.core ? "#fff" : "#111"}>
                  {t.name}
                </text>
                <text x={t.x + t.w - 12} y={t.y + 22} textAnchor="end" className={styles.erdLabel} fill={t.core ? "#c9cdd4" : "#7a808b"}>
                  {t.label}
                </text>
                {t.cols.map(([name, type, key], i) => (
                  <g key={name}>
                    <text x={t.x + 12} y={rowY(t, i) + 4} className={styles.erdKey}>
                      {key ?? ""}
                    </text>
                    <text x={t.x + 50} y={rowY(t, i) + 4} className={styles.erdCol}>
                      {name}
                    </text>
                    <text x={t.x + t.w - 12} y={rowY(t, i) + 4} textAnchor="end" className={styles.erdType}>
                      {type}
                    </text>
                  </g>
                ))}
              </g>
            );
          })}
        </svg>
      </div>

      <div className={styles.dataGrid}>
        <div>
          <h3 className={styles.groupTitle}>저장 항목</h3>
          <dl className={styles.facts}>
            {STORED.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div>
          <h3 className={styles.groupTitle}>계산 항목</h3>
          <dl className={styles.facts}>
            {COMPUTED.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>

      <h3 className={styles.groupTitle}>설계 원칙</h3>
      <ul className={styles.rules}>
        <li>
          <b>예약은 PMS 원본을 그대로.</b> external_id 가 같으면 덮어씁니다(upsert). 같은 예약이 여러 번 들어와도 한 행이고, 취소는 status 로 남깁니다.
        </li>
        <li>
          <b>객실 준비 1행 = 나가는 예약 1건.</b> outbound_reservation_id 에 UQ. 들어올 예약은 저장하지 않고 같은 방의 다음 예약을 조회 때 찾습니다. 그래서 입실 시각 변경, 연장, 객실 변경이 바로 반영됩니다.
        </li>
        <li>
          <b>이력은 지우거나 고치지 않고 쌓기만.</b> 무엇이(action, from → to), 누가(actor), 어떻게(source: 도어락 / 수동), 왜(note: 담당 변경 사유 등). &ldquo;801 은 왜 늦었나&rdquo;를 나중에 따질 수 있습니다.
        </li>
        <li>
          <b>시각은 모두 timestamptz.</b> UTC 로 저장하고 지점 timezone 으로 보여 줍니다. 업무일(business_date)은 지점 기준 날짜.
        </li>
        <li>
          <b>인덱스는 실제 조회 모양대로.</b> 보드 (property_id, business_date), 다음 예약 찾기 (room_id, check_in_at, check_out_at) 확정 예약만, 이력 (turnover_id, occurred_at), 문의 (property_id, asked_at).
        </li>
        <li>
          <b>규모.</b> 하루 객실 준비 약 1,600건, 이력 약 4,800건 → 1년 약 250만 행, 1–2GB. 파티셔닝 없이 단일 RDS 로 충분하고, 1년 지난 이력은 보관 표로 옮기는 정도를 고려합니다.
        </li>
      </ul>
    </section>
  );
}
