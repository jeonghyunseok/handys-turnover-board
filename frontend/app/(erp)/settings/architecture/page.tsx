"use client";

import { useState } from "react";
import { ROLES } from "@/lib/roles";
import { DataModel } from "./DataModel";
import styles from "./architecture.module.css";

type Box = { x: number; y: number; w: number; h: number; title: string; sub?: string; kind?: "core" | "ext" | "user" };

const W = 1080;
const BOXES: Box[] = [
  { x: 150, y: 30, w: 190, h: 52, title: "게스트", sub: "휴대폰", kind: "user" },
  { x: 360, y: 30, w: 190, h: 52, title: "하우스키퍼", sub: "휴대폰", kind: "user" },
  { x: 570, y: 30, w: 190, h: 52, title: "지점 매니저", kind: "user" },
  { x: 780, y: 30, w: 190, h: 52, title: "본사 운영", kind: "user" },

  { x: 150, y: 140, w: 190, h: 56, title: "이른 입실 문의", sub: "/guest" },
  { x: 360, y: 140, w: 190, h: 56, title: "청소 작업", sub: "/housekeeper" },
  { x: 570, y: 140, w: 400, h: 56, title: "객실 준비 현황, 알림, 설정", sub: "/board" },
  { x: 150, y: 216, w: 820, h: 40, title: "BFF 프록시 — 역할 확인(허용 목록), 서비스 토큰 부착, 역할을 X-Actor-Role 로 전달" },

  { x: 150, y: 320, w: 190, h: 56, title: "게스트 도우미", sub: "POST /guest/assistant" },
  { x: 360, y: 320, w: 190, h: 56, title: "현장 기록", sub: "POST /doorlock/events" },
  { x: 570, y: 320, w: 400, h: 56, title: "객실 준비 현황, 작업 순서", sub: "GET /board, /tasks" },
  { x: 150, y: 400, w: 820, h: 64, title: "입실 가능 시각 예측", sub: "마감 = 다음 입실 − 15분, 인원으로 작업 순번(EDF), 예상 완료, 여유, 이른 입실은 하루를 다시 계획해 판단", kind: "core" },
  { x: 150, y: 482, w: 820, h: 36, title: "역할 확인 @Allow, 낙관적 잠금, 입력 검증, Swagger" },

  { x: 150, y: 570, w: 190, h: 52, title: "예약", sub: "PMS 원본 (upsert)" },
  { x: 360, y: 570, w: 190, h: 52, title: "객실 준비", sub: "상태, 예측 스냅샷 2" },
  { x: 570, y: 570, w: 190, h: 52, title: "상태 이력", sub: "수정자, 시각, 출처" },
  { x: 780, y: 570, w: 190, h: 52, title: "이른 입실 문의", sub: "자동 응답 비율" },

  { x: 1000, y: 320, w: 70, h: 56, title: "도어락", kind: "ext" },
  { x: 1000, y: 570, w: 70, h: 52, title: "PMS", kind: "ext" },
  { x: 10, y: 320, w: 110, h: 56, title: "AI (선택)", sub: "문장에서 시각만", kind: "ext" },
];

const BANDS = [
  { y: 2, h: 92, label: "사용자" },
  { y: 112, h: 156, label: "화면, Next.js" },
  { y: 292, h: 238, label: "API, Spring Boot (Kotlin)" },
  { y: 544, h: 92, label: "데이터, PostgreSQL" },
];

const ARROWS: [number, number, number, number, boolean?][] = [
  [245, 82, 245, 140],
  [455, 82, 455, 140],
  [665, 82, 665, 140],
  [875, 82, 875, 140],
  [560, 256, 560, 320],
  [245, 376, 245, 400],
  [455, 376, 455, 400],
  [770, 376, 770, 400],
  [560, 518, 560, 570],
  [1035, 376, 1035, 430, true],
  [1035, 430, 970, 430, true],
  [1035, 570, 1035, 518, true],
  [1035, 518, 970, 500, true],
  [150, 348, 120, 348, true],
];

