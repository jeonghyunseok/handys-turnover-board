"use client";

import { useState, type ReactNode } from "react";
import { useShell } from "@/components/shell/AppShell";
import { DataModel } from "./DataModel";
import styles from "./architecture.module.css";

type Box = {
  x: number;
  y: number;
  w: number;
  h: number;
  title: string;
  sub?: string;
  kind?: "core" | "ext" | "user";
};

const W = 1080;
const BOXES: Box[] = [
  {
    x: 150,
    y: 30,
    w: 250,
    h: 52,
    title: "하우스키퍼",
    sub: "휴대폰",
    kind: "user",
  },
  { x: 420, y: 30, w: 270, h: 52, title: "지점 매니저", kind: "user" },
  { x: 710, y: 30, w: 260, h: 52, title: "본사 운영", kind: "user" },

  { x: 150, y: 140, w: 250, h: 56, title: "청소 작업", sub: "/housekeeper" },
  {
    x: 420,
    y: 140,
    w: 550,
    h: 56,
    title: "객실 준비 현황, 변경 기록",
    sub: "/board, /history",
  },
  {
    x: 150,
    y: 216,
    w: 820,
    h: 40,
    title: "화면 서버(BFF): 역할 확인, 서비스 토큰과 수정자를 서버가 붙임",
  },

  {
    x: 150,
    y: 320,
    w: 250,
    h: 56,
    title: "현장 기록",
    sub: "POST /doorlock/events",
  },
  {
    x: 420,
    y: 320,
    w: 270,
    h: 56,
    title: "현황, 작업 순번",
    sub: "GET /board, /tasks",
  },
  {
    x: 710,
    y: 320,
    w: 260,
    h: 56,
    title: "이른 입실 답변",
    sub: "POST /guest/early-checkin/quote",
  },
  {
    x: 150,
    y: 400,
    w: 820,
    h: 64,
    title: "입실 가능 시각 예측",
    sub: "마감 = 다음 입실 − 15분, 인원으로 작업 순번, 예상 완료, 여유. 이른 입실은 하루를 다시 계획해 판단",
    kind: "core",
  },
  {
    x: 150,
    y: 482,
    w: 820,
    h: 36,
    title: "@Allow 역할 확인, 낙관적 잠금, 입력 검증",
  },

  { x: 150, y: 570, w: 190, h: 52, title: "예약", sub: "PMS 원본" },
  { x: 360, y: 570, w: 190, h: 52, title: "객실 준비", sub: "상태, 예측 기록" },
  { x: 570, y: 570, w: 190, h: 52, title: "변경 기록", sub: "수정자, 출처" },
  {
    x: 780,
    y: 570,
    w: 190,
    h: 52,
    title: "이른 입실 문의",
    sub: "요청, 안내 시각",
  },

  { x: 1000, y: 320, w: 70, h: 56, title: "도어락", kind: "ext" },
  { x: 1000, y: 570, w: 70, h: 52, title: "PMS", kind: "ext" },
  { x: 1000, y: 216, w: 70, h: 40, title: "메신저", kind: "ext" },
];

const BANDS = [
  { y: 2, h: 92, label: "사용자" },
  { y: 112, h: 156, label: "화면, Next.js" },
  { y: 292, h: 238, label: "API, Spring Boot (Kotlin)" },
  { y: 544, h: 92, label: "데이터, PostgreSQL" },
];

const ARROWS: [number, number, number, number, boolean?][] = [
  [275, 82, 275, 140],
  [555, 82, 555, 140],
  [840, 82, 840, 140],
  [560, 256, 560, 320],
  [275, 376, 275, 400],
  [555, 376, 555, 400],
  [840, 376, 840, 400],
  [560, 518, 560, 570],
  [1035, 376, 1035, 430, true],
  [1035, 430, 970, 430, true],
  [1035, 570, 1035, 518, true],
  [1035, 518, 970, 500, true],
  [1035, 256, 1035, 300, true],
  [1035, 300, 900, 320, true],
];

interface Step {
  no: string;
  title: string;
  decision: string;
  points?: string[];
  visual?: "data" | "system";
}

