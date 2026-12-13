import styles from "./architecture.module.css";

type Col = [name: string, type: string, key?: "PK" | "FK" | "UQ" | "FK·UQ"];
type Table = {
  x: number;
  y: number;
  w: number;
  name: string;
  label: string;
  cols: Col[];
  core?: boolean;
};

const ROW = 22;
const HEAD = 34;

const TABLES: Table[] = [
  {
    x: 10,
    y: 20,
    w: 210,
    name: "property",
    label: "지점",
    cols: [
      ["id", "bigint", "PK"],
      ["code", "varchar", "UQ"],
      ["name", "varchar"],
      ["timezone", "varchar"],
    ],
  },
  {
    x: 10,
    y: 200,
    w: 210,
    name: "housekeeper",
    label: "하우스키퍼",
    cols: [
      ["id", "bigint", "PK"],
      ["property_id", "bigint", "FK"],
      ["code", "varchar", "UQ"],
      ["name", "varchar"],
    ],
  },
  {
    x: 250,
    y: 20,
    w: 230,
    name: "room",
    label: "객실",
    cols: [
      ["id", "bigint", "PK"],
      ["property_id", "bigint", "FK"],
      ["number", "varchar"],
      ["room_type", "varchar"],
      ["floor", "int"],
    ],
  },
  {
    x: 250,
    y: 210,
    w: 230,
    name: "reservation",
    label: "예약",
    cols: [
      ["id", "bigint", "PK"],
      ["external_id", "varchar", "UQ"],
      ["room_id", "bigint", "FK"],
      ["channel", "varchar"],
      ["guest_name", "varchar"],
      ["check_in_at", "timestamptz"],
      ["check_out_at", "timestamptz"],
      ["status", "varchar"],
      ["version", "bigint"],
    ],
  },
  {
    x: 520,
    y: 20,
    w: 290,
    name: "turnover",
    label: "객실 준비",
    core: true,
    cols: [
      ["id", "bigint", "PK"],
      ["room_id", "bigint", "FK"],
      ["outbound_reservation_id", "bigint", "FK·UQ"],
      ["business_date", "date"],
      ["status", "varchar"],
      ["assignee_code", "varchar"],
      ["checked_out_at", "timestamptz"],
      ["cleaning_started_at", "timestamptz"],
      ["ready_at", "timestamptz"],
      ["predicted_ready_at_checkout", ""],
      ["deadline_at_ready", "timestamptz"],
      ["version", "bigint"],
    ],
  },
  {
    x: 840,
    y: 20,
    w: 230,
    name: "turnover_event",
    label: "이력",
    cols: [
      ["id", "bigint", "PK"],
      ["turnover_id", "bigint", "FK"],
      ["action", "varchar"],
      ["from → to_status", "varchar"],
      ["actor", "varchar"],
      ["source", "DOORLOCK|MANUAL"],
      ["note", "varchar"],
      ["occurred_at", "timestamptz"],
    ],
  },
  {
    x: 840,
    y: 270,
    w: 230,
    name: "early_checkin_inquiry",
    label: "문의",
    cols: [
      ["id", "bigint", "PK"],
      ["reservation_id", "bigint", "FK"],
      ["asked_at", "timestamptz"],
      ["requested_at", "timestamptz"],
      ["answer", "varchar"],
      ["offered_at", "timestamptz"],
      ["handled_by", "BOT|STAFF"],
    ],
  },
];

const rowY = (t: Table, i: number) => t.y + HEAD + ROW * i + ROW / 2 + 4;
const T = Object.fromEntries(TABLES.map((t) => [t.name, t]));

const R = (t: Table) => t.x + t.w;
const LINKS: number[][] = [
  [
    T.room!.x,
    rowY(T.room!, 1),
    235,
    rowY(T.room!, 1),
    235,
    rowY(T.property!, 0),
    R(T.property!),
    rowY(T.property!, 0),
  ],
  [115, 200, 115, 20 + HEAD + ROW * 4 + 8],
  [365, 210, 365, 20 + HEAD + ROW * 5 + 8],
  [
    T.turnover!.x,
    rowY(T.turnover!, 1),
    497,
    rowY(T.turnover!, 1),
    497,
    rowY(T.room!, 0),
    R(T.room!),
    rowY(T.room!, 0),
  ],
  [
    T.turnover!.x,
    rowY(T.turnover!, 2),
    505,
    rowY(T.turnover!, 2),
    505,
    rowY(T.reservation!, 0),
    R(T.reservation!),
    rowY(T.reservation!, 0),
  ],
  [
    T.turnover_event!.x,
    rowY(T.turnover_event!, 1),
    825,
    rowY(T.turnover_event!, 1),
    825,
    rowY(T.turnover!, 0),
    R(T.turnover!),
    rowY(T.turnover!, 0),
  ],
  [
    T.early_checkin_inquiry!.x,
    rowY(T.early_checkin_inquiry!, 1),
    490,
    rowY(T.early_checkin_inquiry!, 1),
    490,
    rowY(T.reservation!, 1),
    R(T.reservation!),
    rowY(T.reservation!, 1),
  ],
];

export function DataModel() {
  return (
    <div className={styles.scroll}>
      <svg
        viewBox="0 0 1080 490"
        className={styles.svg}
        role="img"
        aria-label="데이터 설계 ERD"
      >
        <defs>
          <marker
            id="erd-arrow"
            viewBox="0 0 8 8"
            refX="7"
            refY="4"
            markerWidth="7"
            markerHeight="7"
            orient="auto"
          >
            <path d="M0 0 8 4 0 8z" fill="#8c93a0" />
          </marker>
        </defs>
        {LINKS.map((pts, i) => (
          <polyline
            key={i}
            points={pts.join(" ")}
            fill="none"
            stroke="#a7adb8"
            strokeWidth="1.2"
            markerEnd="url(#erd-arrow)"
          />
        ))}
        {TABLES.map((t) => {
          const h = HEAD + ROW * t.cols.length + 8;
          return (
            <g key={t.name}>
              <rect
                x={t.x}
                y={t.y}
                width={t.w}
                height={h}
                rx="10"
                fill="#fff"
                stroke={t.core ? "#111" : "#d9dce1"}
                strokeWidth={t.core ? 1.6 : 1}
              />
              <path
                d={`M${t.x} ${t.y + 10} a10 10 0 0 1 10 -10 h${t.w - 20} a10 10 0 0 1 10 10 v${HEAD - 10} h${-t.w} z`}
                fill={t.core ? "#111" : "#f5f7fb"}
              />
              <text
                x={t.x + 12}
                y={t.y + 22}
                className={styles.erdName}
                fill={t.core ? "#fff" : "#111"}
              >
                {t.name}
              </text>
              <text
                x={t.x + t.w - 12}
                y={t.y + 22}
                textAnchor="end"
                className={styles.erdLabel}
                fill={t.core ? "#c9cdd4" : "#7a808b"}
              >
                {t.label}
              </text>
              {t.cols.map(([name, type, key], i) => (
                <g key={name}>
                  <text
                    x={t.x + 12}
                    y={rowY(t, i) + 4}
                    className={styles.erdKey}
                  >
                    {key ?? ""}
                  </text>
                  <text
                    x={t.x + 50}
                    y={rowY(t, i) + 4}
                    className={styles.erdCol}
                  >
                    {name}
                  </text>
                  <text
                    x={t.x + t.w - 12}
                    y={rowY(t, i) + 4}
                    textAnchor="end"
                    className={styles.erdType}
                  >
                    {type}
                  </text>
                </g>
              ))}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