export default function ArchitecturePage() {
  return (
    <div className={styles.page}>
      <section className={`${styles.card} ${styles.problem}`}>
        <p className={styles.goal}>
          <span>목표</span>
          <b>객실이 늘어도 사람을 늘리지 않는다</b>
        </p>
        <span className={styles.eyebrow}>문제 정의</span>
        <p className={styles.statement}>
          판매된 입실 시각까지 방을 되돌려 놓을 수 있는지,
          <br />
          늦기 전에 판단할 정보가 시스템에 없습니다.
        </p>
        <p className={styles.sub}>
          숙박은 날짜로 팔리지만 &lsquo;15:00에 문을 열면 깨끗한 방&rsquo;이라는 시각으로 약속됩니다. 11:00 퇴실부터 15:00 입실까지 방의 상태는 예약 시스템 밖에 있고,
          무인 운영이라 늦은 방은 게스트가 문 앞에서 먼저 발견합니다.
        </p>
        <dl className={styles.loss}>
          {LOSSES.map(([who, what]) => (
            <div key={who}>
              <dt>{who}</dt>
              <dd>{what}</dd>
            </div>
          ))}
        </dl>
        <p className={styles.answer}>
          <b>해결 방안</b> 방마다 &lsquo;입실 가능 시각&rsquo;을 예측합니다. 매니저는 늦을 방을 미리 보고, 게스트는 이른 입실을 바로 답을 받습니다.
          현장 입력은 도어락이, 확인 전화와 문의 응대는 예측이 대신해서 객실 수가 늘어도 사람이 하는 일은 늘지 않습니다.
        </p>
      </section>

      <section className={styles.card}>
        <h2>근거</h2>

        <h3 className={styles.groupTitle}>문제점</h3>
        {EVIDENCE.map((e) => (
          <Toggle key={e.title} {...e} />
        ))}
        <h3 className={styles.groupTitle}>설계 근거</h3>
        {DECISIONS.map((e) => (
          <Toggle key={e.title} {...e} />
        ))}
      </section>

      <section className={styles.card}>
        <h2>시스템 구조</h2>
        <p className={styles.note}>
          모든 화면이 <b>같은 계산 하나</b>(입실 가능 시각 예측)를 쓴다. 현장 상태는 사람이 누르지 않고 도어락이 기록하고, AI 는 게스트 문장에서 시각만 읽는다.
        </p>
        <div className={styles.scroll}>
          <svg viewBox={`0 0 ${W} 650`} className={styles.svg} role="img" aria-label="서비스 아키텍처">
            <defs>
              <marker id="arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto">
                <path d="M0 0 8 4 0 8z" fill="#9CA3AF" />
              </marker>
            </defs>
            {BANDS.map((b) => (
              <g key={b.label}>
                <rect x={140} y={b.y} width={840} height={b.h} rx={12} className={styles.band} />
                <text x={152} y={b.y + 18} className={styles.bandLabel}>
                  {b.label}
                </text>
              </g>
            ))}
            {ARROWS.map(([x1, y1, x2, y2, dashed], i) => (
              <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} className={dashed ? styles.dash : styles.line} markerEnd="url(#arrow)" />
            ))}
            {BOXES.map((b) => (
              <g key={b.title} className={styles[b.kind ?? "box"]}>
                <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={8} />
                <text x={b.x + b.w / 2} y={b.y + (b.sub ? b.h / 2 - 4 : b.h / 2 + 5)} textAnchor="middle" className={styles.t}>
                  {b.title}
                </text>
                {b.sub && (
                  <text x={b.x + b.w / 2} y={b.y + b.h / 2 + 14} textAnchor="middle" className={styles.s}>
                    {b.sub}
                  </text>
                )}
              </g>
            ))}
          </svg>
        </div>
      </section>

      <div className={styles.grid}>
        <section className={styles.card}>
          <h2>사용자 권한</h2>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>역할</th>
                <th>권한</th>
              </tr>
            </thead>
            <tbody>
              {ROLES.map((r) => (
                <tr key={r.value}>
                  <td>
                    <strong>{r.label}</strong>
                  </td>
                  <td>{r.who}</td>
                </tr>
              ))}
              <tr>
                <td>
                  <strong>시스템</strong>
                </td>
                <td>PMS 예약 적재, 도어락 출입 기록 (서비스 토큰만, 화면 없음)</td>
              </tr>
            </tbody>
          </table>
          <p className={styles.note}>막는 곳은 두 곳: 화면 서버(BFF)가 역할별 허용 목록으로 한 번, 백엔드가 @Allow 로 한 번 더.</p>
        </section>

        <section className={styles.card}>
          <h2>규모 추정</h2>
          <dl className={styles.facts}>
            <div>
              <dt>하루 객실 준비</dt>
              <dd>약 1,600건 (3,600실, 점유 80%, 평균 1.8박)</dd>
            </div>
            <div>
              <dt>현장 기록</dt>
              <dd>하루 4,800건, 최대 초당 0.3건 (도어락)</dd>
            </div>
            <div>
              <dt>화면 조회</dt>
              <dd>10초 폴링, 평균 16 / 최대 약 50 요청/초</dd>
            </div>
            <div>
              <dt>서버</dt>
              <dd>ECS 태스크 1–2개, 작은 RDS 하나, 캐시 없음</dd>
            </div>
            <div>
              <dt>데이터</dt>
              <dd>1년 약 250만 행, 1–2GB</dd>
            </div>
          </dl>
        </section>
      </div>

      <DataModel />

      <section className={styles.card}>
        <h2>예외 상황 대응</h2>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>상황</th>
              <th>대응</th>
              <th>처리</th>
            </tr>
          </thead>
          <tbody>
            {EXCEPTIONS.map(([what, how, by]) => (
              <tr key={what}>
                <td>{what}</td>
                <td>{how}</td>
                <td className={styles.muted}>{by}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}

interface Item {
  title: string;
  summary: string;
  points: string[];
  sources?: { label: string; href: string }[];
}

function Toggle({ title, summary, points, sources }: Item) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`${styles.toggle} ${open ? styles.toggleOpen : ""}`}>
      <button className={styles.toggleHead} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span>
          <strong>{title}</strong>
          <small>{summary}</small>
        </span>
        <svg width="12" height="8" viewBox="0 0 12 8" aria-hidden>
          <path d="M1 1.5l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <div className={styles.toggleBody}>
        <div>
          <ul>
            {points.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
          {sources && (
            <p className={styles.sources}>
              출처{" "}
              {sources.map((src, i) => (
                <span key={src.href}>
                  {i > 0 && ", "}
                  <a href={src.href} target="_blank" rel="noreferrer">
                    {src.label}
                  </a>
                </span>
              ))}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

const EXCEPTIONS: [string, string, string][] = [
  ["비품을 가지러 잠깐 나옴", "기준 시간 절반 미만 체류는 완료로 보지 않음", "자동"],
  ["완료 후 실수로 다시 들어감", "20분 안 재입실은 청소 재개로 되돌림", "자동"],
  ["게스트 퇴실 기록 누락", "퇴실 예정 이후 직원 입실이면 퇴실로 처리, 사유 기록", "자동"],
  ["퇴실 예정 전 직원 입실", "상태 변경 없이 출입 이상으로 기록", "자동, 변경 기록"],
  ["미등록 직원 코드 입실", "상태 변경 없이 출입 이상으로 기록", "자동, 변경 기록"],
  ["배정자가 아닌 직원 입실", "청소 시작은 기록하고 배정 외 입실로 표시", "자동, 변경 기록"],
  ["같은 출입 신호 중복 수신", "현재 상태와 맞지 않으면 무시", "자동"],
  ["게스트 퇴실 지연", "퇴실 지연 알림, 예상 완료 재계산", "알림"],
  ["청소가 기준의 1.5배 초과", "청소 지연 알림", "알림"],
  ["두 매니저가 동시에 담당 변경", "나중 요청은 409, 최신 정보로 갱신", "자동"],
  ["도어락 기록 누락, 완료 오기록", "매니저가 사유와 함께 수동 기록", "수동"],
  ["예약 변경, 취소, 연장", "마감을 저장하지 않고 매번 계산해 즉시 반영", "자동"],
  ["같은 객실 이중 예약", "적재 시 거절하고 사유 반환", "자동"],
  ["AI 응답 실패, 시각 불일치", "규칙 답변으로 대체", "자동"],
];

const LOSSES: [string, string][] = [
  ["게스트", "도착해서 기다리거나 다른 방으로 옮깁니다"],
  ["매출", "보상, 환불, 낮은 평점이 다음 예약을 깎습니다"],
  ["운영", "확인 전화와 문의 응대가 적은 인원을 묶습니다"],
  ["오너", "설명하기 어려운 운영비와 평판 손실"],
];

const EVIDENCE: Item[] = [
  {
    title: "업계 인력난",
    summary: "하우스키핑 부족 38%, 인력 충원 한계",
    points: [
      "미국 호텔업협회 조사에서 응답 호텔의 65%가 인력 부족, 가장 부족한 직무는 하우스키핑(38%)",
      "국내는 2025년 호텔 청소 협력업체의 외국인 고용(E-9) 요건을 두 차례 완화했습니다",
      "→ 같은 인원으로 더 맞히는 방법(순서와 조기 판단)이 필요합니다",
    ],
    sources: [
      { label: "hospitalitynet (AHLA)", href: "https://www.hospitalitynet.org/news/4125946.html" },
      { label: "한국경제", href: "https://www.hankyung.com/article/202602106715i" },
      { label: "이투데이", href: "https://www.etoday.co.kr/news/view/2493783" },
    ],
  },
  {
    title: "약속 불이행 피해",
    summary: "숙박 피해구제 22%가 계약불이행, 불완전이행",
    points: [
      "한국소비자원 숙박 피해구제 6,224건 중 22%가 계약불이행, 불완전이행",
      "숙박 리뷰 연구에서 청결과 객실 상태가 불만의 상위 범주",
      "객실 미준비만 따로 센 공개 통계는 찾지 못했다 (면접에서 실제 건수 확인 필요)",
    ],
    sources: [
      { label: "SBS Biz", href: "https://biz.sbs.co.kr/amp/article/20000317637" },
      { label: "koreascience", href: "https://koreascience.kr/article/CFKO202319360802840.pdf" },
    ],
  },
  {
    title: "핸디즈 운영 조건",
    summary: "소수 인력, 무인 체크인, 시각 약속",
    points: [
      "기존 호텔의 10분의 1 인력으로 운영 (보도 기준 150실을 5명)",
      "무인 운영: 13:00에 출입 안내를 보내고, 시간 전 입실에는 위약금 3만 원",
      "프런트가 없으니 늦은 방은 게스트가 문 앞에서 먼저 발견합니다",
      "회사가 밝힌 방향: 현장 실행(민원, 청소, 출입, 소모품) 전 과정 SLA 관리",
    ],
    sources: [
      { label: "다음 인터뷰", href: "https://v.daum.net/v/20250828161737279?f=p" },
      { label: "바이라인네트워크", href: "https://byline.network/2024/06/cto1/" },
      { label: "야놀자 어반스테이 안내", href: "https://nol.yanolja.com/stay/domestic/10054581" },
    ],
  },
  {
    title: "공고 요구사항",
    summary: "확인 업무, 운영 병목, 지표 정의",
    points: [
      "“반복적인 수기 업무, 확인 업무, 운영 병목”을 줄이는 일",
      "“주요 지표를 정의” → 정시 준비율, 예측 오차, 사람 없이 답한 이른 입실 비율",
    ],
    sources: [{ label: "원티드 공고", href: "https://www.wanted.co.kr/wd/400367" }],
  },
];

const DECISIONS: Item[] = [
  {
    title: "도어락 기반 현장 기록",
    summary: "버튼 입력 제거",
    points: [
      "무인 운영이라 모든 객실에 도어락이 이미 있다: 게스트 퇴장 = 퇴실, 직원 코드 입장 = 청소 시작, 직원 퇴장 = 완료",
      "기준 시간의 절반도 안 돼 나가면 비품을 가지러 나간 것으로 보고 완료로 치지 않습니다",
      "도어락이 놓친 것만 사람이 사유와 함께 수동으로 남깁니다 → 변경 기록에서 '수동 변경'만 걸러 봅니다",
      "간접 근거: 핸디즈는 예약마다 출입 비밀번호를 자동 발송하고(도어락 연동 운영), Plott OS 현장 실행 모듈에 '출입'이 포함됩니다",
      "미확인: 출입 기록(누가 언제 열었는지)까지 받는지는 공개 자료가 없어 확인이 필요합니다. 못 받으면 수동 기록으로 같은 데이터를 남깁니다",
    ],
  },
  {
    title: "마감, 예상 완료 실시간 계산",
    summary: "예약 변경 즉시 반영",
    points: [
      "입실 시각 변경, 연장, 객실 변경이 생기면 저장한 마감은 바로 틀립니다",
      "하루 한 지점 수십 실이라 조회 때 계산해도 수 ms",
      "예외: 퇴실 순간의 예측은 저장합니다. 나중에 실제와 비교해 예측이 맞았는지 재기 위해",
    ],
  },
  {
    title: "작업 순번 규칙",
    summary: "EDF + Moore–Hodgson",
    points: [
      "인원 수만큼 손이 비는 시각을 보며 마감이 이른 방부터 배정",
      "모두 못 맞추면 가장 오래 걸리는 방을 뒤로 빼 정시 개수를 최대로",
      "같은 하루를 순서만 바꿔 20번 돌린 결과 정시 준비율 76.8% → 91.8%",
    ],
  },
  {
    title: "이른 입실 판정",
    summary: "다른 객실 지연 여부 포함",
    points: [
      "요청 시각을 그 방의 마감으로 바꿔 하루 계획을 다시 돌립니다",
      "그 방이 맞고 새로 늦어지는 방이 없으면 가능, 아니면 30분씩 늦춰 가능한 가장 이른 시각을 제안",
      "숫자는 항상 백엔드 계산에서 나옵니다. AI는 문장에서 원하는 시각만 읽습니다 (키 없으면 규칙 해석기)",
    ],
  },
  {
    title: "이중 권한 확인",
    summary: "화면 서버 허용 목록 + 백엔드 @Allow",
    points: [
      "본사 운영, 지점 매니저, 하우스키퍼, 게스트, 시스템(PMS, 도어락) 다섯 역할",
      "누가 했는지는 브라우저가 보낸 값을 믿지 않고 화면 서버가 로그인 정보로 채웁니다",
      "담당 변경과 수동 기록은 사유와 함께 남아 나중에 '왜 늦었나'를 따질 수 있습니다",
    ],
  },
];