const STEPS: Step[] = [
  {
    no: "01",
    title: "문제",
    decision: "판매된 입실 시각까지 방이 준비될지, 늦기 전에 알 수 없습니다.",
    points: [
      "청소 인력은 업계 전체가 부족합니다. 가장 부족한 직무가 하우스키핑(38%).",
      "숙박 피해의 22%가 약속한 서비스 불이행. 무인 운영이라 게스트가 문 앞에서 먼저 발견합니다.",
      "핸디즈는 기존 호텔의 10분의 1 인력으로 운영합니다. 확인 업무가 객실 수에 비례하면 성장이 막힙니다.",
    ],
  },
  {
    no: "02",
    title: "기능 하나",
    decision: "방마다 입실 가능 시각을 예측합니다.",
    points: [
      "매니저: 늦을 방을 미리 보고 순서나 객실을 바꿉니다.",
      "현장: 도어락이 상태를 기록합니다. 사람이 입력할 것이 없습니다.",
      "이른 입실 문의: 같은 예측으로 답합니다. 메신저 봇이 API 를 부릅니다.",
      "뺀 것: 게스트 챗봇, 오너 정산, 오버부킹 감지, 지표 대시보드.",
    ],
  },
  {
    no: "03",
    title: "지표",
    decision: "정시 준비율 하나로 판단합니다.",
    points: [
      "보조: 완료 시각 예측 오차, 이른 입실 자동 답변율.",
      "규모: 하루 객실 준비 약 1,600건, 조회 최대 초당 50건. 서버 1~2대로 충분합니다.",
    ],
  },
  {
    no: "04",
    title: "데이터",
    decision: "일어난 사실은 저장하고, 판단은 매번 계산합니다.",
    visual: "data",
  },
  {
    no: "05",
    title: "구조",
    decision: "현장 입력은 도어락, 판단은 서버 한 곳에서 합니다.",
    visual: "system",
  },
  {
    no: "06",
    title: "검증",
    decision: "같은 하루를 청소 순서만 바꿔 20번 돌렸습니다.",
    points: [
      "정시 준비율: 객실 번호순 76.8% → 작업 순번 91.8%. 악화는 없었습니다.",
      "현장 실수를 섞은 재생, 자동 테스트, 코드 리뷰에서 나온 결함 6건을 고쳤습니다.",
    ],
  },
];

export default function ArchitecturePage() {
  const { startTour } = useShell();
  const [open, setOpen] = useState<string | null>("01");
  return (
    <div className={styles.page}>
      <section className={`${styles.card} ${styles.hero}`} data-tour="problem">
        <div>
          <span className={styles.eyebrow}>목표</span>
          <p className={styles.statement}>
            객실이 늘어도 사람을 늘리지 않습니다.
          </p>
        </div>
        <button className={styles.tourButton} onClick={startTour}>
          둘러보기
          <svg width="8" height="12" viewBox="0 0 8 12" aria-hidden>
            <path
              d="M2 1l4.5 5L2 11"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      </section>

      <div className={styles.flow} data-tour="flow">
        {STEPS.map((s) => (
          <StepRow
            key={s.no}
            step={s}
            open={open === s.no}
            onToggle={() => setOpen((o) => (o === s.no ? null : s.no))}
          >
            {s.points && (
              <ul className={styles.plain}>
                {s.points.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            )}
            {s.visual === "data" && <DataModel />}
            {s.visual === "system" && <SystemDiagram />}
          </StepRow>
        ))}
      </div>
    </div>
  );
}

function StepRow({
  step,
  open,
  onToggle,
  children,
}: {
  step: Step;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <div className={`${styles.step} ${open ? styles.toggleOpen : ""}`}>
      <button
        className={styles.stepHead}
        aria-expanded={open}
        onClick={onToggle}
      >
        <span className={styles.stepNo}>{step.no}</span>
        <span className={styles.stepText}>
          <small>{step.title}</small>
          <strong>{step.decision}</strong>
        </span>
        <svg width="12" height="8" viewBox="0 0 12 8" aria-hidden>
          <path
            d="M1 1.5l5 5 5-5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      <div className={styles.toggleBody}>
        <div className={styles.stepBody}>{children}</div>
      </div>
    </div>
  );
}

function SystemDiagram() {
  return (
    <div className={styles.scroll}>
      <svg
        viewBox={`0 0 ${W} 650`}
        className={styles.svg}
        role="img"
        aria-label="서비스 아키텍처"
      >
        <defs>
          <marker
            id="arrow"
            viewBox="0 0 8 8"
            refX="7"
            refY="4"
            markerWidth="7"
            markerHeight="7"
            orient="auto"
          >
            <path d="M0 0 8 4 0 8z" fill="#9CA3AF" />
          </marker>
        </defs>
        {BANDS.map((b) => (
          <g key={b.label}>
            <rect
              x={140}
              y={b.y}
              width={840}
              height={b.h}
              rx={12}
              className={styles.band}
            />
            <text x={152} y={b.y + 18} className={styles.bandLabel}>
              {b.label}
            </text>
          </g>
        ))}
        {ARROWS.map(([x1, y1, x2, y2, dashed], i) => (
          <line
            key={i}
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            className={dashed ? styles.dash : styles.line}
            markerEnd="url(#arrow)"
          />
        ))}
        {BOXES.map((b) => (
          <g key={b.title} className={styles[b.kind ?? "box"]}>
            <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={8} />
            <text
              x={b.x + b.w / 2}
              y={b.y + (b.sub ? b.h / 2 - 4 : b.h / 2 + 5)}
              textAnchor="middle"
              className={styles.t}
            >
              {b.title}
            </text>
            {b.sub && (
              <text
                x={b.x + b.w / 2}
                y={b.y + b.h / 2 + 14}
                textAnchor="middle"
                className={styles.s}
              >
                {b.sub}
              </text>
            )}
          </g>
        ))}
      </svg>
    </div>
  );
}
