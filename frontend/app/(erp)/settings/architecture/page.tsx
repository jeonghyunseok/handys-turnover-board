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

  { x: 150, y: 140, w: 250, h: 56, title: "청소 배정", sub: "/housekeeper" },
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
    title: "현장 기록, 상태 변경",
    sub: "POST /doorlock/events, /turnovers/bulk",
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
  visual?: "data" | "system" | "stack";
}

const STEPS: Step[] = [
  {
    no: "01",
    title: "문제",
    decision: "판매된 입실 시각까지 방이 준비될지, 늦기 전에 알 수 없습니다.",
    points: [
      "청소 인력은 업계 전체가 부족합니다. 가장 부족한 직무가 하우스키핑(38%).",
      "숙박 피해의 22%가 약속한 서비스 불이행입니다. 무인 운영이라 게스트가 문 앞에서 먼저 발견합니다.",
      "확인 업무가 객실 수에 비례해 늘면, 객실을 늘릴 때마다 사람도 늘려야 합니다.",
    ],
  },
  {
    no: "02",
    title: "기능",
    decision: "방마다 입실 가능 시각을 예측합니다.",
    points: [
      "객실 준비 현황: 매니저가 늦을 방과 이유를 미리 보고 순서나 담당을 바꿉니다. 도어락 기록이 틀리면 여러 방을 골라 사유와 함께 상태를 바로잡습니다.",
      "청소 배정: 날짜별 하우스키퍼 배정 목록과 치울 순서. 미배정 객실은 바로 배정하거나 전날 담당에게 한 번에 맡깁니다. 하우스키퍼는 사번, 휴대폰 번호, 소속(외주 업체)으로 등록합니다.",
      "현장 기록: 도어락 출입으로 퇴실, 청소 시작, 청소 완료가 남습니다. 빠진 기록은 하우스키퍼가 체크해서 한 번에 남기고, 끝낸 방은 20분 안에 되돌립니다. 하우스키퍼 화면은 한국어, English, Tiếng Việt, 中文.",
      "이른 입실 문의: 메신저 봇이 API 를 부르면 같은 예측으로 답합니다.",
    ],
  },
  {
    no: "03",
    title: "지표",
    decision: "정시 준비율 하나로 판단합니다.",
    points: [
      "정시 준비율 = 준비 마감(다음 입실 − 15분) 전에 입실 가능이 된 방 ÷ 판정이 끝난 방.",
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
    title: "개발",
    decision:
      "검증된 기본 도구로, 한 명이 끝까지 운영할 수 있는 크기로 만들었습니다.",
    visual: "stack",
  },
  {
    no: "07",
    title: "AI 활용과 검토",
    decision: "AI 로 만들고, 규칙과 리뷰와 테스트로 걸렀습니다.",
    points: [
      "규칙: CLAUDE.md 에 범위(기능 하나), 금지 디자인, 마이그레이션 규칙, 모든 API 권한 표시를 적어 매 작업에 적용했습니다.",
      "조사: 웹 검색과 브라우저 MCP 로 업계 통계와 핸디즈 안내 페이지를 확인하고, 어반스테이 화면의 실제 글꼴과 버튼 값을 측정했습니다.",
      "리뷰: 코드 리뷰 스킬(/code-review)로 변경 전체를 점검해 결함 6건을 찾고 고쳤습니다. 예: 다른 직원이 문을 나서도 청소 완료로 처리되던 문제.",
      "확인: 백엔드 통합 테스트, 프런트 테스트, Python 테스트와 GitHub Actions CI. 화면은 390, 1024, 1440 폭에서 직접 열어 봤습니다.",
    ],
  },
  {
    no: "08",
    title: "검증과 개선",
    decision:
      "결과는 서버 기록으로, 사용 방식은 GA로 확인하고 숫자가 나쁜 곳부터 고칩니다.",
    points: [
      "수집: GA는 값이 있을 때만 켜지고 숫자, 참거짓, 영문 코드값만 보냅니다. 이름, 전화번호, 객실 번호는 보내지 않습니다.",
      "현황 카드 클릭(board_focus): 어느 카드를 가장 많이 누르는지 봅니다. 안 눌리는 카드는 빼고 자주 누르는 숫자를 앞에 둡니다.",
      "매니저 일괄 변경(bulk_status_change): 입실 가능으로 고치는 건수가 많으면 도어락 퇴장 기록이 빠진다는 뜻입니다. 해당 객실 장비를 점검합니다.",
      "하우스키퍼 일괄 기록(bulk_cleaning_record): 실패 비율이 높으면 실패 사유 문구와 권한 규칙을 다시 봅니다. 한 방 기록(manual_record)보다 늘어나는지도 봅니다.",
      "언어(language_change, lang 값): 언어별 직접 기록 수가 한국어보다 낮으면 번역과 버튼 위치를 고치고, 많이 쓰는 언어를 추가합니다.",
      "전날 담당 배정(repeat_assignment): 건너뛴 방(skipped)이 많으면 사람이 자주 바뀌는 지점입니다. 외주 업체 단위 배정으로 바꿉니다.",
      "되돌리기(reopen_cleaning): 많으면 완료를 너무 일찍 누르는 것입니다. 완료 전 확인 항목을 현장과 다시 정합니다.",
      "순서: 한 지점 2주. 첫 주는 예측만 기록하고 둘째 주에 배정과 알림을 씁니다. 매주 서버 기록의 예측 오차와 늦게 끝난 방 수, GA 지표를 같이 보고 가장 나쁜 하나만 고칩니다.",
      "하지 않는 것: 개인별 속도 순위나 평가 지표. 외주 인력 개인 평가는 불법파견 소지가 있습니다.",
    ],
  },
];

const STACK: [string, string][] = [
  [
    "백엔드",
    "Kotlin 2.0, Spring Boot 3.4, JPA. 도메인 규칙은 순수 코드와 단위 테스트",
  ],
  ["DB", "PostgreSQL 16, 스키마는 Flyway 마이그레이션(새 파일만 추가)"],
  [
    "프런트",
    "Next.js 15, React 19, TypeScript. 브라우저는 화면 서버(BFF)만 호출",
  ],
  [
    "디자인 시스템",
    "tokens.css 토큰 하나에서 색, 글자, 간격을 가져오는 CSS Modules 컴포넌트. 디자인 시스템 메뉴에서 확인",
  ],
  [
    "권한",
    "BFF 역할별 허용 목록 + 백엔드 @Allow 이중 확인. 토큰과 수정자는 서버가 붙임",
  ],
  [
    "연동",
    "PMS 예약 적재, 도어락 출입 이벤트, 이른 입실 답변 API (Swagger 문서)",
  ],
  [
    "운영 스크립트",
    "Python 표준 라이브러리만. 예약 CSV 적재, 하루 재생 시뮬레이터",
  ],
  [
    "실행과 배포",
    "Docker Compose 한 줄로 전체 실행. 배포된 링크는 목업 데이터로 응답",
  ],
  [
    "테스트",
    "JUnit 통합 테스트(PostgreSQL), node:test, pytest, GitHub Actions",
  ],
  [
    "목업 화면",
    "GitHub Pages 는 서버 없이 정적 파일만 올린다. 실제 서버 응답을 저장한 JSON 을 브라우저에서 재생하고, 배정과 상태 변경은 브라우저 메모리에만 반영한다. 도어락, PMS 연동, 권한 검사, API 문서는 Docker 실행에서만 동작한다",
  ],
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
            객실이 늘어도 일해야 하는 사람을 늘리지 않아도 되게.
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
            {s.visual === "stack" && (
              <dl className={styles.stack}>
                {STACK.map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>
            )}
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
